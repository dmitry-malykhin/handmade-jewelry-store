#!/usr/bin/env bash
# API smoke test (#732): drives a running API over real HTTP, the layer where #728
# (app could not boot) and #730 (JSON bodies never parsed) hid from unit tests.
#
# Usage: API_URL=http://localhost:4000 DATABASE_URL=postgresql://... scripts/api-smoke.sh
# PSQL lets local runs point at a containerised psql, e.g.
#   PSQL="docker exec -i jewelry_postgres psql -U jewelry_user -d jewelry_db"
set -euo pipefail

API_URL="${API_URL:-http://localhost:4000}"
# psql rejects Prisma's ?schema=public query parameter, so it is cut off
PSQL="${PSQL:-psql ${DATABASE_URL%%\?*}}"
SMOKE_EMAIL="smoke-$(date +%s)-$RANDOM@example.com"
SMOKE_PASSWORD='SmokeTest1Password'
WORK_DIR="$(mktemp -d)"
COOKIE_JAR="$WORK_DIR/cookies.txt"
trap 'rm -rf "$WORK_DIR"' EXIT

fail() {
  echo "FAIL: $1" >&2
  [ -f "$WORK_DIR/body" ] && { echo "--- last response body:" >&2; cat "$WORK_DIR/body" >&2; echo >&2; }
  exit 1
}

# request <expected-status> <curl args...>; body lands in $WORK_DIR/body
request() {
  local expected_status="$1"
  shift
  local actual_status
  # `|| true`: a refused connection must reach fail() with a message, not trip set -e.
  actual_status=$(curl -s -o "$WORK_DIR/body" -w '%{http_code}' -b "$COOKIE_JAR" -c "$COOKIE_JAR" "$@" || true)
  [ "$actual_status" = "$expected_status" ] || fail "$* -> HTTP $actual_status, expected $expected_status"
}

json_field() {
  node -e "const body = JSON.parse(require('fs').readFileSync(process.argv[1], 'utf8')); process.stdout.write(String(body[process.argv[2]] ?? ''))" "$WORK_DIR/body" "$1"
}

echo "1. health (DB reachable)"
request 200 "$API_URL/api/health"
grep -q '"status":"ok"' "$WORK_DIR/body" || fail "health is not ok"

echo "2. register parses the JSON body"
request 201 -X POST "$API_URL/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$SMOKE_EMAIL\",\"password\":\"$SMOKE_PASSWORD\",\"termsAccepted\":true}"

echo "3. mark the email verified (no inbox in CI)"
$PSQL -v ON_ERROR_STOP=1 -qtAc \
  "UPDATE \"User\" SET \"emailVerifiedAt\" = now() WHERE email = '$SMOKE_EMAIL'" >/dev/null

echo "4. login returns an access token and sets the refresh cookie"
request 200 -X POST "$API_URL/api/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$SMOKE_EMAIL\",\"password\":\"$SMOKE_PASSWORD\"}"
ACCESS_TOKEN="$(json_field accessToken)"
[ -n "$ACCESS_TOKEN" ] || fail "login response has no accessToken"
[ -z "$(json_field refreshToken)" ] || fail "refresh token leaked into the JSON body (#702)"
grep -q 'refreshToken' "$COOKIE_JAR" || fail "login did not set the refresh cookie"

echo "5. refresh with the cookie rotates the session; a foreign Origin is refused (#711)"
request 403 -X POST "$API_URL/api/auth/refresh" -H 'Origin: https://evil.example.com'
request 200 -X POST "$API_URL/api/auth/refresh" -H "Origin: ${FRONTEND_URL:-http://localhost:3000}"
ACCESS_TOKEN="$(json_field accessToken)"
[ -n "$ACCESS_TOKEN" ] || fail "refresh response has no accessToken"

echo "6. authenticated request"
request 200 "$API_URL/api/auth/me" -H "Authorization: Bearer $ACCESS_TOKEN"

echo "6b. sessions list shows the current session; log out everywhere else keeps it (#710)"
request 200 "$API_URL/api/auth/sessions" -H "Authorization: Bearer $ACCESS_TOKEN"
grep -q '"isCurrent":true' "$WORK_DIR/body" || fail "sessions list has no current session"
request 204 -X DELETE "$API_URL/api/auth/sessions" -H "Authorization: Bearer $ACCESS_TOKEN"
request 200 "$API_URL/api/auth/me" -H "Authorization: Bearer $ACCESS_TOKEN"

echo "7. change password keeps the current session signed in (#743)"
request 204 -X PATCH "$API_URL/api/auth/change-password" -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d "{\"currentPassword\":\"$SMOKE_PASSWORD\",\"newPassword\":\"${SMOKE_PASSWORD}Changed1\"}"
request 200 "$API_URL/api/auth/me" -H "Authorization: Bearer $ACCESS_TOKEN"
request 200 -X POST "$API_URL/api/auth/refresh"

echo "8. logout revokes the session with the refresh cookie alone (#704)"
request 204 -X POST "$API_URL/api/auth/logout"
request 401 -X POST "$API_URL/api/auth/refresh"
# #705: the access token is still unexpired, but its session is gone
request 401 "$API_URL/api/auth/me" -H "Authorization: Bearer $ACCESS_TOKEN"

echo "9. catalog list answers the same twice (served from cache when REDIS_URL is set, #83)"
request 200 "$API_URL/api/products?limit=5"
cp "$WORK_DIR/body" "$WORK_DIR/products-first"
request 200 "$API_URL/api/products?limit=5"
cmp -s "$WORK_DIR/body" "$WORK_DIR/products-first" || fail "second catalog response differs from the first"
request 200 "$API_URL/api/categories"

echo "10. CSP violation report is accepted"
request 204 -X POST "$API_URL/api/csp-report" -H 'Content-Type: application/csp-report' \
  -d '{"csp-report":{"violated-directive":"script-src","effective-directive":"script-src","blocked-uri":"inline","document-uri":"https://example.com/"}}'

echo "11. security headers are set and the framework is hidden (#769)"
curl -s -D "$WORK_DIR/headers" -o /dev/null "$API_URL/api/health" || fail "health headers request failed"
grep -qi '^x-content-type-options: nosniff' "$WORK_DIR/headers" || fail "X-Content-Type-Options: nosniff missing"
grep -qi "^content-security-policy: default-src 'none'" "$WORK_DIR/headers" || fail "API CSP missing"
grep -qi '^x-powered-by:' "$WORK_DIR/headers" && fail "X-Powered-By header still sent"

echo "API smoke passed"
