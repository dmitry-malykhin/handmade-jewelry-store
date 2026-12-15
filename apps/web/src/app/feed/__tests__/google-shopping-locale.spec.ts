import { describe, it, expect, vi, beforeEach } from 'vitest'
import type * as NextNavigation from 'next/navigation'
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

// notFound() in production throws NEXT_HTTP_ERROR_FALLBACK;404 — replace it
// with a labelled throw so the test can assert it fires.
const NEXT_NOT_FOUND = Symbol.for('test/NEXT_NOT_FOUND')
vi.mock('next/navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof NextNavigation>()
  return {
    ...actual,
    notFound: vi.fn(() => {
      throw NEXT_NOT_FOUND
    }),
  }
})

const mockProduct = {
  id: 'prod-1',
  title: 'Beaded Bracelet',
  description: 'Handmade bracelet with Czech beads',
  price: '45.00',
  stock: 5,
  images: ['https://cdn.example.com/bracelet.jpg'],
  slug: 'beaded-bracelet',
  sku: null,
  material: null,
  weightGrams: null,
  status: 'ACTIVE',
  stockType: 'IN_STOCK',
  category: { name: 'Bracelets', slug: 'bracelets' },
}

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/app/feed')
  await $allureSubSuite('google-shopping-locale')
  await $allureSeverity('normal')
})

describe('Google Shopping Feed — per-locale route (#457)', () => {
  beforeEach(() => {
    vi.resetModules()
    mockFetchAllProducts.mockReset()
    mockLoggerError.mockReset()
  })

  it('generateStaticParams returns all 3 supported locales', async () => {
    const { generateStaticParams } = await import('../google-shopping/[locale]/route')
    expect(generateStaticParams()).toEqual([{ locale: 'en' }, { locale: 'ru' }, { locale: 'es' }])
  })

  it('links product entries to the matching-locale product page', async () => {
    mockFetchAllProducts.mockResolvedValue([mockProduct])

    const { GET } = await import('../google-shopping/[locale]/route')
    const response = await GET(new Request('http://localhost/feed/google-shopping/ru'), {
      params: Promise.resolve({ locale: 'ru' }),
    })
    const xml = await response.text()

    expect(xml).toContain('/ru/products/beaded-bracelet')
    expect(xml).not.toContain('/en/products/beaded-bracelet')
  })

  it('points the channel <link> at the locale root', async () => {
    mockFetchAllProducts.mockResolvedValue([])

    const { GET } = await import('../google-shopping/[locale]/route')
    const response = await GET(new Request('http://localhost/feed/google-shopping/es'), {
      params: Promise.resolve({ locale: 'es' }),
    })
    const xml = await response.text()

    expect(xml).toMatch(/<link>https?:\/\/[^<]*\/es<\/link>/)
  })

  it('returns 404 for an unsupported locale', async () => {
    mockFetchAllProducts.mockResolvedValue([])

    const { GET } = await import('../google-shopping/[locale]/route')

    await expect(
      GET(new Request('http://localhost/feed/google-shopping/de'), {
        params: Promise.resolve({ locale: 'de' }),
      }),
    ).rejects.toBe(NEXT_NOT_FOUND)
  })

  it('returns correct content type and cache headers', async () => {
    mockFetchAllProducts.mockResolvedValue([])

    const { GET } = await import('../google-shopping/[locale]/route')
    const response = await GET(new Request('http://localhost/feed/google-shopping/en'), {
      params: Promise.resolve({ locale: 'en' }),
    })

    expect(response.headers.get('Content-Type')).toBe('application/xml; charset=utf-8')
    expect(response.headers.get('Cache-Control')).toContain('max-age=21600')
  })
})

describe('Google Shopping Feed — flat alias route stays on the default locale', () => {
  beforeEach(() => {
    vi.resetModules()
    mockFetchAllProducts.mockReset()
    mockLoggerError.mockReset()
  })

  it('still links to /en/products/<slug> for backward compatibility', async () => {
    mockFetchAllProducts.mockResolvedValue([mockProduct])

    const { GET } = await import('../google-shopping/route')
    const xml = await (await GET()).text()

    expect(xml).toContain('/en/products/beaded-bracelet')
  })
})
