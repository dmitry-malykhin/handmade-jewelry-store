import { notFound } from 'next/navigation'
import { routing, type Locale } from '@/i18n/routing'
import { buildGoogleShoppingFeedXml } from '@/lib/feed/build-google-shopping-feed'

// ISR — regenerate feed every 6 hours
export const revalidate = 21600

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }))
}

function isSupportedLocale(locale: string): locale is Locale {
  return (routing.locales as readonly string[]).includes(locale)
}

interface RouteParams {
  params: Promise<{ locale: string }>
}

// #457: one feed per locale, each linking to the matching-language product
// page — a feed configured for target country=ES/RU in Merchant Center must
// not send English landing pages, or MC disapproves on language mismatch.
export async function GET(_request: Request, { params }: RouteParams): Promise<Response> {
  const { locale } = await params
  if (!isSupportedLocale(locale)) notFound()

  const xml = await buildGoogleShoppingFeedXml(locale)

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=21600, stale-while-revalidate=3600',
    },
  })
}
