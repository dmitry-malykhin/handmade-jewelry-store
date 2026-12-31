import { fetchAllProducts } from '@/lib/api/products'
import { logger } from '@/lib/logger'
import { getSiteUrl } from '@/lib/config/site-url'
import { sanitizeDescriptionForSeo } from '@/lib/seo/sanitize-description'
import type { Locale } from '@/i18n/routing'
import type { Product } from '@jewelry/shared'

const SITE_URL = getSiteUrl()
const BRAND = 'Senichka'
// Mirrors SHIPPING_OPTIONS.standard.baseCost; duplicated as a literal to keep
// this route in the static edge runtime without pulling the whole checkout lib.
const STANDARD_SHIPPING_COST_USD = '5.99'
// Max additional images Google Merchant Center accepts per item.
const ADDITIONAL_IMAGE_LIMIT = 10
// Return window matches /refund-policy — 14 days from delivery (CRD Art. 9).
const RETURN_WINDOW_DAYS = 14

// Google Product Category IDs for the jewelry taxonomy (Apparel & Accessories
// > Jewelry). Mapping by our catalog slugs — anything unmapped falls back to
// the generic "Jewelry" root so MC does not reject the item outright.
const GOOGLE_PRODUCT_CATEGORY_BY_SLUG: Record<string, number> = {
  rings: 194,
  necklaces: 191,
  bracelets: 187,
  earrings: 193,
}
const GOOGLE_PRODUCT_CATEGORY_FALLBACK = 188

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function hasRealPhoto(product: Product): boolean {
  return Boolean(product.images[0]?.trim())
}

function mapAvailability(stock: number, stockType: string): string {
  if (stock > 0) return 'in_stock'
  if (stockType === 'MADE_TO_ORDER') return 'preorder'
  return 'out_of_stock'
}

function resolveGoogleCategoryId(categorySlug: string | undefined): number {
  if (!categorySlug) return GOOGLE_PRODUCT_CATEGORY_FALLBACK
  return GOOGLE_PRODUCT_CATEGORY_BY_SLUG[categorySlug] ?? GOOGLE_PRODUCT_CATEGORY_FALLBACK
}

// #457: locale-prefixed landing page URL — a feed configured for target
// country=ES/RU in Merchant Center must link to the matching-language page,
// or MC disapproves items for "landing page language mismatch".
function buildProductEntry(product: Product, locale: Locale): string {
  const price = parseFloat(product.price).toFixed(2)
  const productUrl = `${SITE_URL}/${locale}/products/${product.slug}`
  const imageUrl = product.images[0]
  const availability = mapAvailability(product.stock, product.stockType)
  const googleCategoryId = resolveGoogleCategoryId(product.category?.slug)

  // Up to 10 extra images under the hero; preserves gallery for the Shopping
  // card hover carousel.
  const additionalImages = product.images
    .slice(1, ADDITIONAL_IMAGE_LIMIT + 1)
    .map((url) => `      <g:additional_image_link>${escapeXml(url)}</g:additional_image_link>`)
    .join('\n')

  // #457 MVP shortcut: product title/description have no per-locale translation
  // in the DB (title/description are single plain-text fields — see
  // packages/shared/src/index.ts), so every locale feed currently ships the
  // same English copy; only the landing page URL and feed metadata are
  // localized. Translating product content requires new schema fields + admin
  // UI, tracked separately in #post-mvp-product-i18n.
  return `
    <item>
      <g:id>${escapeXml(product.id)}</g:id>
      <g:title>${escapeXml(product.title)}</g:title>
      <g:description>${escapeXml(sanitizeDescriptionForSeo(product.description, 5000))}</g:description>
      <g:link>${escapeXml(productUrl)}</g:link>
      <g:image_link>${escapeXml(imageUrl ?? '')}</g:image_link>
${additionalImages}
      <g:price>${price} USD</g:price>
      <g:availability>${availability}</g:availability>
      <g:condition>new</g:condition>
      <g:brand>${BRAND}</g:brand>
      <g:identifier_exists>no</g:identifier_exists>
      <g:age_group>adult</g:age_group>
      ${product.sku ? `<g:mpn>${escapeXml(product.sku)}</g:mpn>` : ''}
      ${product.material ? `<g:material>${escapeXml(product.material)}</g:material>` : ''}
      ${product.weightGrams ? `<g:shipping_weight>${product.weightGrams} g</g:shipping_weight>` : ''}
      <g:product_type>${escapeXml(product.category?.name ?? 'Jewelry')}</g:product_type>
      <g:google_product_category>${googleCategoryId}</g:google_product_category>
      <g:shipping>
        <g:country>US</g:country>
        <g:service>Standard</g:service>
        <g:price>${STANDARD_SHIPPING_COST_USD} USD</g:price>
      </g:shipping>
      <g:return_policy>
        <g:country>US</g:country>
        <g:policy>RETURN_IN_X_DAYS_NO_FEE</g:policy>
        <g:return_days>${RETURN_WINDOW_DAYS}</g:return_days>
      </g:return_policy>
    </item>`
}

export async function buildGoogleShoppingFeedXml(locale: Locale): Promise<string> {
  let products: Product[] = []

  try {
    // fetchAllProducts paginates the public listing endpoint (capped at 100
    // per page by the API) so the feed contains every ACTIVE SKU, not just the
    // first page. Google Merchant Center expects the complete catalogue.
    const allProducts = await fetchAllProducts()
    const activeProducts = allProducts.filter((product) => product.status === 'ACTIVE')
    // Merchant Center disapproves an item with an empty image_link and rejects stand-in
    // images, so a product without a real photo stays out of the feed until it has one (#847).
    products = activeProducts.filter(hasRealPhoto)
    const skippedProductSlugs = activeProducts
      .filter((product) => !hasRealPhoto(product))
      .map((product) => product.slug)
    if (skippedProductSlugs.length > 0) {
      logger.warn('feed.google-shopping.products-skipped-without-photo', {
        locale,
        skippedCount: skippedProductSlugs.length,
        skippedProductSlugs,
      })
    }
  } catch (error) {
    // Google Merchant Center pulls this feed daily — silently returning empty
    // would freeze our Shopping campaign. Log loudly so the failure is visible.
    logger.error('feed.google-shopping.products-fetch.failed', {
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      locale,
    })
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${BRAND} — Handmade Beaded Jewelry</title>
    <link>${SITE_URL}/${locale}</link>
    <description>Handmade beaded jewelry — bracelets, necklaces, earrings crafted with Czech beads</description>
${products.map((product) => buildProductEntry(product, locale)).join('\n')}
  </channel>
</rss>`
}
