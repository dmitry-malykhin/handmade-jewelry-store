import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@/test-utils'
import { ShopReviewsBand } from '../shop-reviews-band'
import * as reviewsApi from '@/lib/api/reviews'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => (key: string, params?: Record<string, unknown>) => {
    const dictionary: Record<string, string> = {
      heading: 'Customer reviews',
      aggregateLine: `${params?.rating ?? ''} ★ average · from ${params?.count ?? ''} reviews`,
      reviewAttribution: `${params?.name ?? ''}`,
    }
    return dictionary[key] ?? key
  }),
}))

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/components/features/reviews')
  await $allureSubSuite('shop-reviews-band')
  await $allureSeverity('normal')
})

describe('ShopReviewsBand', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('renders nothing when there are no reviews yet', async () => {
    vi.spyOn(reviewsApi, 'fetchShopReviewStats').mockResolvedValue({
      avgRating: 0,
      totalReviewCount: 0,
      highlights: [],
    })

    const result = await ShopReviewsBand()
    expect(result).toBeNull()
  })

  it('renders nothing when the stats fetch fails', async () => {
    vi.spyOn(reviewsApi, 'fetchShopReviewStats').mockRejectedValue(new Error('network error'))

    const result = await ShopReviewsBand()
    expect(result).toBeNull()
  })

  it('shows the real aggregate line when there are reviews', async () => {
    vi.spyOn(reviewsApi, 'fetchShopReviewStats').mockResolvedValue({
      avgRating: 4.8,
      totalReviewCount: 12,
      highlights: [],
    })

    const result = await ShopReviewsBand()
    render(result as React.ReactElement)

    expect(screen.getByText(/4\.8 ★ average · from 12 reviews/)).toBeInTheDocument()
  })

  it('shows real review highlights linking to the reviewed product', async () => {
    vi.spyOn(reviewsApi, 'fetchShopReviewStats').mockResolvedValue({
      avgRating: 4.8,
      totalReviewCount: 1,
      highlights: [
        {
          id: 'rev-1',
          rating: 5,
          comment: 'Gorgeous ring, exactly as pictured!',
          displayName: 'Jane.',
          productTitle: 'Moonstone Ring',
          productSlug: 'moonstone-ring',
        },
      ],
    })

    const result = await ShopReviewsBand()
    render(result as React.ReactElement)

    expect(screen.getByText(/Gorgeous ring, exactly as pictured!/)).toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'Moonstone Ring' })
    expect(link).toHaveAttribute('href', '/products/moonstone-ring')
  })
})
