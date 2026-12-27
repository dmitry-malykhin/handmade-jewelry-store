// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as Sentry from '@sentry/nextjs'
import {
  buildUpstreamFailureResponse,
  classifyUpstreamFailure,
  isAlreadyReportedUpstreamError,
  reportUpstreamFailure,
  resolveApiOriginUrl,
  UPSTREAM_UNAVAILABLE_ERROR_NAME,
} from '@/lib/api/upstream'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

function buildNodeNetworkError(errorCode: string): Error {
  return Object.assign(new Error(`connect ${errorCode}`), { code: errorCode })
}

function buildFetchFailedError(cause: unknown): TypeError {
  return new TypeError('fetch failed', { cause })
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.mocked(Sentry.captureException).mockClear()
})

describe('classifyUpstreamFailure', () => {
  it('treats a refused localhost connection (AggregateError over ::1 and 127.0.0.1) as unreachable', () => {
    const refusedOnBothAddresses = new AggregateError(
      [buildNodeNetworkError('ECONNREFUSED'), buildNodeNetworkError('ECONNREFUSED')],
      '',
    )

    expect(classifyUpstreamFailure(buildFetchFailedError(refusedOnBothAddresses))).toBe(
      'unreachable',
    )
  })

  it('treats a DNS lookup failure as unreachable', () => {
    expect(classifyUpstreamFailure(buildFetchFailedError(buildNodeNetworkError('ENOTFOUND')))).toBe(
      'unreachable',
    )
  })

  it('treats a bare "fetch failed" without a known cause as unreachable', () => {
    expect(classifyUpstreamFailure(new TypeError('fetch failed'))).toBe('unreachable')
  })

  it('treats our own timeout abort as timeout', () => {
    const timeoutAbort = new DOMException(
      'The operation was aborted due to timeout',
      'TimeoutError',
    )

    expect(classifyUpstreamFailure(timeoutAbort)).toBe('timeout')
  })

  it('treats an abort from the visitor request signal as client_aborted', () => {
    const visitorAbortController = new AbortController()
    visitorAbortController.abort()

    expect(
      classifyUpstreamFailure(
        new DOMException('This operation was aborted', 'AbortError'),
        visitorAbortController.signal,
      ),
    ).toBe('client_aborted')
  })

  it('returns null for errors that are not transport failures, so callers rethrow them', () => {
    expect(classifyUpstreamFailure(new RangeError('bug in our code'))).toBeNull()
  })
})

describe('resolveApiOriginUrl', () => {
  it('prefers the private API_INTERNAL_URL on the server', () => {
    vi.stubEnv('API_INTERNAL_URL', 'http://api.internal:4000')
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.shop.test')

    expect(resolveApiOriginUrl()).toBe('http://api.internal:4000')
  })

  it('falls back to the public API URL, then localhost', () => {
    vi.stubEnv('API_INTERNAL_URL', '')
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.shop.test')
    expect(resolveApiOriginUrl()).toBe('https://api.shop.test')

    vi.stubEnv('NEXT_PUBLIC_API_URL', undefined)
    expect(resolveApiOriginUrl()).toBe('http://localhost:4000')
  })
})

describe('reportUpstreamFailure', () => {
  it('captures once with a per-kind fingerprint and upstream tags so an outage groups into one issue', () => {
    const refusedError = new TypeError('fetch failed')

    reportUpstreamFailure({
      error: refusedError,
      failureKind: 'unreachable',
      upstreamUrl: 'http://localhost:4000/api/products?page=2',
      httpMethod: 'GET',
    })

    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
    expect(Sentry.captureException).toHaveBeenCalledWith(refusedError, {
      fingerprint: ['api-upstream', 'unreachable'],
      level: 'error',
      tags: {
        'upstream.host': 'localhost:4000',
        'upstream.kind': 'unreachable',
        'http.method': 'GET',
      },
      extra: { upstreamPath: '/api/products' },
    })
  })
})

describe('buildUpstreamFailureResponse', () => {
  it('answers 502 Bad Gateway in the API error shape, never cached', async () => {
    const unreachableResponse = buildUpstreamFailureResponse('unreachable')

    expect(unreachableResponse.status).toBe(502)
    expect(unreachableResponse.headers.get('Cache-Control')).toBe('no-store')
    expect(await unreachableResponse.json()).toEqual({
      statusCode: 502,
      message: 'API temporarily unavailable',
      error: 'Bad Gateway',
    })
  })

  it('answers 504 Gateway Timeout for a hung API', async () => {
    const timeoutResponse = buildUpstreamFailureResponse('timeout')

    expect(timeoutResponse.status).toBe(504)
    expect((await timeoutResponse.json()).error).toBe('Gateway Timeout')
  })
})

describe('isAlreadyReportedUpstreamError', () => {
  it('matches by error name so copies of the class from another bundle layer still match', () => {
    const errorFromOtherBundle = Object.assign(new Error('API temporarily unavailable'), {
      name: UPSTREAM_UNAVAILABLE_ERROR_NAME,
    })

    expect(isAlreadyReportedUpstreamError(errorFromOtherBundle)).toBe(true)
    expect(isAlreadyReportedUpstreamError(new Error('other'))).toBe(false)
  })
})
