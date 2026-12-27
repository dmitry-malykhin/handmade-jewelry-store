// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Sentry from '@sentry/nextjs'
import { apiClient, ApiError, UpstreamUnavailableError } from '@/lib/api/client'
import { isAlreadyReportedUpstreamError } from '@/lib/api/upstream'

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
