import {
  buildProxyRequestHeaders,
  buildProxyResponseHeaders,
  buildUpstreamApiUrl,
  isTraversalFreeApiPath,
  readRequestBodyWithinLimit,
} from '@/lib/api/same-origin-proxy'
import {
  buildUpstreamFailureResponse,
  classifyUpstreamFailure,
  reportUpstreamFailure,
  resolveApiOriginUrl,
  UPSTREAM_TIMEOUT_MS,
} from '@/lib/api/upstream'

// Same-origin proxy to the NestJS API (#706). Only reachable when the browser is told to
// use it (NEXT_PUBLIC_API_SAME_ORIGIN_PROXY=true); more specific app/api routes win.
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

interface ApiProxyRouteContext {
  params: Promise<{ apiPath: string[] }>
}

async function proxyToApi(request: Request, context: ApiProxyRouteContext): Promise<Response> {
  const { apiPath } = await context.params
  if (!isTraversalFreeApiPath(apiPath)) return new Response(null, { status: 400 })

  const requestUrl = new URL(request.url)
  const upstreamUrl = buildUpstreamApiUrl(resolveApiOriginUrl(), apiPath, requestUrl.search)
  const hasRequestBody = request.method !== 'GET' && request.method !== 'HEAD'
  const requestBody = hasRequestBody ? await readRequestBodyWithinLimit(request) : undefined
  if (requestBody === null) return new Response(null, { status: 413 })

  let upstreamResponse: Response
  try {
    upstreamResponse = await fetch(upstreamUrl, {
      method: request.method,
      headers: buildProxyRequestHeaders(request.headers, process.env.PROXY_SHARED_SECRET),
      body: requestBody,
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)]),
    })
  } catch (error) {
    const failureKind = classifyUpstreamFailure(error, request.signal)
    if (failureKind === null) throw error
    // 499 is the de-facto "client closed request"; nobody is left to read it.
    if (failureKind === 'client_aborted') return new Response(null, { status: 499 })
    reportUpstreamFailure({
      error,
      failureKind,
      upstreamUrl,
      httpMethod: request.method,
    })
    return buildUpstreamFailureResponse(failureKind)
  }

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: buildProxyResponseHeaders(upstreamResponse.headers),
  })
}

export const GET = proxyToApi
export const POST = proxyToApi
export const PUT = proxyToApi
export const PATCH = proxyToApi
export const DELETE = proxyToApi
