import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import { fetchShopReviewStats } from '@/lib/api/reviews'

// #473: real shop-wide social proof for cold traffic with no name
// recognition. Deliberately NOT a fabricated testimonial carousel or "as
// seen in" press strip — this store has no press mentions yet, and inventing
// any would be dishonest. Only actual review data from the DB is shown, and
// the whole band hides itself until there is something real to show.
export async function ShopReviewsBand() {
  const stats = await fetchShopReviewStats().catch(() => null)
  if (!stats || stats.totalReviewCount === 0) return null

  const t = await getTranslations('shopReviews')

  return (
    <section
      aria-labelledby="shop-reviews-heading"
      className="container mx-auto px-4 py-10 text-center"
    >
      <h2 id="shop-reviews-heading" className="sr-only">
        {t('heading')}
      </h2>
      <p className="font-display text-lg text-foreground">
        {t('aggregateLine', {
          rating: stats.avgRating.toFixed(1),
          count: stats.totalReviewCount,
        })}
      </p>

      {stats.highlights.length > 0 && (
        <ul
          role="list"
          className="mx-auto mt-6 grid max-w-4xl gap-6 text-left sm:grid-cols-2 lg:grid-cols-3"
        >
          {stats.highlights.map((review) => (
            <li
              key={review.id}
              className="rounded-lg border border-border bg-card p-4 text-sm text-foreground"
            >
              <span aria-hidden="true" className="text-amber-500">
                {'★'.repeat(review.rating)}
                {'☆'.repeat(5 - review.rating)}
              </span>
              <p className="mt-2 leading-relaxed">“{review.comment}”</p>
              <p className="mt-2 text-xs text-muted-foreground">
                {t('reviewAttribution', { name: review.displayName })} ·{' '}
                <Link
                  href={`/products/${review.productSlug}`}
                  className="underline-offset-4 hover:underline"
                >
                  {review.productTitle}
                </Link>
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
