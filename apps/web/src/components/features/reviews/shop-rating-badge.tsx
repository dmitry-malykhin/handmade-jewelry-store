import { getTranslations } from 'next-intl/server'
import { fetchShopReviewStats } from '@/lib/api/reviews'

// #473: "X reviews · avg Y across the shop" — distinct from the per-product
// rating already shown on the product page; this is the shop-wide aggregate,
// real social proof for a buyer who isn't sure about a brand new product yet.
export async function ShopRatingBadge() {
  const stats = await fetchShopReviewStats().catch(() => null)
  if (!stats || stats.totalReviewCount === 0) return null

  const t = await getTranslations('shopReviews')

  return (
    <p className="text-xs text-muted-foreground">
      {t('badgeLine', { rating: stats.avgRating.toFixed(1), count: stats.totalReviewCount })}
    </p>
  )
}
