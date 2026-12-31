import { describe, it, expect } from 'vitest'
import {
  generateProductJsonLd,
  generateBreadcrumbJsonLd,
  generateOrganizationJsonLd,
  generateFaqJsonLd,
} from '../json-ld'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

const baseProduct = {
  title: 'Sterling Silver Moonstone Ring',
  description: 'A beautiful handcrafted ring with natural moonstone.',
  price: '49.99',
  images: ['https://cdn.example.com/ring-1.jpg', 'https://cdn.example.com/ring-2.jpg'],
  slug: 'sterling-silver-moonstone-ring',
  stock: 3,
  material: 'Sterling Silver 925',
  sku: 'SKU-RING-001',
  avgRating: 4.5,
  reviewCount: 12,
  locale: 'en',
}

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/lib/seo')
  await $allureSubSuite('json-ld')
  await $allureSeverity('normal')
})

describe('generateProductJsonLd', () => {
  it('omits the image property when the product has no photo (#847)', () => {
    const result = generateProductJsonLd({ ...baseProduct, images: [] })

    expect(result).not.toHaveProperty('image')
  })

  it('sets correct @context and @type for Schema.org Product', () => {
    const result = generateProductJsonLd(baseProduct)

    expect(result['@context']).toBe('https://schema.org')
    expect(result['@type']).toBe('Product')
  })

  it('maps title, description, images and material correctly', () => {
    const result = generateProductJsonLd(baseProduct)

    expect(result.name).toBe(baseProduct.title)
    expect(result.description).toBe(baseProduct.description)
    expect(result.image).toEqual(baseProduct.images)
    expect(result.material).toBe(baseProduct.material)
  })

  it('includes sku when provided', () => {
    const result = generateProductJsonLd(baseProduct)
    expect(result.sku).toBe('SKU-RING-001')
  })

  it('omits sku when null', () => {
    const result = generateProductJsonLd({ ...baseProduct, sku: null })
    expect(result.sku).toBeUndefined()
  })

  it('sets InStock availability when stock > 0', () => {
    const result = generateProductJsonLd({ ...baseProduct, stock: 1 })
    expect(result.offers.availability).toBe('https://schema.org/InStock')
  })

  it('sets OutOfStock availability when stock is 0', () => {
    const result = generateProductJsonLd({ ...baseProduct, stock: 0 })
    expect(result.offers.availability).toBe('https://schema.org/OutOfStock')
  })

  it('formats price to 2 decimal places in offers', () => {
    const result = generateProductJsonLd({ ...baseProduct, price: '49.9' })
    expect(result.offers.price).toBe('49.90')
  })

  it('sets priceCurrency to USD', () => {
    const result = generateProductJsonLd(baseProduct)
    expect(result.offers.priceCurrency).toBe('USD')
  })

  it('includes aggregateRating when avgRating > 0', () => {
    const result = generateProductJsonLd(baseProduct)

    expect(result.aggregateRating).toEqual({
      '@type': 'AggregateRating',
      ratingValue: 4.5,
      reviewCount: 12,
    })
  })

  it('omits aggregateRating when avgRating is 0', () => {
    const result = generateProductJsonLd({ ...baseProduct, avgRating: 0 })
    expect(result.aggregateRating).toBeUndefined()
  })

  it('builds the product URL as /<locale>/products/<slug> so Google can validate it (#455)', () => {
    const enResult = generateProductJsonLd(baseProduct)
    expect(enResult.offers.url).toMatch(/\/en\/products\/sterling-silver-moonstone-ring$/)

    const ruResult = generateProductJsonLd({ ...baseProduct, locale: 'ru' })
    expect(ruResult.offers.url).toMatch(/\/ru\/products\/sterling-silver-moonstone-ring$/)
  })

  // ── #461: brand, itemCondition, priceValidUntil, individual review nodes ──

  it('always includes brand as Senichka', () => {
    const result = generateProductJsonLd(baseProduct)
    expect(result.brand).toEqual({ '@type': 'Brand', name: 'Senichka' })
  })

  it('always sets itemCondition to NewCondition — handmade pieces never ship used', () => {
    const result = generateProductJsonLd(baseProduct)
    expect(result.offers.itemCondition).toBe('https://schema.org/NewCondition')
  })

  it('sets priceValidUntil to a future ISO date so Search Console stops warning about expiration', () => {
    const result = generateProductJsonLd(baseProduct)
    expect(result.offers.priceValidUntil).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(new Date(result.offers.priceValidUntil).getTime()).toBeGreaterThan(Date.now())
  })

  it('omits review when no reviews are provided', () => {
    const result = generateProductJsonLd(baseProduct)
    expect(result.review).toBeUndefined()
  })

  it('omits review when an empty reviews array is provided', () => {
    const result = generateProductJsonLd({ ...baseProduct, reviews: [] })
    expect(result.review).toBeUndefined()
  })

  it('maps each review into a Review node with author and reviewRating', () => {
    const result = generateProductJsonLd({
      ...baseProduct,
      reviews: [
        {
          authorName: 'Jane D.',
          rating: 5,
          comment: 'Beautiful ring!',
          createdAt: '2026-01-15T00:00:00.000Z',
        },
        { authorName: 'Alex', rating: 4, comment: null, createdAt: '2026-01-10T00:00:00.000Z' },
      ],
    })

    expect(result.review).toEqual([
      {
        '@type': 'Review',
        author: { '@type': 'Person', name: 'Jane D.' },
        reviewRating: { '@type': 'Rating', ratingValue: 5, bestRating: 5 },
        reviewBody: 'Beautiful ring!',
        datePublished: '2026-01-15T00:00:00.000Z',
      },
      {
        '@type': 'Review',
        author: { '@type': 'Person', name: 'Alex' },
        reviewRating: { '@type': 'Rating', ratingValue: 4, bestRating: 5 },
        datePublished: '2026-01-10T00:00:00.000Z',
      },
    ])
  })
})

describe('generateBreadcrumbJsonLd', () => {
  it('sets correct @context and @type for BreadcrumbList', () => {
    const result = generateBreadcrumbJsonLd([{ name: 'Home', href: '/en' }])

    expect(result['@context']).toBe('https://schema.org')
    expect(result['@type']).toBe('BreadcrumbList')
  })

  it('assigns correct 1-based position to each breadcrumb item', () => {
    const result = generateBreadcrumbJsonLd([
      { name: 'Home', href: '/en' },
      { name: 'Rings', href: '/en?categorySlug=rings' },
      { name: 'Ring', href: '/en/products/ring' },
    ])

    expect(result.itemListElement[0]!.position).toBe(1)
    expect(result.itemListElement[1]!.position).toBe(2)
    expect(result.itemListElement[2]!.position).toBe(3)
  })

  it('builds full URLs from relative hrefs', () => {
    const result = generateBreadcrumbJsonLd([{ name: 'Home', href: '/en' }])

    expect(result.itemListElement[0]!.item).toContain('/en')
  })
})

describe('generateOrganizationJsonLd', () => {
  it('sets correct @context and @type for Organization', () => {
    const result = generateOrganizationJsonLd()

    expect(result['@context']).toBe('https://schema.org')
    expect(result['@type']).toBe('Organization')
  })

  it('sets organization name to Senichka', () => {
    const result = generateOrganizationJsonLd()
    expect(result.name).toBe('Senichka — Handmade Beaded Jewelry')
  })

  it('includes url and logo fields', () => {
    const result = generateOrganizationJsonLd()
    expect(result.url).toBeDefined()
    expect(result.logo).toBeDefined()
    expect(result.logo).toContain('/icon-512.png')
  })

  it('includes sameAs array', () => {
    const result = generateOrganizationJsonLd()
    expect(Array.isArray(result.sameAs)).toBe(true)
  })
})

// FAQPage schema feeds Google rich-result expansions in SERP
describe('generateFaqJsonLd', () => {
  const sampleItems = [
    { question: 'How long does shipping take?', answer: '2–5 business days.' },
    { question: 'What is the returns policy?', answer: '14 days for in-stock pieces.' },
  ]

  it('sets correct @context and @type for FAQPage', () => {
    const result = generateFaqJsonLd(sampleItems)
    expect(result['@context']).toBe('https://schema.org')
    expect(result['@type']).toBe('FAQPage')
  })

  it('maps each input item to a Question with an accepted Answer', () => {
    const result = generateFaqJsonLd(sampleItems)
    expect(result.mainEntity).toHaveLength(2)
    expect(result.mainEntity[0]).toEqual({
      '@type': 'Question',
      name: 'How long does shipping take?',
      acceptedAnswer: { '@type': 'Answer', text: '2–5 business days.' },
    })
  })

  it('preserves the order of questions (Google renders them top-to-bottom)', () => {
    const result = generateFaqJsonLd(sampleItems)
    expect(result.mainEntity.map((entry) => entry.name)).toEqual([
      'How long does shipping take?',
      'What is the returns policy?',
    ])
  })

  it('returns an empty mainEntity array when given no items', () => {
    const result = generateFaqJsonLd([])
    expect(result.mainEntity).toEqual([])
  })
})
