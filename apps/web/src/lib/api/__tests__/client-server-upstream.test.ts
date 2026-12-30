// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Sentry from '@sentry/nextjs'
import {
  apiClient,
  ApiError,
  returnNullWhenNotFound,
  UpstreamUnavailableError,
} from '@/lib/api/client'
import { isServiceUnavailableError } from '@/lib/api/service-unavailable'
import { isAlreadyReportedUpstreamError, UPSTREAM_TIMEOUT_MS } from '@/lib/api/upstream'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

const mockUpstreamFetch = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.stubGlobal('fetch', mockUpstreamFetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
  mockUpstreamFetch.mockReset()
  vi.mocked(Sentry.captureException).mockClear()
})

describe('apiClient on the server when the API is unreachable', () => {
  it('reports one fingerprinted event and throws a 502 error that instrumentation skips', async () => {
    mockUpstreamFetch.mockRejectedValue(
      new TypeError('fetch failed', {
        cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
      }),
    )

    const thrownError = await apiClient('/api/products').catch((error: unknown) => error)

    expect(thrownError).toBeInstanceOf(UpstreamUnavailableError)
    expect(thrownError).toBeInstanceOf(ApiError)
    expect((thrownError as ApiError).status).toBe(502)
    expect(isAlreadyReportedUpstreamError(thrownError)).toBe(true)
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
    expect(vi.mocked(Sentry.captureException).mock.calls[0]?.[1]).toMatchObject({
      fingerprint: ['api-upstream', 'unreachable'],
    })
  })

  it('keeps HTTP error responses as plain ApiError without an upstream report', async () => {
    mockUpstreamFetch.mockResolvedValue(Response.json({ message: 'Not found' }, { status: 404 }))

    const thrownError = await apiClient('/api/products/missing').catch((error: unknown) => error)

    expect(thrownError).toBeInstanceOf(ApiError)
    expect(thrownError).not.toBeInstanceOf(UpstreamUnavailableError)
    expect(Sentry.captureException).not.toHaveBeenCalled()
  })

  it('rethrows the caller abort untouched and does not report it', async () => {
    const callerAbortController = new AbortController()
    callerAbortController.abort()
    const callerAbortError = new DOMException('This operation was aborted', 'AbortError')
    mockUpstreamFetch.mockRejectedValue(callerAbortError)

    await expect(apiClient('/api/products', { signal: callerAbortController.signal })).rejects.toBe(
      callerAbortError,
    )
    expect(Sentry.captureException).not.toHaveBeenCalled()
  })
})

describe('apiClient on the server when the API hangs (#809)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('gives up after the upstream timeout with a reported 504 the error page can recognise', async () => {
    vi.useFakeTimers()
    mockUpstreamFetch.mockReturnValue(new Promise<Response>(() => {}))

    const pendingFailure = apiClient('/api/products/silver-ring').catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(UPSTREAM_TIMEOUT_MS)
    const thrownError = await pendingFailure

    expect(thrownError).toBeInstanceOf(UpstreamUnavailableError)
    expect((thrownError as ApiError).status).toBe(504)
    expect(isServiceUnavailableError(thrownError)).toBe(true)
    expect(vi.mocked(Sentry.captureException).mock.calls[0]?.[1]).toMatchObject({
      fingerprint: ['api-upstream', 'timeout'],
    })
  })

  it('does not time out an answer that arrives before the limit', async () => {
    vi.useFakeTimers()
    mockUpstreamFetch.mockResolvedValue(Response.json({ slug: 'silver-ring' }))

    await expect(apiClient('/api/products/silver-ring')).resolves.toEqual({ slug: 'silver-ring' })
    await vi.advanceTimersByTimeAsync(UPSTREAM_TIMEOUT_MS)
    expect(Sentry.captureException).not.toHaveBeenCalled()
  })
})

describe('returnNullWhenNotFound', () => {
  it('turns a 404 into null so the page can call notFound()', () => {
    expect(returnNullWhenNotFound(new ApiError(404, 'API 404: Product not found'))).toBeNull()
  })

  it('rethrows an outage so the page renders the error boundary, not a 404', () => {
    const upstreamError = new UpstreamUnavailableError('unreachable')

    expect(() => returnNullWhenNotFound(upstreamError)).toThrow(upstreamError)
  })
})
