import { computeLoginLockDurationMs, LOGIN_BACKOFF_START_AFTER_FAILURES } from './login-lockout'

const ONE_MINUTE_MS = 60 * 1000

describe('computeLoginLockDurationMs', () => {
  it('does not lock before the backoff threshold', () => {
    for (
      let failedLoginCount = 0;
      failedLoginCount < LOGIN_BACKOFF_START_AFTER_FAILURES;
      failedLoginCount += 1
    ) {
      expect(computeLoginLockDurationMs(failedLoginCount)).toBe(0)
    }
  })

  it('locks for one minute at the threshold and doubles with every further failure', () => {
    expect(computeLoginLockDurationMs(5)).toBe(ONE_MINUTE_MS)
    expect(computeLoginLockDurationMs(6)).toBe(2 * ONE_MINUTE_MS)
    expect(computeLoginLockDurationMs(7)).toBe(4 * ONE_MINUTE_MS)
    expect(computeLoginLockDurationMs(10)).toBe(32 * ONE_MINUTE_MS)
  })

  it('caps the lock at one hour', () => {
    expect(computeLoginLockDurationMs(11)).toBe(60 * ONE_MINUTE_MS)
    expect(computeLoginLockDurationMs(1000)).toBe(60 * ONE_MINUTE_MS)
  })
})
