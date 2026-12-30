// Kept free of Sentry and fetch code: error boundaries import it into the client bundle.

// Next keeps a thrown error's own digest when serialising a server error for the client,
// while it strips the message and status in production. The digest is the only way
// error.tsx can tell "API down" apart from a bug in a Server Component (#809).
export const UPSTREAM_UNAVAILABLE_DIGEST = 'api-upstream-unavailable'

const SERVICE_UNAVAILABLE_STATUSES = new Set([502, 503, 504])

export function isServiceUnavailableError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  if ('digest' in error && error.digest === UPSTREAM_UNAVAILABLE_DIGEST) return true
  return (
    'status' in error &&
    typeof error.status === 'number' &&
    SERVICE_UNAVAILABLE_STATUSES.has(error.status)
  )
}
