import { describe, it, expect, vi, beforeEach } from 'vitest'
import userEvent from '@testing-library/user-event'
import { render, screen } from '@/test-utils'
import type { Product } from '@jewelry/shared'
import { ProductInfoAccordions } from '../product-info-accordions'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => (key: string, params?: Record<string, unknown>) => {
    const dictionary: Record<string, string> = {
      accordionShippingReturnsTitle: 'Shipping & returns',
      accordionShippingBody: 'Standard US delivery in 5–7 business days.',
      accordionReturnsBody: 'Free returns within 14 days of delivery.',
      accordionShippingLink: 'Full shipping details',
      accordionReturnsLink: 'Full return policy',
      accordionCareTitle: 'Care instructions',
      accordionCareIntro: 'Handmade pieces last generations with a little care.',
      accordionCareTip1: 'Put jewelry on last.',
      accordionCareTip2: 'Wipe with a soft cloth.',
      accordionCareTip3: 'Store in the pouch provided.',
      accordionStoryTitle: 'The story',
      accordionStoryIntro: `Every piece is handmade in our ${params?.studio ?? ''} studio in ${params?.city ?? ''}.`,
      accordionStoryMaterial: `This piece is made with ${params?.material ?? ''}.`,
    }
    return dictionary[key] ?? key
  }),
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
    price: '25.00',
    description: 'A handmade ring.',
    images: [],
    stock: 1,
    stockType: 'IN_STOCK',
    productionDays: 5,
    status: 'ACTIVE',
    material: 'Sterling Silver 925',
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
  await $allureSuite('web/products/product-info-accordions')
  await $allureSubSuite('accordions')
  await $allureSeverity('normal')
})

describe('ProductInfoAccordions', () => {
  it('renders all three accordion triggers collapsed', async () => {
    const result = await ProductInfoAccordions({ product: buildProduct() })
    render(result)

    expect(screen.getByRole('button', { name: /shipping & returns/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /care instructions/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /the story/i })).toBeInTheDocument()
  })

  it('expands shipping & returns content with links to the full policy pages', async () => {
    const user = userEvent.setup()
    const result = await ProductInfoAccordions({ product: buildProduct() })
    render(result)

    await user.click(screen.getByRole('button', { name: /shipping & returns/i }))

    expect(screen.getByText(/standard us delivery/i)).toBeInTheDocument()
    expect(screen.getByText(/free returns within 14 days/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /full shipping details/i })).toHaveAttribute(
      'href',
      '/shipping',
    )
    expect(screen.getByRole('link', { name: /full return policy/i })).toHaveAttribute(
      'href',
      '/refund-policy',
    )
  })

  it('shows the product material in "the story" when present', async () => {
    const user = userEvent.setup()
    const result = await ProductInfoAccordions({
      product: buildProduct({ material: '14k Gold Vermeil' }),
    })
    render(result)

    await user.click(screen.getByRole('button', { name: /the story/i }))

    expect(screen.getByText(/this piece is made with 14k gold vermeil/i)).toBeInTheDocument()
  })

  it('omits the material line when the product has no material set', async () => {
    const user = userEvent.setup()
    const result = await ProductInfoAccordions({ product: buildProduct({ material: null }) })
    render(result)

    await user.click(screen.getByRole('button', { name: /the story/i }))

    expect(screen.queryByText(/this piece is made with/i)).not.toBeInTheDocument()
  })
})
