import * as Sentry from '@sentry/nextjs'

export type UpstreamFailureKind = 'unreachable' | 'timeout' | 'client_aborted'

// Below the Vercel function limit, so a hung API gets our 504 instead of a platform kill.
export const UPSTREAM_TIMEOUT_MS = 15_000

export const UPSTREAM_UNAVAILABLE_ERROR_NAME = 'UpstreamUnavailableError'

const LOCAL_API_ORIGIN_URL = 'http://localhost:4000'

const NETWORK_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ETIMEDOUT',
  'EPIPE',
  'UND_ERR_SOCKET',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
])

// The browser only knows the public URL; server code may use a private network URL.
export function resolveApiOriginUrl(): string {
  if (typeof window === 'undefined' && process.env.API_INTERNAL_URL) {
    return process.env.API_INTERNAL_URL
  }
  return process.env.NEXT_PUBLIC_API_URL ?? LOCAL_API_ORIGIN_URL
}

function readErrorCode(candidate: unknown): string | undefined {
  if (typeof candidate !== 'object' || candidate === null || !('code' in candidate)) {
    return undefined
  }
  return typeof candidate.code === 'string' ? candidate.code : undefined
}

function hasNetworkErrorCode(candidate: unknown, depth = 0): boolean {
  if (depth > 3 || typeof candidate !== 'object' || candidate === null) return false
  const errorCode = readErrorCode(candidate)
  if (errorCode && NETWORK_ERROR_CODES.has(errorCode)) return true
  // Node reports "localhost" failures as an AggregateError over ::1 and 127.0.0.1.
  if (candidate instanceof AggregateError) {
    return candidate.errors.some((nestedError) => hasNetworkErrorCode(nestedError, depth + 1))
  }
  return 'cause' in candidate && hasNetworkErrorCode(candidate.cause, depth + 1)
}

function isNamedError(candidate: unknown, errorName: string): boolean {
  return candidate instanceof Error && candidate.name === errorName
}

// null = not a transport failure (a bug in our code), so the caller should rethrow it.
export function classifyUpstreamFailure(
  error: unknown,
  clientSignal?: AbortSignal,
): UpstreamFailureKind | null {
  if (clientSignal?.aborted) return 'client_aborted'
  if (isNamedError(error, 'TimeoutError')) return 'timeout'
  if (hasNetworkErrorCode(error)) return 'unreachable'
  if (error instanceof TypeError && error.message === 'fetch failed') return 'unreachable'
  return null
}

interface UpstreamFailureReport {
  error: unknown
  failureKind: Exclude<UpstreamFailureKind, 'client_aborted'>
  upstreamUrl: string
  httpMethod: string
}

// One fingerprint per failure kind: an outage becomes one issue with a counter, not one
// issue per page or proxied path.
export function reportUpstreamFailure({
  error,
  failureKind,
  upstreamUrl,
  httpMethod,
}: UpstreamFailureReport): void {
  const parsedUpstreamUrl = new URL(upstreamUrl)
  Sentry.captureException(error, {
    fingerprint: ['api-upstream', failureKind],
    level: 'error',
    tags: {
      'upstream.host': parsedUpstreamUrl.host,
      'upstream.kind': failureKind,
      'http.method': httpMethod,
    },
    extra: { upstreamPath: parsedUpstreamUrl.pathname },
  })
}

export function upstreamFailureStatus(
  failureKind: Exclude<UpstreamFailureKind, 'client_aborted'>,
): 502 | 504 {
  return failureKind === 'timeout' ? 504 : 502
}

export function buildUpstreamFailureResponse(
  failureKind: Exclude<UpstreamFailureKind, 'client_aborted'>,
): Response {
  const statusCode = upstreamFailureStatus(failureKind)
  return Response.json(
    {
      statusCode,
      message: 'API temporarily unavailable',
      error: statusCode === 504 ? 'Gateway Timeout' : 'Bad Gateway',
    },
    { status: statusCode, headers: { 'Cache-Control': 'no-store' } },
  )
}

// Compared by name: RSC and SSR layers bundle their own copy of the error class.
export function isAlreadyReportedUpstreamError(originalException: unknown): boolean {
  return (
    originalException instanceof Error && originalException.name === UPSTREAM_UNAVAILABLE_ERROR_NAME
  )
}
