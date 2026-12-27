#!/usr/bin/env bash
# Neon restore rehearsal (#805), one command:
#   1. branch the project's default branch at "now minus MINUTES_AGO" (point-in-time restore),
#   2. boot the API locally against that branch and run scripts/api-smoke.sh,
#   3. print row counts, the time to a green smoke and the plan's history window,
#   4. delete the branch (it also expires on its own after 2 hours if this script dies).
#
# Usage (key from Neon Console → Account settings → API keys; never commit or paste it):
#   export NEON_API_KEY=...            # or run `npx neonctl auth` once instead
#   NEON_PROJECT_ID=<id> scripts/ops/neon-restore-rehearsal.sh
# Optional: MINUTES_AGO (10), REHEARSAL_PORT (4111).
#
# No psql needed: SQL goes through scripts/ops/prisma-sql.mjs. Nothing touches the
# default branch; the smoke writes only to the throwaway restore branch.
set -euo pipefail

: "${NEON_PROJECT_ID:?set NEON_PROJECT_ID (Neon Console → project → Settings, or: npx neonctl projects list)}"
MINUTES_AGO="${MINUTES_AGO:-10}"
REHEARSAL_PORT="${REHEARSAL_PORT:-4111}"
# Same value for the API and the smoke: the refresh route only accepts this Origin.
REHEARSAL_FRONTEND_URL='http://localhost:3000'
REPOSITORY_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
NEONCTL=(npx --yes neonctl@9)
WORK_DIR="$(mktemp -d)"
RESTORE_BRANCH_ID=''
API_PROCESS_ID=''

cleanup() {
  if [ -n "$API_PROCESS_ID" ]; then
    kill "$API_PROCESS_ID" 2>/dev/null || true
    wait "$API_PROCESS_ID" 2>/dev/null || true
  fi
  if [ -n "$RESTORE_BRANCH_ID" ]; then
    echo "-- deleting restore branch $RESTORE_BRANCH_ID"
    "${NEONCTL[@]}" branches delete "$RESTORE_BRANCH_ID" --project-id "$NEON_PROJECT_ID" >/dev/null ||
      echo "WARN: delete failed; the branch expires on its own within 2 hours" >&2
  fi
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

read_json() {
  node -e "const data = JSON.parse(require('fs').readFileSync(0, 'utf8')); const value = (${1}); process.stdout.write(String(value ?? ''))"
}

iso_time_minutes_from_now() {
  node -e "process.stdout.write(new Date(Date.now() + Number(process.argv[1]) * 60000).toISOString().replace(/\.\d+Z$/, 'Z'))" -- "$1"
}

restore_point="$(iso_time_minutes_from_now "-$MINUTES_AGO")"
branch_expiry="$(iso_time_minutes_from_now 120)"
branch_name="restore-rehearsal-$(date -u +%Y%m%d-%H%M)"
started_at_seconds=$(date +%s)

echo "1. history window of the plan"
history_retention_seconds="$("${NEONCTL[@]}" projects get "$NEON_PROJECT_ID" --output json |
  read_json 'data.history_retention_seconds')"
echo "   history_retention_seconds=$history_retention_seconds ($((history_retention_seconds / 3600)) h)"

echo "2. branch $branch_name at $restore_point (default branch, point in time)"
"${NEONCTL[@]}" branches create --project-id "$NEON_PROJECT_ID" --name "$branch_name" \
  --parent "$restore_point" --expires-at "$branch_expiry" --output json >"$WORK_DIR/branch.json"
RESTORE_BRANCH_ID="$(read_json 'data.branch.id' <"$WORK_DIR/branch.json")"
direct_database_url="$("${NEONCTL[@]}" connection-string "$RESTORE_BRANCH_ID" --project-id "$NEON_PROJECT_ID")"
pooled_database_url="$("${NEONCTL[@]}" connection-string "$RESTORE_BRANCH_ID" --project-id "$NEON_PROJECT_ID" --pooled)"

echo "3. data present on the restored branch"
DATABASE_URL="$direct_database_url" node "$REPOSITORY_ROOT/scripts/ops/prisma-sql.mjs" \
  'SELECT (SELECT count(*) FROM "Product") AS products, (SELECT count(*) FROM "Order") AS orders, (SELECT count(*) FROM "User") AS users, (SELECT max("createdAt") FROM "Order") AS latest_order' |
  tee "$WORK_DIR/counts.txt" | sed 's/^/   products|orders|users|latest_order = /'
# Informational: a restore point older than the last deploy shows pending migrations.
(DATABASE_URL="$direct_database_url" "$REPOSITORY_ROOT/apps/api/node_modules/.bin/prisma" migrate status \
  --schema "$REPOSITORY_ROOT/apps/api/prisma/schema.prisma" || true) | tail -1 | sed 's/^/   /'

echo "4. build and boot the API against the branch on :$REHEARSAL_PORT"
if [ ! -s "$REPOSITORY_ROOT/apps/api/dist/main.js" ]; then
  # A stale incremental build cache makes nest build emit an empty dist.
  rm -f "$REPOSITORY_ROOT/apps/api/tsconfig.build.tsbuildinfo"
  pnpm --dir "$REPOSITORY_ROOT" --filter @jewelry/api build >/dev/null
fi
# Empty values win over apps/api/.env: no Sentry events, no e-mail (#761), no shared cache.
(
  cd "$REPOSITORY_ROOT/apps/api" &&
    DATABASE_URL="$pooled_database_url" API_PORT="$REHEARSAL_PORT" PORT="$REHEARSAL_PORT" \
      FRONTEND_URL="$REHEARSAL_FRONTEND_URL" NODE_ENV=development APP_ENVIRONMENT=restore-rehearsal SENTRY_DSN='' \
      EMAIL_RECIPIENT_ALLOWLIST='' EMAIL_REDIRECT_TO='' REDIS_URL='' \
      exec node dist/main
) >"$WORK_DIR/api.log" 2>&1 &
API_PROCESS_ID=$!
for _ in $(seq 1 60); do
  curl -sf -o /dev/null "http://localhost:$REHEARSAL_PORT/api/health" && break
  kill -0 "$API_PROCESS_ID" 2>/dev/null || { tail -20 "$WORK_DIR/api.log" >&2; exit 1; }
  sleep 1
done

echo "5. smoke"
API_URL="http://localhost:$REHEARSAL_PORT" FRONTEND_URL="$REHEARSAL_FRONTEND_URL" DATABASE_URL="$direct_database_url" \
  PSQL="node $REPOSITORY_ROOT/scripts/ops/prisma-sql.mjs" "$REPOSITORY_ROOT/scripts/api-smoke.sh"
seconds_to_green=$(($(date +%s) - started_at_seconds))

echo
echo "GREEN in ${seconds_to_green}s. Row for docs/runbooks/backup-restore.md → Журнал репетиций:"
echo "| $(date +%Y-%m-%d) | владелец | Neon: ветка на T-${MINUTES_AGO} мин, smoke против неё (товаров: $(cut -d'|' -f1 "$WORK_DIR/counts.txt"), заказов: $(cut -d'|' -f2 "$WORK_DIR/counts.txt")) | $((seconds_to_green / 60)) мин $((seconds_to_green % 60)) с | зелёный; окно истории $((history_retention_seconds / 3600)) ч |"
