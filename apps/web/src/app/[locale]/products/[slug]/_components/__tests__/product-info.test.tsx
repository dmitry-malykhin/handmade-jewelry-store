import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@/test-utils'
import type { Product } from '@jewelry/shared'
import { ProductInfo } from '../product-info'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => (key: string, params?: Record<string, unknown>) => {
    const dictionary: Record<string, string> = {
      inStockMainLine: 'In stock — ready to ship today',
      inStockHelperLine: 'Standard delivery: 5–7 business days',
      madeOnDemandMainLine: `Made to order — crafted in ${params?.days ?? ''} business days`,
      madeOnDemandHelperLine: 'Then ships in 5–7 business days standard',
      oneOfAKindReorderableMain: `Originally one of a kind — re-crafted in ${params?.days ?? ''} business days`,
      oneOfAKindReorderableHelper: 'Then ships in 5–7 business days standard',
      oneOfAKindLastOneMain: "The only one — once it's gone, it's gone",
      oneOfAKindLastOneHelper: 'No two pieces are alike',
      lastOneInStock: 'Last one in stock',
      deliveryByDate: `arrives by ${params?.date ?? ''}`,
      trustReturns: '30-day returns',
      trustSecure: 'Secure checkout',
      trustHandcrafted: `Handcrafted in ${params?.city ?? ''}`,
      descriptionLabel: 'Product description',
      descriptionTitle: 'Description',
      makerLine: `Made by ${params?.studio ?? ''}`,
      madeToOrder: 'Made to order',
      oneOfAKind: 'One of a kind',
    }
    return dictionary[key] ?? key
  }),
}))

vi.mock('@/components/features/cart/add-to-cart-button', () => ({
  AddToCartButton: () => <button type="button">Add to cart</button>,
}))

vi.mock('../product-dimensions', () => ({
  ProductDimensions: () => null,
}))

vi.mock('@/components/features/reviews/shop-rating-badge', () => ({
  ShopRatingBadge: () => null,
}))

vi.mock('../product-info-accordions', () => ({
  ProductInfoAccordions: () => null,
}))

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))

const buildProduct = (overrides: Partial<Product> = {}): Product =>
  ({
    id: 'prod-1',
    slug: 'moonstone-ring',
    title: 'Moonstone Ring',
    price: '25.00', // under Afterpay's $35 floor — keeps the BNPL line out of the way
    description: 'A handmade ring.',
    images: [],
    stock: 1,
    stockType: 'IN_STOCK',
    productionDays: 5,
    status: 'ACTIVE',
    material: null,
    avgRating: 0,
    reviewCount: 0,
    categoryId: 'cat-1',
    category: { id: 'cat-1', name: 'Rings', slug: 'rings' },
    createdAt: '',
    updatedAt: '',
    ...overrides,
  }) as unknown as Product

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/products/product-info')
  await $allureSubSuite('scarcity-copy')
  await $allureSeverity('normal')
})

// ── #471: honest scarcity copy when stock === 1 ─────────────────────────────

describe('ProductInfo — scarcity copy', () => {
  it('shows the one-of-a-kind "last one" framing when ONE_OF_A_KIND has stock=1', async () => {
    const product = buildProduct({ stockType: 'ONE_OF_A_KIND', stock: 1 })

    const result = await ProductInfo({ product })
    render(result)

    expect(screen.getByText("The only one — once it's gone, it's gone")).toBeInTheDocument()
    expect(screen.getByText(/No two pieces are alike/)).toBeInTheDocument()
    expect(screen.queryByText(/Last one in stock/)).not.toBeInTheDocument()
  })

  it('appends "Last one in stock" to the main line for a non-unique item with stock=1', async () => {
    const product = buildProduct({ stockType: 'IN_STOCK', stock: 1 })

    const result = await ProductInfo({ product })
    render(result)

    expect(screen.getByText(/In stock — ready to ship today/)).toBeInTheDocument()
    expect(screen.getByText(/Last one in stock/)).toBeInTheDocument()
  })

  it('does not show scarcity copy for a made-to-order item (stock=0)', async () => {
    const product = buildProduct({ stockType: 'MADE_TO_ORDER', stock: 0, productionDays: 5 })

    const result = await ProductInfo({ product })
    render(result)

    expect(screen.queryByText(/Last one in stock/)).not.toBeInTheDocument()
    expect(screen.queryByText("The only one — once it's gone, it's gone")).not.toBeInTheDocument()
    expect(screen.getByText(/Made to order — crafted in 5 business days/)).toBeInTheDocument()
  })

  it('does not show scarcity copy for a sold one-of-a-kind piece (reorderable, stock=0)', async () => {
    const product = buildProduct({ stockType: 'ONE_OF_A_KIND', stock: 0, productionDays: 7 })

    const result = await ProductInfo({ product })
    render(result)

    expect(screen.queryByText(/Last one in stock/)).not.toBeInTheDocument()
    expect(screen.queryByText("The only one — once it's gone, it's gone")).not.toBeInTheDocument()
    expect(screen.getByText(/Originally one of a kind/)).toBeInTheDocument()
  })
})

describe('ProductInfo — premium PDP typography', () => {
  it('renders the product title as a responsive premium h1', async () => {
    const product = buildProduct()

    const result = await ProductInfo({ product })
    render(result)

    const productTitleHeading = screen.getByRole('heading', {
      level: 1,
      name: 'Moonstone Ring',
    })

    expect(productTitleHeading).toHaveClass(
      'font-display',
      'text-3xl',
      'font-normal',
      'leading-tight',
      'tracking-tight',
      'lg:text-4xl',
      'xl:text-5xl',
    )
  })

  it('constrains the description paragraph to a readable prose width', async () => {
    const product = buildProduct()

    const result = await ProductInfo({ product })
    render(result)

    expect(screen.getByText('A handmade ring.')).toHaveClass('max-w-prose')
  })
})
