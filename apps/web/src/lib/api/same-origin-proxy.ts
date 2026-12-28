// #706: forwards browser /api/* calls to the NestJS API so the refresh cookie is
// first-party on the web origin. Used by app/api/[...apiPath]/route.ts.

const HOP_BY_HOP_REQUEST_HEADERS = [
  'host',
  'connection',
  'content-length',
  'keep-alive',
  'transfer-encoding',
  'upgrade',
  'x-proxy-secret',
  'x-proxy-client-ip',
]

// fetch() has already decoded the body, so the encoding/length headers no longer match it.
const RESPONSE_HEADERS_TO_DROP = [
  'connection',
  'content-encoding',
  'content-length',
  'keep-alive',
  'transfer-encoding',
  'set-cookie',
]

// Vercel overwrites X-Forwarded-For with the single visitor IP; an ALB appends the real
// peer at the end. The rightmost entry is the one a client cannot forge in both setups.
// A Next server exposed with no such edge in front passes the client's header through,
// so there the client picks this value (verified with `next dev`).
export function pickClientIpFromForwardedFor(forwardedFor: string | null): string | null {
  if (!forwardedFor) return null
  const forwardedHops = forwardedFor
    .split(',')
    .map((forwardedHop) => forwardedHop.trim())
    .filter(Boolean)
  return forwardedHops.at(-1) ?? null
}

export function buildProxyRequestHeaders(
  incomingHeaders: Headers,
  proxySharedSecret: string | undefined,
): Headers {
  const proxyHeaders = new Headers(incomingHeaders)
  for (const headerName of HOP_BY_HOP_REQUEST_HEADERS) proxyHeaders.delete(headerName)

  const clientIp = pickClientIpFromForwardedFor(incomingHeaders.get('x-forwarded-for'))
  if (proxySharedSecret && clientIp) {
    proxyHeaders.set('x-proxy-secret', proxySharedSecret)
    proxyHeaders.set('x-proxy-client-ip', clientIp)
  }
  return proxyHeaders
}

export function buildProxyResponseHeaders(upstreamHeaders: Headers): Headers {
  const responseHeaders = new Headers()
  upstreamHeaders.forEach((headerValue, headerName) => {
    if (!RESPONSE_HEADERS_TO_DROP.includes(headerName.toLowerCase())) {
      responseHeaders.set(headerName, headerValue)
    }
  })
  // Headers.forEach joins multiple Set-Cookie values into one string; copy them one by one.
  for (const setCookieValue of upstreamHeaders.getSetCookie()) {
    responseHeaders.append('set-cookie', setCookieValue)
  }
  return responseHeaders
}

// fetch() normalises `..` segments, which would let /api/../x reach API routes outside /api.
export function isTraversalFreeApiPath(apiPathSegments: string[]): boolean {
  return apiPathSegments.every((pathSegment) => pathSegment !== '.' && pathSegment !== '..')
}

export function buildUpstreamApiUrl(
  apiOriginUrl: string,
  apiPathSegments: string[],
  search: string,
): string {
  const encodedPath = apiPathSegments
    .map((pathSegment) => encodeURIComponent(pathSegment))
    .join('/')
  return `${apiOriginUrl.replace(/\/$/, '')}/api/${encodedPath}${search}`
}

// The API itself caps JSON bodies at 100 KB; 1 MB leaves room for raw-body routes while
// keeping a few oversized POSTs from exhausting a standalone Node server's memory (#822).
export const PROXY_MAX_REQUEST_BODY_BYTES = 1_048_576

// Reads the body as a stream and gives up as soon as it passes the limit, so a lying or
// missing Content-Length cannot make the proxy buffer an arbitrarily large upload.
export async function readRequestBodyWithinLimit(
  request: Request,
  maxBodyBytes: number = PROXY_MAX_REQUEST_BODY_BYTES,
): Promise<ArrayBuffer | null> {
  const declaredContentLength = Number(request.headers.get('content-length') ?? '0')
  if (declaredContentLength > maxBodyBytes) return null
  if (!request.body) return new ArrayBuffer(0)

  const bodyReader = request.body.getReader()
  const bodyChunks: Uint8Array[] = []
  let receivedByteCount = 0
  for (;;) {
    const { done: isBodyFinished, value: bodyChunk } = await bodyReader.read()
    if (isBodyFinished) break
    receivedByteCount += bodyChunk.byteLength
    if (receivedByteCount > maxBodyBytes) {
      await bodyReader.cancel()
      return null
    }
    bodyChunks.push(bodyChunk)
  }

  const requestBodyBytes = new Uint8Array(receivedByteCount)
  let writeOffset = 0
  for (const bodyChunk of bodyChunks) {
    requestBodyBytes.set(bodyChunk, writeOffset)
    writeOffset += bodyChunk.byteLength
  }
  return requestBodyBytes.buffer
}
