export const API_ORIGIN_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'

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

export async function apiClient<T>(path: string, options?: RequestInit): Promise<T> {
  // Spread options before headers — if a caller passes only Authorization,
  // an inverted order would drop Content-Type and NestJS body-parser silently
  // discards the JSON body.
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    // Send HttpOnly refresh cookie on /auth/refresh + /auth/logout.
    // API CORS explicitly allowlists our origin with credentials:true.
    credentials: options?.credentials ?? 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  })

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
