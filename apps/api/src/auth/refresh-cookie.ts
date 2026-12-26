import type { CookieOptions } from 'express'

// #706: production cookie is `__Host-` (Secure, Path=/, no Domain: a sibling subdomain
// cannot overwrite it) and SameSite=Strict. It works both when the browser talks to the
// API through the web app's same-origin /api proxy and when web and API share one
// registrable domain. Dev runs over plain http, where `__Host-` cookies are rejected.
export function getRefreshCookieName(): string {
  return process.env.NODE_ENV === 'production' ? '__Host-refreshToken' : 'refreshToken'
}

export const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

export function getRefreshCookieOptions(): CookieOptions {
  const isProduction = process.env.NODE_ENV === 'production'
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'strict' : 'lax',
    path: '/',
  }
}
