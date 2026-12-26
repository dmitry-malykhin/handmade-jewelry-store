import { timingSafeEqual } from 'crypto'
import { isIP } from 'net'
import type { NextFunction, Request, Response } from 'express'

export const PROXY_SECRET_HEADER = 'x-proxy-secret'
export const PROXY_CLIENT_IP_HEADER = 'x-proxy-client-ip'

function secretsMatch(presentedSecret: string, expectedSecret: string): boolean {
  const presented = Buffer.from(presentedSecret)
  const expected = Buffer.from(expectedSecret)
  return presented.length === expected.length && timingSafeEqual(presented, expected)
}

// #706: browser traffic reaches the API through the web app's /api proxy, so the TCP
// peer is the web server and req.ip would be the same for every visitor (throttling
// would lock everyone out at once). The proxy forwards the visitor IP together with a
// shared secret; the IP is trusted only when the secret matches, so a client calling
// the API directly cannot spoof it. Both headers are removed so they never reach logs.
export function createTrustedProxyClientIpMiddleware(proxySharedSecret: string | undefined) {
  return function trustedProxyClientIp(
    request: Request,
    _response: Response,
    next: NextFunction,
  ): void {
    const presentedSecret = request.headers[PROXY_SECRET_HEADER]
    const forwardedClientIp = request.headers[PROXY_CLIENT_IP_HEADER]
    delete request.headers[PROXY_SECRET_HEADER]
    delete request.headers[PROXY_CLIENT_IP_HEADER]

    const isTrustedProxy =
      !!proxySharedSecret &&
      typeof presentedSecret === 'string' &&
      secretsMatch(presentedSecret, proxySharedSecret)

    if (isTrustedProxy && typeof forwardedClientIp === 'string' && isIP(forwardedClientIp)) {
      // Express defines `ip` as a prototype getter; an own property shadows it for this request.
      Object.defineProperty(request, 'ip', { value: forwardedClientIp, configurable: true })
    }

    next()
  }
}
