import { getSiteUrl } from '@/lib/config/site-url'
import { sanitizeDescriptionForSeo } from './sanitize-description'

const SITE_URL = getSiteUrl()

// Caps the JSON-LD payload size; well above any real product description.
const PRODUCT_JSON_LD_DESCRIPTION_MAX_LENGTH = 5000

export function generateOrganizationJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Senichka — Handmade Beaded Jewelry',
    url: SITE_URL,
    logo: `${SITE_URL}/icon-512.png`,
    // sameAs lists verified social profiles — update once accounts are created
    sameAs: [] as string[],
  }
}

export interface BreadcrumbItem {
  name: string
  href: string
}

export function generateBreadcrumbJsonLd(items: BreadcrumbItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `${SITE_URL}${item.href}`,
    })),
  }
}

export interface ProductJsonLdReview {
  authorName: string
  rating: number
  comment: string | null
  createdAt: string
}

export interface ProductJsonLdProps {
  title: string
  description: string
  price: string
  images: string[]
  slug: string
  stock: number
  material: string | null
  sku: string | null
  avgRating: number
  reviewCount: number
  locale: string
  // #461: top approved reviews — individual Review nodes give Google more
  // chances to render the star snippet than aggregateRating alone.
  reviews?: ProductJsonLdReview[]
}

// Handmade pieces ship brand new, never used/refurbished — this never varies
// per product, so it's a constant rather than a prop.
const PRODUCT_ITEM_CONDITION = 'https://schema.org/NewCondition'

// Google Search Console warns on offers with no expiration — a far-future,
// rolling 1-year date satisfies the check without us tracking per-product
// sale windows we don't have.
const PRICE_VALID_FOR_DAYS = 365

export interface HowToStep {
  name: string
  text: string
}

/**
 * Build a HowTo JSON-LD object — used on the ring size guide so Google can
 * show rich results for "how to measure ring size" queries.
 *
 * The `name` is the page title; `description` is a one-line summary;
 * `steps` is the ordered list of methods.
 */
export function generateHowToJsonLd({
  name,
  description,
  url,
  steps,
}: {
  name: string
  description: string
  url: string
  steps: HowToStep[]
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name,
    description,
    url: `${SITE_URL}${url}`,
    step: steps.map((step, index) => ({
      '@type': 'HowToStep',
      position: index + 1,
      name: step.name,
      text: step.text,
    })),
  }
}

export function generateProductJsonLd(product: ProductJsonLdProps) {
  const priceValidUntil = new Date(Date.now() + PRICE_VALID_FOR_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10)

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    description: sanitizeDescriptionForSeo(
      product.description,
      PRODUCT_JSON_LD_DESCRIPTION_MAX_LENGTH,
    ),
    // Omitted, not [], when there is no photo: an empty image array is an invalid Product.
    ...(product.images.length > 0 && { image: product.images }),
    brand: { '@type': 'Brand', name: 'Senichka' },
    ...(product.sku && { sku: product.sku }),
    ...(product.material && { material: product.material }),
    ...(product.avgRating > 0 && {
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: product.avgRating,
        reviewCount: product.reviewCount,
      },
    }),
    ...(product.reviews &&
      product.reviews.length > 0 && {
        review: product.reviews.map((review) => ({
          '@type': 'Review',
          author: { '@type': 'Person', name: review.authorName },
          reviewRating: { '@type': 'Rating', ratingValue: review.rating, bestRating: 5 },
          ...(review.comment && { reviewBody: review.comment }),
          datePublished: review.createdAt,
        })),
      }),
    offers: {
      '@type': 'Offer',
      price: parseFloat(product.price).toFixed(2),
      priceCurrency: 'USD',
      priceValidUntil,
      itemCondition: PRODUCT_ITEM_CONDITION,
      availability:
        product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: `${SITE_URL}/${product.locale}/products/${product.slug}`,
    },
  }
}

export interface FaqQuestion {
  question: string
  answer: string
}

/**
 * FAQPage JSON-LD — Google uses this to render expandable FAQ rich results
 * directly in the SERP. Eligible only when every Q&A is visible on the page
 * (Google rejects pages where answers are hidden behind login/paywall).
 */
export function generateFaqJsonLd(items: FaqQuestion[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  }
}
