// #708: per-account backoff against credential stuffing (many IPs, one account), which
// the per-IP throttle cannot see. From the 5th consecutive failure each further failure
// locks the account for twice as long: 1, 2, 4, 8, 16, 32, then 60 minutes at most.
// Attempts during a lock are refused without counting, so the count only grows as fast
// as the locks expire.
export const LOGIN_BACKOFF_START_AFTER_FAILURES = 5
// 10th failure = about half an hour of sustained guessing: worth telling the owner.
export const LOGIN_LOCKOUT_NOTIFY_AT_FAILURES = 10

const FIRST_LOCK_DURATION_MS = 60 * 1000
const MAX_LOCK_DURATION_MS = 60 * 60 * 1000

export function computeLoginLockDurationMs(failedLoginCount: number): number {
  if (failedLoginCount < LOGIN_BACKOFF_START_AFTER_FAILURES) return 0
  const doublings = failedLoginCount - LOGIN_BACKOFF_START_AFTER_FAILURES
  return Math.min(FIRST_LOCK_DURATION_MS * 2 ** doublings, MAX_LOCK_DURATION_MS)
}
