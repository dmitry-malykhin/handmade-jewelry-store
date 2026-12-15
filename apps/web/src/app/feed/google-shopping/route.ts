import { routing } from '@/i18n/routing'
import { buildGoogleShoppingFeedXml } from '@/lib/feed/build-google-shopping-feed'

// ISR — regenerate feed every 6 hours
export const revalidate = 21600

// #457: kept as a backward-compatible alias for the default locale so any
// Merchant Center feed already configured against this flat URL keeps
// working — new setups should point at /feed/google-shopping/[locale].
export async function GET(): Promise<Response> {
  const xml = await buildGoogleShoppingFeedXml(routing.defaultLocale)

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=21600, stale-while-revalidate=3600',
    },
  })
}
