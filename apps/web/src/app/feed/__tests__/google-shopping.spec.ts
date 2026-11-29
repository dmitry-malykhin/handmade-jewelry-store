import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

const mockFetchAllProducts = vi.fn()
const mockLoggerError = vi.fn()

vi.mock('@/lib/api/products', () => ({
  fetchAllProducts: (...args: unknown[]) => mockFetchAllProducts(...args),
}))

vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: (...args: unknown[]) => mockLoggerError(...args),
  },
}))

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/app/feed')
  await $allureSubSuite('google-shopping')
  await $allureSeverity('normal')
})

describe('Google Shopping Feed', () => {
  beforeEach(() => {
    vi.resetModules()
    mockFetchAllProducts.mockReset()
    mockLoggerError.mockReset()
  })

  it('returns XML with correct content type', async () => {
    mockFetchAllProducts.mockResolvedValue([])

    const { GET } = await import('../google-shopping/route')
    const response = await GET()

    expect(response.headers.get('Content-Type')).toBe('application/xml; charset=utf-8')
  })

  it('returns valid RSS 2.0 with Google namespace', async () => {
    mockFetchAllProducts.mockResolvedValue([])

    const { GET } = await import('../google-shopping/route')
    const response = await GET()
    const xml = await response.text()

    expect(xml).toContain('<?xml version="1.0"')
    expect(xml).toContain('xmlns:g="http://base.google.com/ns/1.0"')
    expect(xml).toContain('<channel>')
  })

  it('includes product entries with required Google Shopping fields', async () => {
    mockFetchAllProducts.mockResolvedValue([
      {
        id: 'prod-1',
        title: 'Beaded Bracelet',
        description: 'Handmade bracelet with Czech beads',
        price: '45.00',
        stock: 5,
        images: ['https://cdn.example.com/bracelet.jpg'],
        slug: 'beaded-bracelet',
        sku: 'SKU-001',
        material: 'Czech Glass Beads',
        weightGrams: 25,
        status: 'ACTIVE',
        stockType: 'IN_STOCK',
        category: { name: 'Bracelets', slug: 'bracelets' },
      },
    ])

    const { GET } = await import('../google-shopping/route')
    const response = await GET()
    const xml = await response.text()

    expect(xml).toContain('<g:id>prod-1</g:id>')
    expect(xml).toContain('<g:title>Beaded Bracelet</g:title>')
    expect(xml).toContain('<g:price>45.00 USD</g:price>')
    expect(xml).toContain('<g:availability>in_stock</g:availability>')
    expect(xml).toContain('<g:brand>Senichka</g:brand>')
    expect(xml).toContain('<g:mpn>SKU-001</g:mpn>')
    expect(xml).toContain('<g:material>Czech Glass Beads</g:material>')
    expect(xml).toContain('<g:shipping_weight>25 g</g:shipping_weight>')
    expect(xml).toContain('/en/products/beaded-bracelet')
  })

  it('filters out non-ACTIVE products', async () => {
    mockFetchAllProducts.mockResolvedValue([
      {
        id: 'draft-1',
        title: 'Draft Product',
        description: 'Not ready',
        price: '10.00',
        stock: 0,
        images: [],
        slug: 'draft',
        sku: null,
        material: null,
        weightGrams: null,
        status: 'DRAFT',
        stockType: 'IN_STOCK',
        category: { name: 'Other', slug: 'other' },
      },
    ])

    const { GET } = await import('../google-shopping/route')
    const response = await GET()
    const xml = await response.text()

    expect(xml).not.toContain('Draft Product')
  })

  it('maps MADE_TO_ORDER to preorder availability', async () => {
    mockFetchAllProducts.mockResolvedValue([
      {
        id: 'mto-1',
        title: 'Custom Necklace',
        description: 'Made to order',
        price: '80.00',
        stock: 0,
        images: ['https://cdn.example.com/necklace.jpg'],
        slug: 'custom-necklace',
        sku: null,
        material: null,
        weightGrams: null,
        status: 'ACTIVE',
        stockType: 'MADE_TO_ORDER',
        category: { name: 'Necklaces', slug: 'necklaces' },
      },
    ])

    const { GET } = await import('../google-shopping/route')
    const response = await GET()
    const xml = await response.text()

    expect(xml).toContain('<g:availability>preorder</g:availability>')
  })

  // ── Merchant Center acceptance fields (#456) ──────────────────────────────

  it('emits identifier_exists=no + age_group=adult + per-slug google_product_category', async () => {
    mockFetchAllProducts.mockResolvedValue([
      {
        id: 'ring-1',
        title: 'Moonstone Ring',
        description: 'Handmade ring',
        price: '79.00',
        stock: 1,
        images: ['https://cdn.example.com/ring-1.jpg'],
        slug: 'moonstone-ring',
        sku: null,
        material: null,
        weightGrams: null,
        status: 'ACTIVE',
        stockType: 'IN_STOCK',
        category: { name: 'Rings', slug: 'rings' },
      },
    ])

    const { GET } = await import('../google-shopping/route')
    const xml = await (await GET()).text()

    expect(xml).toContain('<g:identifier_exists>no</g:identifier_exists>')
    expect(xml).toContain('<g:age_group>adult</g:age_group>')
    expect(xml).toContain('<g:google_product_category>194</g:google_product_category>')
  })

  it('falls back to Apparel & Accessories > Jewelry (188) for unmapped categories', async () => {
    mockFetchAllProducts.mockResolvedValue([
      {
        id: 'set-1',
        title: 'Jewelry Set',
        description: 'Matching set',
        price: '120.00',
        stock: 1,
        images: ['https://cdn.example.com/set.jpg'],
        slug: 'jewelry-set',
        sku: null,
        material: null,
        weightGrams: null,
        status: 'ACTIVE',
        stockType: 'IN_STOCK',
        category: { name: 'Sets', slug: 'sets' },
      },
    ])

    const xml = await (await (await import('../google-shopping/route')).GET()).text()
    expect(xml).toContain('<g:google_product_category>188</g:google_product_category>')
  })

  it('emits <g:shipping> with US country + $5.99 standard service', async () => {
    mockFetchAllProducts.mockResolvedValue([
      {
        id: 'bracelet-1',
        title: 'Bracelet',
        description: 'd',
        price: '45.00',
        stock: 5,
        images: ['https://cdn.example.com/b.jpg'],
        slug: 'bracelet',
        sku: null,
        material: null,
        weightGrams: null,
        status: 'ACTIVE',
        stockType: 'IN_STOCK',
        category: { name: 'Bracelets', slug: 'bracelets' },
      },
    ])

    const xml = await (await (await import('../google-shopping/route')).GET()).text()
    expect(xml).toMatch(
      /<g:shipping>[\s\S]*<g:country>US<\/g:country>[\s\S]*<g:price>5\.99 USD<\/g:price>[\s\S]*<\/g:shipping>/,
    )
  })

  it('emits a 14-day RETURN_IN_X_DAYS_NO_FEE policy', async () => {
    mockFetchAllProducts.mockResolvedValue([
      {
        id: 'bracelet-2',
        title: 'B',
        description: 'd',
        price: '10.00',
        stock: 1,
        images: ['https://cdn.example.com/b.jpg'],
        slug: 'b2',
        sku: null,
        material: null,
        weightGrams: null,
        status: 'ACTIVE',
        stockType: 'IN_STOCK',
        category: { name: 'Bracelets', slug: 'bracelets' },
      },
    ])

    const xml = await (await (await import('../google-shopping/route')).GET()).text()
    expect(xml).toMatch(
      /<g:return_policy>[\s\S]*<g:policy>RETURN_IN_X_DAYS_NO_FEE<\/g:policy>[\s\S]*<g:return_days>14<\/g:return_days>[\s\S]*<\/g:return_policy>/,
    )
  })

  it('emits up to 10 additional_image_link entries from images[1..10] and skips the hero', async () => {
    const images = Array.from(
      { length: 13 },
      (_, idx) => `https://cdn.example.com/image-${idx}.jpg`,
    )
    mockFetchAllProducts.mockResolvedValue([
      {
        id: 'gallery-1',
        title: 'Gallery',
        description: 'd',
        price: '10.00',
        stock: 1,
        images,
        slug: 'gallery',
        sku: null,
        material: null,
        weightGrams: null,
        status: 'ACTIVE',
        stockType: 'IN_STOCK',
        category: { name: 'Rings', slug: 'rings' },
      },
    ])

    const xml = await (await (await import('../google-shopping/route')).GET()).text()
    const additionalMatches = xml.match(/<g:additional_image_link>/g) ?? []
    expect(additionalMatches).toHaveLength(10)
    // The hero (image-0) must not also appear as additional.
    expect(xml).not.toContain(
      '<g:additional_image_link>https://cdn.example.com/image-0.jpg</g:additional_image_link>',
    )
    expect(xml).toContain(
      '<g:additional_image_link>https://cdn.example.com/image-10.jpg</g:additional_image_link>',
    )
    expect(xml).not.toContain(
      '<g:additional_image_link>https://cdn.example.com/image-11.jpg</g:additional_image_link>',
    )
  })

  it('returns empty feed and logs error when API is unavailable (regression: #288)', async () => {
    const apiFailure = new Error('API 400: limit must not be greater than 100')
    mockFetchAllProducts.mockRejectedValue(apiFailure)

    const { GET } = await import('../google-shopping/route')
    const response = await GET()
    const xml = await response.text()

    expect(xml).toContain('<channel>')
    expect(xml).not.toContain('<item>')

    // Failure must NOT be silent — Merchant Center would otherwise freeze with stale data
    expect(mockLoggerError).toHaveBeenCalledWith(
      'feed.google-shopping.products-fetch.failed',
      expect.objectContaining({ message: expect.stringContaining('API 400') }),
    )
  })
})
