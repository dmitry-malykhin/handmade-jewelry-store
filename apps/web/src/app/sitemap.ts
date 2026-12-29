import type { MetadataRoute } from 'next'
import { fetchAllProducts, fetchCategories } from '@/lib/api/products'
import { routing } from '@/i18n/routing'
import { logger } from '@/lib/logger'
import { getSiteUrl } from '@/lib/config/site-url'

const SITE_URL = getSiteUrl()

// ISR — regenerate sitemap every hour alongside catalog revalidation
export const revalidate = 3600

// #463: Google flags "hreflang error: no return tag" when translated URLs
// appear in the sitemap without pointing back at each other. `path` is the
// route without locale prefix (e.g. "/faq", `/products/${slug}`).
function buildSitemapAlternates(path: string): Record<string, string> {
  const languages: Record<string, string> = {}
  for (const locale of routing.locales) {
    languages[locale] = `${SITE_URL}/${locale}${path}`
  }
  languages['x-default'] = `${SITE_URL}/${routing.defaultLocale}${path}`
  return languages
}

// #462: Google Images/Lens is a real traffic source for a visually-driven
// category like handmade jewelry — cap matches the fix hypothesis and stays
// well under Google's own 1,000-images-per-URL sitemap limit.
const MAX_SITEMAP_IMAGES_PER_PRODUCT = 5

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let products: { slug: string; updatedAt: string; images: string[] }[] = []
  let categories: { slug: string }[] = []

  try {
    // fetchAllProducts paginates through the API's 100-per-page cap so the
    // sitemap stays correct as the catalogue grows past 100 SKUs.
    const [allProducts, categoriesResponse] = await Promise.all([
      fetchAllProducts(),
      fetchCategories(),
    ])
    products = allProducts
    categories = categoriesResponse
  } catch (error) {
    // Sitemap is critical for SEO — a silent failure here makes the bug invisible
    // until Google stops crawling product pages. Log loudly so it shows up in Sentry / log aggregation.
    logger.error('sitemap.products-fetch.failed', {
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
  }

  // One row per *route* (not per locale) — each becomes N sitemap entries
  // (one per locale) sharing the same `alternates.languages` return-tag map.
  const staticRoutes: Array<{
    path: string
    changeFrequency: NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>
    priority: number
  }> = [
    // Home is the catalog — daily change frequency, highest priority
    { path: '', changeFrequency: 'daily', priority: 1.0 },
    // High-SEO-value evergreen content; rarely changes.
    { path: '/ring-size-guide', changeFrequency: 'yearly', priority: 0.6 },
    // Trust pages — evergreen, conversion-critical for handmade jewelry
    { path: '/faq', changeFrequency: 'monthly', priority: 0.7 },
    { path: '/shipping', changeFrequency: 'monthly', priority: 0.6 },
    { path: '/refund-policy', changeFrequency: 'monthly', priority: 0.6 },
    { path: '/care', changeFrequency: 'yearly', priority: 0.5 },
    { path: '/about', changeFrequency: 'monthly', priority: 0.7 },
    { path: '/contact', changeFrequency: 'yearly', priority: 0.6 },
    { path: '/privacy', changeFrequency: 'yearly', priority: 0.3 },
    { path: '/terms', changeFrequency: 'yearly', priority: 0.3 },
    { path: '/impressum', changeFrequency: 'yearly', priority: 0.3 },
    ...categories.map((category) => ({
      // #454: real indexable route — the old `/?categorySlug=` parameter URL
      // self-canonicalized back to the catalog root and never ranked.
      path: `/categories/${category.slug}`,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
  ]

  const staticEntries: MetadataRoute.Sitemap = staticRoutes.flatMap((route) => {
    const alternates = { languages: buildSitemapAlternates(route.path) }
    return routing.locales.map((locale) => ({
      url: `${SITE_URL}/${locale}${route.path}`,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
      alternates,
    }))
  })

  const productEntries: MetadataRoute.Sitemap = products.flatMap((product) => {
    const alternates = { languages: buildSitemapAlternates(`/products/${product.slug}`) }
    const images = product.images.slice(0, MAX_SITEMAP_IMAGES_PER_PRODUCT)
    return routing.locales.map((locale) => ({
      url: `${SITE_URL}/${locale}/products/${product.slug}`,
      lastModified: new Date(product.updatedAt),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
      alternates,
      ...(images.length > 0 && { images }),
    }))
  })

  return [...staticEntries, ...productEntries]
}
