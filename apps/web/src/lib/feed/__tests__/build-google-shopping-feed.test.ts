import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Product } from '@jewelry/shared'
import { fetchAllProducts } from '@/lib/api/products'
import { logger } from '@/lib/logger'
import { buildGoogleShoppingFeedXml } from '../build-google-shopping-feed'

vi.mock('@/lib/api/products', () => ({ fetchAllProducts: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn() } }))

function buildProduct(overrides: Partial<Product>): Product {
  return {
    id: 'product-1',
    slug: 'silver-ring',
    title: 'Silver Ring',
    description: 'Handmade ring',
    price: '49.99',
    stock: 3,
    stockType: 'IN_STOCK',
    status: 'ACTIVE',
    images: ['https://cdn.example.com/ring-1.jpg'],
    sku: null,
    material: null,
    weightGrams: null,
    category: { name: 'Rings', slug: 'rings' },
    ...overrides,
  } as Product
}

beforeEach(() => {
  vi.mocked(logger.warn).mockClear()
})

afterEach(() => {
  vi.mocked(fetchAllProducts).mockReset()
})

describe('buildGoogleShoppingFeedXml without photos (#847)', () => {
  it('leaves an active product without a photo out of the feed', async () => {
    vi.mocked(fetchAllProducts).mockResolvedValue([
      buildProduct({ id: 'with-photo', slug: 'with-photo' }),
      buildProduct({ id: 'no-photo', slug: 'no-photo', images: [] }),
    ])

    const feedXml = await buildGoogleShoppingFeedXml('en')

    expect(feedXml).toContain('<g:id>with-photo</g:id>')
    expect(feedXml).not.toContain('<g:id>no-photo</g:id>')
  })

  it('never emits an empty image_link', async () => {
    vi.mocked(fetchAllProducts).mockResolvedValue([
      buildProduct({ id: 'blank-url', slug: 'blank-url', images: ['  '] }),
      buildProduct({ id: 'no-photo', slug: 'no-photo', images: [] }),
    ])

    const feedXml = await buildGoogleShoppingFeedXml('en')

    expect(feedXml).not.toContain('<g:image_link></g:image_link>')
    expect(feedXml).not.toContain('<item>')
  })

  it('never references the site placeholder', async () => {
    vi.mocked(fetchAllProducts).mockResolvedValue([buildProduct({ images: [] })])

    const feedXml = await buildGoogleShoppingFeedXml('en')

    expect(feedXml).not.toMatch(/placeholder/i)
  })

  it('logs the skipped slugs so the owner can add photos', async () => {
    vi.mocked(fetchAllProducts).mockResolvedValue([
      buildProduct({ id: 'no-photo', slug: 'no-photo', images: [] }),
    ])

    await buildGoogleShoppingFeedXml('ru')

    expect(logger.warn).toHaveBeenCalledWith(
      'feed.google-shopping.products-skipped-without-photo',
      expect.objectContaining({ locale: 'ru', skippedCount: 1, skippedProductSlugs: ['no-photo'] }),
    )
  })

  it('does not warn when every active product has a photo', async () => {
    vi.mocked(fetchAllProducts).mockResolvedValue([buildProduct({})])

    await buildGoogleShoppingFeedXml('en')

    expect(logger.warn).not.toHaveBeenCalled()
  })
})
