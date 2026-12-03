import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test-utils/msw/server'
import type * as NextNavigation from 'next/navigation'
import CategoryPage, { generateMetadata } from '../page'
import messagesEn from '../../../../../../messages/en.json'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

const API_BASE = 'http://localhost:4000'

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

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: async (namespaceOrOptions: string | { namespace: string; locale?: string }) => {
    const namespace =
      typeof namespaceOrOptions === 'string' ? namespaceOrOptions : namespaceOrOptions.namespace
    const ns = (messagesEn as unknown as Record<string, Record<string, string>>)[namespace] ?? {}
    return (key: string, params?: Record<string, string | number>) => {
      let template = ns[key] ?? key
      if (params) {
        for (const [paramKey, paramValue] of Object.entries(params)) {
          template = template.replace(`{${paramKey}}`, String(paramValue))
        }
      }
      return template
    }
  },
}))

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))

vi.mock('@/lib/csp-nonce', () => ({
  readCspNonce: async () => '',
}))

// ProductGrid is an async Server Component — React Testing Library can't
// render those directly (same constraint the PDP page test works around).
vi.mock('@/components/features/catalog/product-grid', () => ({
  ProductGrid: ({ products }: { products: Array<{ id: string }> }) => (
    <div data-testid="product-grid">{products.length} products</div>
  ),
}))

const mockCategory = { id: 'cat-1', slug: 'rings', name: 'Rings', description: 'Handmade rings.' }

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/app/categories')
  await $allureSubSuite('page + not-found')
  await $allureSeverity('critical')
})

describe('CategoryPage (#454)', () => {
  it('throws notFound when the slug does not match any category', async () => {
    server.use(http.get(`${API_BASE}/api/categories`, () => HttpResponse.json([])))

    await expect(
      CategoryPage({
        params: Promise.resolve({ locale: 'en', slug: 'missing-category' }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toBe(NEXT_NOT_FOUND)
  })

  it('renders the category heading + description + products when the slug resolves', async () => {
    server.use(
      http.get(`${API_BASE}/api/categories`, () => HttpResponse.json([mockCategory])),
      http.get(`${API_BASE}/api/products`, () =>
        HttpResponse.json({
          data: [{ id: 'p1', slug: 'silver-ring', title: 'Silver Ring', images: [] }],
          meta: { totalCount: 1, totalPages: 1, page: 1, limit: 20 },
        }),
      ),
    )

    const ui = await CategoryPage({
      params: Promise.resolve({ locale: 'en', slug: 'rings' }),
      searchParams: Promise.resolve({}),
    })
    render(ui)

    expect(screen.getByRole('heading', { level: 1, name: 'Rings' })).toBeInTheDocument()
    expect(screen.getByText('Handmade rings.')).toBeInTheDocument()
  })

  it('generateMetadata returns empty metadata when the category does not exist', async () => {
    server.use(http.get(`${API_BASE}/api/categories`, () => HttpResponse.json([])))

    const metadata = await generateMetadata({
      params: Promise.resolve({ locale: 'en', slug: 'missing-category' }),
      searchParams: Promise.resolve({}),
    })

    expect(metadata).toEqual({})
  })

  it('generateMetadata sets a category-specific title + canonical', async () => {
    server.use(http.get(`${API_BASE}/api/categories`, () => HttpResponse.json([mockCategory])))

    const metadata = await generateMetadata({
      params: Promise.resolve({ locale: 'en', slug: 'rings' }),
      searchParams: Promise.resolve({}),
    })

    expect(metadata.title).toContain('Rings')
    expect(metadata.alternates?.canonical).toBe('/en/categories/rings')
  })
})
