import { getRefreshCookieName, getRefreshCookieOptions } from './refresh-cookie'

describe('refresh cookie (#706)', () => {
  const originalNodeEnv = process.env.NODE_ENV

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv
  })

  it('uses a __Host- prefixed, Secure, SameSite=Strict cookie on Path=/ in production', () => {
    process.env.NODE_ENV = 'production'

    expect(getRefreshCookieName()).toBe('__Host-refreshToken')
    expect(getRefreshCookieOptions()).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/',
    })
  })

  it('drops the __Host- prefix and Secure outside production, where it runs over http', () => {
    process.env.NODE_ENV = 'development'

    expect(getRefreshCookieName()).toBe('refreshToken')
    expect(getRefreshCookieOptions()).toEqual({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
    })
  })

  it('never sets a Domain attribute, which __Host- cookies forbid', () => {
    process.env.NODE_ENV = 'production'

    expect(getRefreshCookieOptions()).not.toHaveProperty('domain')
  })
})
