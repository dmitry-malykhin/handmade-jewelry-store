import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@/test-utils'
import type { Product } from '@jewelry/shared'
import { FeaturedProducts } from '../featured-products'

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => (key: string) => {
    if (key === 'featuredProductsHeading') return 'Customer favorites'
    return key
  }),
}))

vi.mock('@/components/features/catalog/product-card', () => ({
  ProductCard: ({ product }: { product: Product }) => (
    <div data-testid="product-card">{product.title}</div>
  ),
}))

const buildProduct = (title: string): Product => ({ id: title, title }) as unknown as Product

describe('FeaturedProducts (#466)', () => {
  it('renders nothing when there are no products', async () => {
    const result = await FeaturedProducts({ products: [] })
    expect(result).toBeNull()
  })

  it('renders the heading + one card per product', async () => {
    const result = await FeaturedProducts({
      products: [buildProduct('Moonstone Ring'), buildProduct('Pearl Necklace')],
    })
    render(result as React.ReactElement)

    expect(
      screen.getByRole('heading', { level: 2, name: /customer favorites/i }),
    ).toBeInTheDocument()
    expect(screen.getAllByTestId('product-card')).toHaveLength(2)
  })
})
