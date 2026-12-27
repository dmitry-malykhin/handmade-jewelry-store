import { getSecurityEmail } from '@/lib/config/contact'
import { getSiteUrl } from '@/lib/config/site-url'
import { buildSecurityTxt } from '@/lib/security/security-txt'

// Per request so Expires always moves forward; contact env is read at runtime, not build.
export const dynamic = 'force-dynamic'

export function GET(): Response {
  const securityEmail = getSecurityEmail()
  if (securityEmail === null) return new Response('Not Found', { status: 404 })

  const securityTxt = buildSecurityTxt({
    contactEmail: securityEmail,
    siteUrl: getSiteUrl(),
    generatedAt: new Date(),
  })

  return new Response(securityTxt, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  })
}
