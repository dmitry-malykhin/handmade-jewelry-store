// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Sentry from '@sentry/nextjs'
import { GET, POST } from '../route'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

const mockUpstreamFetch = vi.fn<typeof fetch>()

function buildRouteContext(apiPath: string[]) {
  return { params: Promise.resolve({ apiPath }) }
}

function buildRefusedConnectionError(): TypeError {
  return new TypeError('fetch failed', {
    cause: Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:4000'), {
      code: 'ECONNREFUSED',
    }),
  })
}

beforeEach(() => {
  vi.stubEnv('API_INTERNAL_URL', 'http://api.internal:4000')
  vi.stubGlobal('fetch', mockUpstreamFetch)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  mockUpstreamFetch.mockReset()
  vi.mocked(Sentry.captureException).mockClear()
})

describe('API same-origin proxy route', () => {
  it('streams a normal upstream response through with its status, headers and body', async () => {
    mockUpstreamFetch.mockResolvedValue(
      new Response('{"items":[]}', {
        status: 201,
        headers: { 'content-type': 'application/json', 'x-request-id': 'req-1' },
      }),
    )

    const proxiedResponse = await POST(
      new Request('http://shop.test/api/orders?draft=1', { method: 'POST', body: '{}' }),
      buildRouteContext(['orders']),
    )

    expect(mockUpstreamFetch.mock.calls[0]?.[0]).toBe('http://api.internal:4000/api/orders?draft=1')
    expect(proxiedResponse.status).toBe(201)
    expect(proxiedResponse.headers.get('content-type')).toBe('application/json')
    expect(await proxiedResponse.text()).toBe('{"items":[]}')
    expect(Sentry.captureException).not.toHaveBeenCalled()
  })

  it('answers 413 without calling the API when Content-Length exceeds 1 MB (#822)', async () => {
    const oversizedRequest = new Request('http://shop.test/api/contact', {
      method: 'POST',
      body: 'x',
      headers: { 'content-length': String(2 * 1024 * 1024) },
    })

    const proxiedResponse = await POST(oversizedRequest, buildRouteContext(['contact']))

    expect(proxiedResponse.status).toBe(413)
    expect(mockUpstreamFetch).not.toHaveBeenCalled()
  })

  it('answers 413 when a streamed body without Content-Length passes the limit', async () => {
    const halfMegabyteChunk = new Uint8Array(512 * 1024)
    const chunkedBody = new ReadableStream<Uint8Array>({
      start(streamController) {
        for (let chunkIndex = 0; chunkIndex < 3; chunkIndex += 1) {
          streamController.enqueue(halfMegabyteChunk)
        }
        streamController.close()
      },
    })
    const streamedRequest = new Request('http://shop.test/api/contact', {
      method: 'POST',
      body: chunkedBody,
      duplex: 'half',
    } as RequestInit & { duplex: 'half' })

    const proxiedResponse = await POST(streamedRequest, buildRouteContext(['contact']))

    expect(proxiedResponse.status).toBe(413)
    expect(mockUpstreamFetch).not.toHaveBeenCalled()
  })

  it('answers 502 JSON with no-store and reports once when the API refuses connections', async () => {
    mockUpstreamFetch.mockRejectedValue(buildRefusedConnectionError())

    const proxiedResponse = await GET(
      new Request('http://shop.test/api/health'),
      buildRouteContext(['health']),
    )

    expect(proxiedResponse.status).toBe(502)
    expect(proxiedResponse.headers.get('Cache-Control')).toBe('no-store')
    expect(await proxiedResponse.json()).toMatchObject({ statusCode: 502, error: 'Bad Gateway' })
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
    expect(vi.mocked(Sentry.captureException).mock.calls[0]?.[1]).toMatchObject({
      fingerprint: ['api-upstream', 'unreachable'],
      tags: { 'upstream.host': 'api.internal:4000', 'http.method': 'GET' },
    })
  })

  it('answers 504 when the API hangs past the proxy timeout', async () => {
    const proxyTimeoutController = new AbortController()
    const abortSignalTimeoutSpy = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(proxyTimeoutController.signal)
    // Settles only through the abort signal, like a socket that never answers.
    mockUpstreamFetch.mockImplementation(
      (_upstreamUrl, requestInit) =>
        new Promise((_resolve, reject) => {
          requestInit?.signal?.addEventListener('abort', () => reject(requestInit.signal?.reason))
        }),
    )

    const pendingProxiedResponse = GET(
      new Request('http://shop.test/api/products'),
      buildRouteContext(['products']),
    )
    await vi.waitFor(() => expect(mockUpstreamFetch).toHaveBeenCalled())
    proxyTimeoutController.abort(new DOMException('signal timed out', 'TimeoutError'))
    const proxiedResponse = await pendingProxiedResponse

    expect(abortSignalTimeoutSpy).toHaveBeenCalledWith(15_000)
    expect(proxiedResponse.status).toBe(504)
    expect(vi.mocked(Sentry.captureException).mock.calls[0]?.[1]).toMatchObject({
      fingerprint: ['api-upstream', 'timeout'],
    })
    abortSignalTimeoutSpy.mockRestore()
  })

  it('does not report when the visitor aborts the request', async () => {
    const visitorAbortController = new AbortController()
    mockUpstreamFetch.mockImplementation(async () => {
      visitorAbortController.abort()
      throw new DOMException('This operation was aborted', 'AbortError')
    })

    const proxiedResponse = await GET(
      new Request('http://shop.test/api/products', { signal: visitorAbortController.signal }),
      buildRouteContext(['products']),
    )

    expect(proxiedResponse.status).toBe(499)
    expect(Sentry.captureException).not.toHaveBeenCalled()
  })

  it('rethrows errors that are not transport failures', async () => {
    mockUpstreamFetch.mockRejectedValue(new RangeError('bug in our code'))

    await expect(
      GET(new Request('http://shop.test/api/products'), buildRouteContext(['products'])),
    ).rejects.toThrow('bug in our code')
  })
})
