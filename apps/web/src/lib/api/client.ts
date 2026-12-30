import {
  classifyUpstreamFailure,
  reportUpstreamFailure,
  resolveApiOriginUrl,
  UPSTREAM_TIMEOUT_MS,
  UPSTREAM_UNAVAILABLE_ERROR_NAME,
  upstreamFailureStatus,
  type UpstreamFailureKind,
} from '@/lib/api/upstream'
import { UPSTREAM_UNAVAILABLE_DIGEST } from '@/lib/api/service-unavailable'

export const API_ORIGIN_URL = resolveApiOriginUrl()

// #706: with the same-origin proxy on, the browser calls /api/* on the web origin
// (app/api/[...apiPath]/route.ts forwards it), so the refresh cookie is first-party.
// Server-side code has no origin to be relative to and always calls the API directly.
const isBrowser = typeof window !== 'undefined'
const isSameOriginProxyEnabled = process.env.NEXT_PUBLIC_API_SAME_ORIGIN_PROXY === 'true'

export const API_BASE_URL = isBrowser && isSameOriginProxyEnabled ? '' : API_ORIGIN_URL

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

// Thrown by server-side calls when the API cannot be reached. Already reported with a
// grouping fingerprint, so instrumentation drops it instead of reporting it per page.
export class UpstreamUnavailableError extends ApiError {
  public readonly digest = UPSTREAM_UNAVAILABLE_DIGEST

  constructor(public readonly failureKind: Exclude<UpstreamFailureKind, 'client_aborted'>) {
    super(upstreamFailureStatus(failureKind), 'API temporarily unavailable')
    this.name = UPSTREAM_UNAVAILABLE_ERROR_NAME
  }
}

// Server only: in the browser a failed fetch usually means the visitor went offline.
function toServerUpstreamError(error: unknown, requestUrl: string, options?: RequestInit): unknown {
  if (isBrowser) return error
  const failureKind = classifyUpstreamFailure(error, options?.signal ?? undefined)
  if (failureKind === null || failureKind === 'client_aborted') return error
  reportUpstreamFailure({
    error,
    failureKind,
    upstreamUrl: requestUrl,
    httpMethod: options?.method ?? 'GET',
  })
  return new UpstreamUnavailableError(failureKind)
}

// Promise.race instead of AbortSignal.timeout: a signal opts the fetch out of Next's
// per-render memoization, so generateMetadata and the page would each hit the API.
// The Data Cache and ISR are unaffected either way (checked in next 15.5 patch-fetch).
async function awaitWithinUpstreamTimeout<T>(pendingRequest: Promise<T>): Promise<T> {
  let upstreamTimeoutHandle: ReturnType<typeof setTimeout> | undefined
  const upstreamTimeoutRejection = new Promise<never>((_resolve, reject) => {
    upstreamTimeoutHandle = setTimeout(() => {
      const upstreamTimeoutError = new Error(`API did not respond within ${UPSTREAM_TIMEOUT_MS} ms`)
      upstreamTimeoutError.name = 'TimeoutError'
      reject(upstreamTimeoutError)
    }, UPSTREAM_TIMEOUT_MS)
  })
  try {
    return await Promise.race([pendingRequest, upstreamTimeoutRejection])
  } finally {
    clearTimeout(upstreamTimeoutHandle)
  }
}

// For .catch() on pages that call notFound(): only a real 404 means "no such page".
// An outage must reach error.tsx as 5xx, or crawlers drop live products from the index.
export function returnNullWhenNotFound(error: unknown): null {
  if (error instanceof ApiError && error.status === 404) return null
  throw error
}

export async function apiClient<T>(path: string, options?: RequestInit): Promise<T> {
  // Spread options before headers — if a caller passes only Authorization,
  // an inverted order would drop Content-Type and NestJS body-parser silently
  // discards the JSON body.
  const requestUrl = `${API_BASE_URL}${path}`
  let response: Response
  try {
    const pendingResponse = fetch(requestUrl, {
      ...options,
      // Send HttpOnly refresh cookie on /auth/refresh + /auth/logout.
      // API CORS explicitly allowlists our origin with credentials:true.
      credentials: options?.credentials ?? 'include',
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
    })
    // Server only: the browser has its own network timeouts and the visitor can reload.
    response = isBrowser ? await pendingResponse : await awaitWithinUpstreamTimeout(pendingResponse)
  } catch (error) {
    throw toServerUpstreamError(error, requestUrl, options)
  }

  if (!response.ok) {
    let errorMessage = `${response.status}: ${response.statusText} — ${path}`
    let errorDetails: unknown
    try {
      const errorBody = (await response.json()) as { message?: string | string[] }
      errorDetails = errorBody
      if (errorBody.message) {
        const bodyMessage = Array.isArray(errorBody.message)
          ? errorBody.message.join(', ')
          : errorBody.message
        errorMessage = `${response.status}: ${bodyMessage}`
      }
    } catch {
      // response body is not JSON — keep default message
    }
    throw new ApiError(response.status, `API ${errorMessage}`, errorDetails)
  }

  if (response.status === 204) return undefined as T

  return response.json() as Promise<T>
}
