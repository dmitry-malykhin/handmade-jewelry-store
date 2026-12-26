import { describe, expect, it } from 'vitest'
import {
  buildProxyRequestHeaders,
  buildProxyResponseHeaders,
  buildUpstreamApiUrl,
  isTraversalFreeApiPath,
  pickClientIpFromForwardedFor,
} from '../same-origin-proxy'

const PROXY_SHARED_SECRET = 'a-long-random-shared-secret-value'

describe('pickClientIpFromForwardedFor', () => {
  it('returns the single visitor IP Vercel sets', () => {
    expect(pickClientIpFromForwardedFor('203.0.113.7')).toBe('203.0.113.7')
  })

  it('returns the rightmost hop, which a client cannot forge behind an appending proxy', () => {
    expect(pickClientIpFromForwardedFor('1.2.3.4, 203.0.113.7')).toBe('203.0.113.7')
  })

  it('returns null when the header is missing or empty', () => {
    expect(pickClientIpFromForwardedFor(null)).toBeNull()
    expect(pickClientIpFromForwardedFor(' , ')).toBeNull()
  })
})

describe('buildProxyRequestHeaders', () => {
  it('adds the shared secret and the visitor IP, keeping cookies and auth', () => {
    const incomingHeaders = new Headers({
      cookie: '__Host-refreshToken=abc',
      authorization: 'Bearer access',
      'x-forwarded-for': '203.0.113.7',
      host: 'shop.example.com',
    })

    const proxyHeaders = buildProxyRequestHeaders(incomingHeaders, PROXY_SHARED_SECRET)

    expect(proxyHeaders.get('cookie')).toBe('__Host-refreshToken=abc')
    expect(proxyHeaders.get('authorization')).toBe('Bearer access')
    expect(proxyHeaders.get('x-proxy-secret')).toBe(PROXY_SHARED_SECRET)
    expect(proxyHeaders.get('x-proxy-client-ip')).toBe('203.0.113.7')
    expect(proxyHeaders.has('host')).toBe(false)
  })

  it('drops proxy headers a visitor sent themselves', () => {
    const incomingHeaders = new Headers({
      'x-proxy-secret': 'attacker-guess',
      'x-proxy-client-ip': '6.6.6.6',
    })

    const proxyHeaders = buildProxyRequestHeaders(incomingHeaders, undefined)

    expect(proxyHeaders.has('x-proxy-secret')).toBe(false)
    expect(proxyHeaders.has('x-proxy-client-ip')).toBe(false)
  })
})

describe('buildProxyResponseHeaders', () => {
  it('keeps every Set-Cookie separately and drops encoding headers fetch already applied', () => {
    const upstreamHeaders = new Headers()
    upstreamHeaders.append('set-cookie', '__Host-refreshToken=new; Path=/; HttpOnly')
    upstreamHeaders.append('set-cookie', 'other=1; Path=/')
    upstreamHeaders.set('content-type', 'application/json')
    upstreamHeaders.set('content-encoding', 'gzip')
    upstreamHeaders.set('content-length', '123')

    const responseHeaders = buildProxyResponseHeaders(upstreamHeaders)

    expect(responseHeaders.getSetCookie()).toEqual([
      '__Host-refreshToken=new; Path=/; HttpOnly',
      'other=1; Path=/',
    ])
    expect(responseHeaders.get('content-type')).toBe('application/json')
    expect(responseHeaders.has('content-encoding')).toBe(false)
    expect(responseHeaders.has('content-length')).toBe(false)
  })
})

describe('isTraversalFreeApiPath', () => {
  it('accepts normal API paths', () => {
    expect(isTraversalFreeApiPath(['auth', 'refresh'])).toBe(true)
  })

  it.each([['..'], ['.']])('rejects a "%s" segment that fetch would normalise away', (segment) => {
    expect(isTraversalFreeApiPath(['auth', segment, 'health'])).toBe(false)
  })
})

describe('buildUpstreamApiUrl', () => {
  it('maps /api/<path>?query onto the API origin', () => {
    expect(buildUpstreamApiUrl('https://api.example.com/', ['auth', 'refresh'], '?a=1')).toBe(
      'https://api.example.com/api/auth/refresh?a=1',
    )
  })

  it('encodes each segment so a crafted segment cannot climb out of /api', () => {
    expect(buildUpstreamApiUrl('https://api.example.com', ['..%2F..', 'admin'], '')).toBe(
      'https://api.example.com/api/..%252F../admin',
    )
  })
})
