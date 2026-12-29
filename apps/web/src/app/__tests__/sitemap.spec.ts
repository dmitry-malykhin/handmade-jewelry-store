import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as productsApi from '@/lib/api/products'
import { logger } from '@/lib/logger'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

vi.mock('@/lib/api/products', () => ({
  fetchAllProducts: vi.fn(),
  fetchCategories: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}))

const mockFetchAllProducts = vi.mocked(productsApi.fetchAllProducts)
const mockFetchCategories = vi.mocked(productsApi.fetchCategories)
const mockLoggerError = vi.mocked(logger.error)

const mockProduct = {
  slug: 'silver-moonstone-ring',
  updatedAt: '2026-04-01T00:00:00.000Z',
  images: ['https://cdn.example.com/ring-1.jpg', 'https://cdn.example.com/ring-2.jpg'],
}

const mockCategory = { slug: 'rings' }

beforeEach(() => {
  vi.clearAllMocks()
})

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/app/__tests__')
  await $allureSubSuite('sitemap')
  await $allureSeverity('normal')
})

describe('sitemap', () => {
  it('returns static entries for all locales when API returns empty data', async () => {
    mockFetchAllProducts.mockResolvedValue([])
    mockFetchCategories.mockResolvedValue([])

    const { default: sitemap } = await import('../sitemap')
    const result = await sitemap()

    // 3 locales × 10 static pages (home + ring-size-guide + faq + shipping + care + about + contact + privacy + terms + impressum)
    expect(result.length).toBe(33)
  })

  it('includes the locale root (home = catalog) for each locale', async () => {
    mockFetchAllProducts.mockResolvedValue([])
    mockFetchCategories.mockResolvedValue([])

    const { default: sitemap } = await import('../sitemap')
    const result = await sitemap()

    const urls = result.map((entry) => entry.url)
    expect(urls.some((url) => url.endsWith('/en'))).toBe(true)
    expect(urls.some((url) => url.endsWith('/ru'))).toBe(true)
    expect(urls.some((url) => url.endsWith('/es'))).toBe(true)
    expect(urls.some((url) => url.includes('/shop'))).toBe(false)
  })

  it('adds product pages for each locale when products are returned', async () => {
    mockFetchAllProducts.mockResolvedValue([
      mockProduct as Awaited<ReturnType<typeof productsApi.fetchAllProducts>>[number],
    ])
    mockFetchCategories.mockResolvedValue([])

    const { default: sitemap } = await import('../sitemap')
    const result = await sitemap()

    const productUrls = result.filter((entry) => entry.url.includes('silver-moonstone-ring'))
    // One entry per locale
    expect(productUrls).toHaveLength(3)
    // URL uses /products/, not /shop/
    expect(productUrls.every((entry) => entry.url.includes('/products/'))).toBe(true)
  })

  it('sets lastModified from product updatedAt', async () => {
    mockFetchAllProducts.mockResolvedValue([mockProduct] as Awaited<
      ReturnType<typeof productsApi.fetchAllProducts>
    >)
    mockFetchCategories.mockResolvedValue([])

    const { default: sitemap } = await import('../sitemap')
    const result = await sitemap()

    const productEntry = result.find((entry) => entry.url.includes('silver-moonstone-ring'))
    expect(productEntry?.lastModified).toBeInstanceOf(Date)
  })

  it('returns only static pages and logs error when API throws (regression: #288)', async () => {
    const apiFailure = new Error('API 400: limit must not be greater than 100')
    mockFetchAllProducts.mockRejectedValue(apiFailure)
    mockFetchCategories.mockRejectedValue(apiFailure)

    const { default: sitemap } = await import('../sitemap')
    const result = await sitemap()

    expect(result.length).toBe(33)
    expect(result.every((entry) => !entry.url.includes('silver-moonstone-ring'))).toBe(true)

    // Failure must NOT be silent — logger.error tells ops something is wrong
    expect(mockLoggerError).toHaveBeenCalledWith(
      'sitemap.products-fetch.failed',
      expect.objectContaining({ message: expect.stringContaining('API 400') }),
    )
  })

  it('includes ring size guide entry for each locale', async () => {
    mockFetchAllProducts.mockResolvedValue([])
    mockFetchCategories.mockResolvedValue([])

    const { default: sitemap } = await import('../sitemap')
    const result = await sitemap()

    const guideUrls = result.filter((entry) => entry.url.includes('/ring-size-guide'))
    expect(guideUrls).toHaveLength(3)
  })

  it.each([
    '/faq',
    '/shipping',
    '/refund-policy',
    '/care',
    '/about',
    '/contact',
    '/privacy',
    '/terms',
  ])('includes %s entry for each locale', async (trustPath) => {
    mockFetchAllProducts.mockResolvedValue([])
    mockFetchCategories.mockResolvedValue([])

    const { default: sitemap } = await import('../sitemap')
    const result = await sitemap()

    const matched = result.filter((entry) => entry.url.endsWith(trustPath))
    expect(matched).toHaveLength(3)
  })

  // #454: category URLs moved to a real indexable route — the old
  // `/?categorySlug=` parameter URL self-canonicalized to the catalog root.
  it('adds a dedicated /categories/:slug page for each locale', async () => {
    mockFetchAllProducts.mockResolvedValue([])
    mockFetchCategories.mockResolvedValue([mockCategory] as Awaited<
      ReturnType<typeof productsApi.fetchCategories>
    >)

    const { default: sitemap } = await import('../sitemap')
    const result = await sitemap()

    const categoryUrls = result.filter((entry) => entry.url.includes('/categories/rings'))
    expect(categoryUrls).toHaveLength(3)
    expect(categoryUrls.every((entry) => /\/(en|ru|es)\/categories\/rings$/.test(entry.url))).toBe(
      true,
    )
  })

  // ── #463: hreflang return-tags on every sitemap entry ────────────────────

  it('sets alternates.languages with all 3 locales + x-default on the home entry', async () => {
    mockFetchAllProducts.mockResolvedValue([])
    mockFetchCategories.mockResolvedValue([])

    const { default: sitemap } = await import('../sitemap')
    const result = await sitemap()

    const homeEntry = result.find((entry) => entry.url.endsWith('/en'))
    expect(homeEntry?.alternates?.languages).toEqual({
      en: expect.stringMatching(/\/en$/),
      ru: expect.stringMatching(/\/ru$/),
      es: expect.stringMatching(/\/es$/),
      'x-default': expect.stringMatching(/\/en$/),
    })
  })

  it('gives every locale variant of a trust page the same alternates map (the return-tag)', async () => {
    mockFetchAllProducts.mockResolvedValue([])
    mockFetchCategories.mockResolvedValue([])

    const { default: sitemap } = await import('../sitemap')
    const result = await sitemap()

    const faqEntries = result.filter((entry) => entry.url.endsWith('/faq'))
    expect(faqEntries).toHaveLength(3)
    const [enFaq, ruFaq, esFaq] = faqEntries
    expect(enFaq?.alternates?.languages).toEqual(ruFaq?.alternates?.languages)
    expect(ruFaq?.alternates?.languages).toEqual(esFaq?.alternates?.languages)
    expect(enFaq?.alternates?.languages?.ru).toMatch(/\/ru\/faq$/)
  })

  it('sets alternates.languages on product entries, keyed by product slug', async () => {
    mockFetchAllProducts.mockResolvedValue([mockProduct] as Awaited<
      ReturnType<typeof productsApi.fetchAllProducts>
    >)
    mockFetchCategories.mockResolvedValue([])

    const { default: sitemap } = await import('../sitemap')
    const result = await sitemap()

    const productEntries = result.filter((entry) => entry.url.includes('silver-moonstone-ring'))
    expect(productEntries).toHaveLength(3)
    for (const entry of productEntries) {
      expect(entry.alternates?.languages).toEqual({
        en: expect.stringMatching(/\/en\/products\/silver-moonstone-ring$/),
        ru: expect.stringMatching(/\/ru\/products\/silver-moonstone-ring$/),
        es: expect.stringMatching(/\/es\/products\/silver-moonstone-ring$/),
        'x-default': expect.stringMatching(/\/en\/products\/silver-moonstone-ring$/),
      })
    }
  })

  it('sets alternates.languages on category entries, keyed by category slug', async () => {
    mockFetchAllProducts.mockResolvedValue([])
    mockFetchCategories.mockResolvedValue([mockCategory] as Awaited<
      ReturnType<typeof productsApi.fetchCategories>
    >)

    const { default: sitemap } = await import('../sitemap')
    const result = await sitemap()

    const categoryEntries = result.filter((entry) => entry.url.includes('/categories/rings'))
    for (const entry of categoryEntries) {
      expect(entry.alternates?.languages?.en).toMatch(/\/en\/categories\/rings$/)
      expect(entry.alternates?.languages?.['x-default']).toMatch(/\/en\/categories\/rings$/)
    }
  })

  // ── #462: image sitemap entries for Google Images / Lens ─────────────────

  it('includes the product images on every locale variant of the product entry', async () => {
    mockFetchAllProducts.mockResolvedValue([mockProduct] as Awaited<
      ReturnType<typeof productsApi.fetchAllProducts>
    >)
    mockFetchCategories.mockResolvedValue([])

    const { default: sitemap } = await import('../sitemap')
    const result = await sitemap()

    const productEntries = result.filter((entry) => entry.url.includes('silver-moonstone-ring'))
    expect(productEntries).toHaveLength(3)
    for (const entry of productEntries) {
      expect(entry.images).toEqual(mockProduct.images)
    }
  })

  it('caps product images at 5 per entry', async () => {
    const manyImagesProduct = {
      ...mockProduct,
      images: Array.from({ length: 8 }, (_, index) => `https://cdn.example.com/ring-${index}.jpg`),
    }
    mockFetchAllProducts.mockResolvedValue([manyImagesProduct] as Awaited<
      ReturnType<typeof productsApi.fetchAllProducts>
    >)
    mockFetchCategories.mockResolvedValue([])

    const { default: sitemap } = await import('../sitemap')
    const result = await sitemap()

    const productEntry = result.find((entry) => entry.url.includes('silver-moonstone-ring'))
    expect(productEntry?.images).toHaveLength(5)
    expect(productEntry?.images).toEqual(manyImagesProduct.images.slice(0, 5))
  })

  it('omits the images field when a product has no images', async () => {
    const noImagesProduct = { ...mockProduct, images: [] as string[] }
    mockFetchAllProducts.mockResolvedValue([noImagesProduct] as Awaited<
      ReturnType<typeof productsApi.fetchAllProducts>
    >)
    mockFetchCategories.mockResolvedValue([])

    const { default: sitemap } = await import('../sitemap')
    const result = await sitemap()

    const productEntry = result.find((entry) => entry.url.includes('silver-moonstone-ring'))
    expect(productEntry?.images).toBeUndefined()
  })

  it('does not set images on static (non-product) entries', async () => {
    mockFetchAllProducts.mockResolvedValue([])
    mockFetchCategories.mockResolvedValue([])

    const { default: sitemap } = await import('../sitemap')
    const result = await sitemap()

    expect(result.every((entry) => entry.images === undefined)).toBe(true)
  })
})
