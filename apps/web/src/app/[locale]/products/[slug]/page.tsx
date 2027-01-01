import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { readCspNonce } from '@/lib/csp-nonce'
import { returnNullWhenNotFound } from '@/lib/api/client'
import { fetchProductBySlug } from '@/lib/api/products'
import { fetchProductReviews } from '@/lib/api/reviews'
import { generateBreadcrumbJsonLd, generateProductJsonLd } from '@/lib/seo/json-ld'
import { buildLocaleAlternates } from '@/lib/seo/alternates'
import { truncateForMeta } from '@/lib/seo/sanitize-description'
import { ReviewsSection } from '@/components/features/reviews/reviews-section'
import { ProductDetail } from './_components/product-detail'
import { RelatedProducts } from './_components/related-products'
import { ProductViewTracker } from './_components/product-view-tracker'
import { JsonLdScript } from '@/components/seo/json-ld-script'

// 1 h ISR — matches the catalog window.
export const revalidate = 3600

// #461: individual Review nodes give Google more chances to render the star
// snippet than aggregateRating alone — 3 is plenty without bloating the payload.
const JSON_LD_REVIEW_COUNT = 3

interface ProductPageProps {
  params: Promise<{ locale: string; slug: string }>
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { locale, slug } = await params

  const product = await fetchProductBySlug(slug).catch(returnNullWhenNotFound)
  if (!product) return {}

  const t = await getTranslations({ locale, namespace: 'productDetail' })
  // Stripping HTML can leave nothing (e.g. a description that was pure
  // markup) — fall back to a localized generic line rather than ship an
  // empty <meta description>.
  const description =
    truncateForMeta(product.description) || t('metaDescriptionFallback', { title: product.title })
  const primaryImage = product.images[0]
  const price = parseFloat(product.price).toFixed(2)
  const availability = product.stock > 0 ? 'in stock' : 'out of stock'

  return {
    title: product.title,
    description,
    openGraph: {
      title: product.title,
      description,
      // 'website' keeps Next.js OpenGraph types happy; product-specific fields go via `other`.
      type: 'website',
      ...(primaryImage && {
        images: [{ url: primaryImage, width: 800, height: 800, alt: product.title }],
      }),
    },
    // Without this the card shows the site-wide twitter-image instead of the product photo (#465).
    // No images key without a photo: the brand card stays, never a placeholder.
    twitter: {
      card: primaryImage ? 'summary_large_image' : 'summary',
      title: product.title,
      description,
      ...(primaryImage && { images: [{ url: primaryImage, alt: product.title }] }),
    },
    // Pinterest Rich Pins + Facebook product metadata via OpenGraph Product tags.
    other: {
      'og:type': 'product',
      'product:price:amount': price,
      'product:price:currency': 'USD',
      'product:availability': availability,
      'product:condition': 'new',
      'product:brand': 'Senichka',
      ...(product.sku && { 'product:retailer_item_id': product.sku }),
    },
    alternates: buildLocaleAlternates(locale, `/products/${slug}`),
  }
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { locale, slug } = await params
  setRequestLocale(locale)

  // .catch + sync notFound() instead of try/catch — notFound() throws
  // NEXT_HTTP_ERROR_FALLBACK;404, which a surrounding catch could swallow.
  // Fetch runs before getTranslations so the 404 fires before a Suspense
  // boundary downgrades it to a streamed 200.
  const product = await fetchProductBySlug(slug).catch(returnNullWhenNotFound)
  if (!product) notFound()

  const t = await getTranslations('productDetail')

  // Best-effort — a reviews-API hiccup must not block the page itself, it
  // just means the JSON-LD ships without individual Review nodes this time.
  const reviews = await fetchProductReviews(slug, 1, JSON_LD_REVIEW_COUNT)
    .then((response) => response.data)
    .catch(() => [])

  const productJsonLd = generateProductJsonLd({
    title: product.title,
    description: product.description,
    price: product.price,
    images: product.images,
    slug: product.slug,
    stock: product.stock,
    material: product.material,
    sku: product.sku,
    avgRating: product.avgRating,
    reviewCount: product.reviewCount,
    locale,
    reviews: reviews.map((review) => ({
      authorName: review.displayName,
      rating: review.rating,
      comment: review.comment,
      createdAt: review.createdAt,
    })),
  })

  const breadcrumbJsonLd = generateBreadcrumbJsonLd([
    { name: t('breadcrumbHome'), href: `/${locale}` },
    ...(product.category
      ? [
          {
            name: product.category.name,
            href: `/${locale}/categories/${product.category.slug}`,
          },
        ]
      : []),
    { name: product.title, href: `/${locale}/products/${slug}` },
  ])

  const nonce = await readCspNonce()

  return (
    <>
      <JsonLdScript jsonLd={productJsonLd} nonce={nonce} />
      <JsonLdScript jsonLd={breadcrumbJsonLd} nonce={nonce} />

      <ProductViewTracker
        productId={product.id}
        slug={product.slug}
        title={product.title}
        priceUsd={parseFloat(product.price)}
        categorySlug={product.category?.slug}
        stockType={product.stockType}
        imageUrl={product.images[0]}
      />

      <div className="container mx-auto px-4 py-8">
        <ProductDetail product={product} />
        <ReviewsSection
          productId={product.id}
          productSlug={product.slug}
          initialAvgRating={product.avgRating}
          initialReviewCount={product.reviewCount}
        />
        <RelatedProducts
          currentSlug={product.slug}
          categorySlug={product.category?.slug}
          categoryName={product.category?.name}
        />
      </div>
    </>
  )
}
