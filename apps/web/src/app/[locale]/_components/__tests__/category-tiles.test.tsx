import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@/test-utils'
import type { Category, Product } from '@jewelry/shared'
import { CategoryTiles } from '../category-tiles'

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => (key: string) => {
    if (key === 'shopByCategoryHeading') return 'Shop by category'
    return key
  }),
}))

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))

vi.mock('@/lib/api/products', () => ({
  fetchProducts: vi.fn(),
}))

import { fetchProducts } from '@/lib/api/products'

const mockFetchProducts = vi.mocked(fetchProducts)

const buildCategory = (slug: string, name: string): Category => ({ id: `id-${slug}`, slug, name })

const buildResponse = (imageUrl: string | null) => ({
  data: imageUrl
    ? ([{ images: [imageUrl] }] as unknown as Product[])
    : ([] as unknown as Product[]),
  meta: { totalCount: imageUrl ? 1 : 0, totalPages: 1, page: 1, limit: 1 },
})

beforeEach(() => {
  vi.clearAllMocks()
})

describe('CategoryTiles (#466)', () => {
  it('renders nothing when there are no categories', async () => {
    const result = await CategoryTiles({ categories: [] })
    expect(result).toBeNull()
    expect(mockFetchProducts).not.toHaveBeenCalled()
  })

  it('renders a tile per category using the first product image', async () => {
    mockFetchProducts
      .mockResolvedValueOnce(buildResponse('https://cdn.example.com/rings.jpg'))
      .mockResolvedValueOnce(buildResponse('https://cdn.example.com/necklaces.jpg'))

    const result = await CategoryTiles({
      categories: [buildCategory('rings', 'Rings'), buildCategory('necklaces', 'Necklaces')],
    })
    render(result as React.ReactElement)

    expect(screen.getByRole('heading', { level: 2, name: /shop by category/i })).toBeInTheDocument()
    expect(screen.getByText('Rings')).toBeInTheDocument()
    expect(screen.getByText('Necklaces')).toBeInTheDocument()
    expect(screen.getAllByRole('img')).toHaveLength(2)
  })

  it('skips a category whose fetch returns no image', async () => {
    mockFetchProducts
      .mockResolvedValueOnce(buildResponse('https://cdn.example.com/rings.jpg'))
      .mockResolvedValueOnce(buildResponse(null))

    const result = await CategoryTiles({
      categories: [buildCategory('rings', 'Rings'), buildCategory('empty-cat', 'Empty')],
    })
    render(result as React.ReactElement)

    expect(screen.getByText('Rings')).toBeInTheDocument()
    expect(screen.queryByText('Empty')).not.toBeInTheDocument()
  })

  it('renders nothing when every category lacks an image', async () => {
    mockFetchProducts.mockResolvedValue(buildResponse(null))

    const result = await CategoryTiles({ categories: [buildCategory('empty', 'Empty')] })
    expect(result).toBeNull()
  })

  it('caps at 4 category tiles even when more categories are passed', async () => {
    mockFetchProducts.mockResolvedValue(buildResponse('https://cdn.example.com/x.jpg'))

    await CategoryTiles({
      categories: Array.from({ length: 6 }, (_, idx) =>
        buildCategory(`cat-${idx}`, `Category ${idx}`),
      ),
    })

    expect(mockFetchProducts).toHaveBeenCalledTimes(4)
  })
})
