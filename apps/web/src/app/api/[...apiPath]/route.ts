import {
  buildProxyRequestHeaders,
  buildProxyResponseHeaders,
  buildUpstreamApiUrl,
  isTraversalFreeApiPath,
} from '@/lib/api/same-origin-proxy'

// Same-origin proxy to the NestJS API (#706). Only reachable when the browser is told to
// use it (NEXT_PUBLIC_API_SAME_ORIGIN_PROXY=true); more specific app/api routes win.
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

interface ApiProxyRouteContext {
  params: Promise<{ apiPath: string[] }>
}

const API_ORIGIN_URL =
  process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'

async function proxyToApi(request: Request, context: ApiProxyRouteContext): Promise<Response> {
  const { apiPath } = await context.params
  if (!isTraversalFreeApiPath(apiPath)) return new Response(null, { status: 400 })

  const requestUrl = new URL(request.url)
  const upstreamUrl = buildUpstreamApiUrl(API_ORIGIN_URL, apiPath, requestUrl.search)
  const hasRequestBody = request.method !== 'GET' && request.method !== 'HEAD'

  const upstreamResponse = await fetch(upstreamUrl, {
    method: request.method,
    headers: buildProxyRequestHeaders(request.headers, process.env.PROXY_SHARED_SECRET),
    body: hasRequestBody ? await request.arrayBuffer() : undefined,
    redirect: 'manual',
    cache: 'no-store',
  })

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
