import {
  classifyUpstreamFailure,
  reportUpstreamFailure,
  resolveApiOriginUrl,
  UPSTREAM_UNAVAILABLE_ERROR_NAME,
  upstreamFailureStatus,
  type UpstreamFailureKind,
} from '@/lib/api/upstream'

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

export async function apiClient<T>(path: string, options?: RequestInit): Promise<T> {
  // Spread options before headers — if a caller passes only Authorization,
  // an inverted order would drop Content-Type and NestJS body-parser silently
  // discards the JSON body.
  const requestUrl = `${API_BASE_URL}${path}`
  let response: Response
  try {
    response = await fetch(requestUrl, {
      ...options,
      // Send HttpOnly refresh cookie on /auth/refresh + /auth/logout.
      // API CORS explicitly allowlists our origin with credentials:true.
      credentials: options?.credentials ?? 'include',
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
    })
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
