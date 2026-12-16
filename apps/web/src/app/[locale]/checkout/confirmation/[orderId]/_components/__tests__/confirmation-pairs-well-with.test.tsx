import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@/test-utils'
import type { Product } from '@jewelry/shared'
import { ConfirmationPairsWellWith } from '../confirmation-pairs-well-with'
import * as productsApi from '@/lib/api/products'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

vi.mock('@/components/features/catalog/product-card', () => ({
  ProductCard: ({ product }: { product: Product }) => (
    <div data-testid="product-card" data-slug={product.slug}>
      {product.title}
    </div>
  ),
}))

const buildProduct = (slug: string, title: string): Product =>
  ({
    id: `id-${slug}`,
    slug,
    title,
    price: '49.99',
    images: [],
    stock: 1,
    stockType: 'IN_STOCK',
    status: 'ACTIVE',
    avgRating: 5,
    reviewCount: 10,
    category: { id: 'c1', name: 'Rings', slug: 'rings' },
  }) as unknown as Product

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/checkout/confirmation')
  await $allureSubSuite('pairs-well-with')
  await $allureSeverity('normal')
})

describe('ConfirmationPairsWellWith', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('renders the cross-sell rail excluding products already in the order', async () => {
    vi.spyOn(productsApi, 'fetchProducts').mockResolvedValue({
      data: [
        buildProduct('purchased-ring', 'Purchased Ring'),
        buildProduct('silver-studs', 'Silver Studs'),
        buildProduct('gold-hoops', 'Gold Hoops'),
      ],
      meta: { totalCount: 3, page: 1, limit: 5, totalPages: 1 },
    })

    render(<ConfirmationPairsWellWith excludeSlugs={['purchased-ring']} />)

    expect(await screen.findByText(/pairs beautifully with/i)).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getAllByTestId('product-card')).toHaveLength(2)
    })
    expect(screen.queryByText('Purchased Ring')).not.toBeInTheDocument()
    expect(screen.getByText('Silver Studs')).toBeInTheDocument()
    expect(screen.getByText('Gold Hoops')).toBeInTheDocument()
  })

  it('renders nothing when every fetched product was already purchased', async () => {
    vi.spyOn(productsApi, 'fetchProducts').mockResolvedValue({
      data: [buildProduct('purchased-ring', 'Purchased Ring')],
      meta: { totalCount: 1, page: 1, limit: 5, totalPages: 1 },
    })

    const { container } = render(<ConfirmationPairsWellWith excludeSlugs={['purchased-ring']} />)

    await waitFor(() => {
      expect(productsApi.fetchProducts).toHaveBeenCalled()
    })
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing while the API call fails', async () => {
    vi.spyOn(productsApi, 'fetchProducts').mockRejectedValue(new Error('network error'))

    const { container } = render(<ConfirmationPairsWellWith excludeSlugs={[]} />)

    await waitFor(() => {
      expect(productsApi.fetchProducts).toHaveBeenCalled()
    })
    expect(container).toBeEmptyDOMElement()
  })
})
