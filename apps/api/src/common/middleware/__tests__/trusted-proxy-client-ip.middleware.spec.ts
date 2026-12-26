import type { NextFunction, Request, Response } from 'express'
import { createTrustedProxyClientIpMiddleware } from '../trusted-proxy-client-ip.middleware'

const PROXY_SHARED_SECRET = 'a-long-random-shared-secret-value'
const PROXY_PEER_IP = '76.76.21.21'
const VISITOR_IP = '203.0.113.7'

// Mirrors Express: `ip` is a getter on the request prototype.
function buildRequest(requestHeaders: Record<string, string>): Request {
  const requestPrototype = {
    get ip() {
      return PROXY_PEER_IP
    },
  }
  const request = Object.create(requestPrototype) as Request
  Object.assign(request, { headers: { ...requestHeaders } })
  return request
}

function runMiddleware(proxySharedSecret: string | undefined, request: Request): void {
  const mockNext: NextFunction = jest.fn()
  createTrustedProxyClientIpMiddleware(proxySharedSecret)(request, {} as Response, mockNext)
  expect(mockNext).toHaveBeenCalledTimes(1)
}

describe('trustedProxyClientIp middleware (#706)', () => {
  it('uses the forwarded visitor IP when the proxy secret matches', () => {
    const request = buildRequest({
      'x-proxy-secret': PROXY_SHARED_SECRET,
      'x-proxy-client-ip': VISITOR_IP,
    })

    runMiddleware(PROXY_SHARED_SECRET, request)

    expect(request.ip).toBe(VISITOR_IP)
  })

  it('ignores the forwarded IP when the secret is wrong (direct caller spoofing it)', () => {
    const request = buildRequest({
      'x-proxy-secret': 'guessed-secret',
      'x-proxy-client-ip': VISITOR_IP,
    })

    runMiddleware(PROXY_SHARED_SECRET, request)

    expect(request.ip).toBe(PROXY_PEER_IP)
  })

  it('ignores the forwarded IP when the API has no secret configured', () => {
    const request = buildRequest({ 'x-proxy-secret': '', 'x-proxy-client-ip': VISITOR_IP })

    runMiddleware(undefined, request)

    expect(request.ip).toBe(PROXY_PEER_IP)
  })

  it('ignores a forwarded value that is not an IP address', () => {
    const request = buildRequest({
      'x-proxy-secret': PROXY_SHARED_SECRET,
      'x-proxy-client-ip': '203.0.113.7, 10.0.0.1',
    })

    runMiddleware(PROXY_SHARED_SECRET, request)

    expect(request.ip).toBe(PROXY_PEER_IP)
  })

  it('removes both proxy headers so the secret never reaches logs', () => {
    const request = buildRequest({
      'x-proxy-secret': PROXY_SHARED_SECRET,
      'x-proxy-client-ip': VISITOR_IP,
      'user-agent': 'jest',
    })

    runMiddleware(PROXY_SHARED_SECRET, request)

    expect(request.headers).toEqual({ 'user-agent': 'jest' })
  })
})
