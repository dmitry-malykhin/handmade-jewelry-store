import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@/test-utils'
import { ShopRatingBadge } from '../shop-rating-badge'
import * as reviewsApi from '@/lib/api/reviews'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => (key: string, params?: Record<string, unknown>) => {
    const dictionary: Record<string, string> = {
      badgeLine: `${params?.count ?? ''} reviews · ${params?.rating ?? ''} ★ average across the shop`,
    }
    return dictionary[key] ?? key
  }),
}))

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/components/features/reviews')
  await $allureSubSuite('shop-rating-badge')
  await $allureSeverity('normal')
})

describe('ShopRatingBadge', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('renders nothing when there are no reviews yet', async () => {
    vi.spyOn(reviewsApi, 'fetchShopReviewStats').mockResolvedValue({
      avgRating: 0,
      totalReviewCount: 0,
      highlights: [],
    })

    const result = await ShopRatingBadge()
    expect(result).toBeNull()
  })

  it('renders nothing when the stats fetch fails', async () => {
    vi.spyOn(reviewsApi, 'fetchShopReviewStats').mockRejectedValue(new Error('network error'))

    const result = await ShopRatingBadge()
    expect(result).toBeNull()
  })

  it('shows the shop-wide rating and count', async () => {
    vi.spyOn(reviewsApi, 'fetchShopReviewStats').mockResolvedValue({
      avgRating: 4.9,
      totalReviewCount: 2,
      highlights: [],
    })

    const result = await ShopRatingBadge()
    render(result as React.ReactElement)

    expect(screen.getByText(/2 reviews · 4\.9 ★ average across the shop/)).toBeInTheDocument()
  })
})
