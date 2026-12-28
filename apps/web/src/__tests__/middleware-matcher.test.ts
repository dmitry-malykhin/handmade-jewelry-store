// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server'
import { config } from '../middleware'

// Only the exported matcher is under test; the intl handler itself is not loaded.
vi.mock('next-intl/middleware', () => ({ default: () => () => undefined }))

function isHandledByMiddleware(pathname: string): boolean {
  return unstable_doesMiddlewareMatch({ config, url: `https://shop.example${pathname}` })
}

describe('middleware matcher (#822)', () => {
  it.each(['/en', '/en/products/silver-ring', '/en/products/x.y', '/ru/categories/a.b'])(
    'runs on page %s so it gets the nonce CSP',
    (pathname) => {
      expect(isHandledByMiddleware(pathname)).toBe(true)
    },
  )

  it.each([
    '/api/products',
    '/_next/static/chunks/main.js',
    '/feed/google.xml',
    '/favicon.ico',
    '/robots.txt',
    '/sitemap.xml',
    '/og-default.png',
    '/site.webmanifest',
  ])('skips %s', (pathname) => {
    expect(isHandledByMiddleware(pathname)).toBe(false)
  })
})
