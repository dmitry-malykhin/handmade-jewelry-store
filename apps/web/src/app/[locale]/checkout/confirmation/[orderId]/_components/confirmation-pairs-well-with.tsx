'use client'

import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { ProductCard } from '@/components/features/catalog/product-card'
import { fetchProducts } from '@/lib/api/products'

const PAIRS_WELL_LIMIT = 4

interface ConfirmationPairsWellWithProps {
  // Slugs already in this order — never recommend something the buyer just bought.
  excludeSlugs: string[]
}

// #470: the post-purchase page is run entirely client-side (the guest access
// token lives in sessionStorage, not the URL), so this cross-sell rail fetches
// client-side too rather than mixing server/client data sources on one page.
export function ConfirmationPairsWellWith({ excludeSlugs }: ConfirmationPairsWellWithProps) {
  const t = useTranslations('confirmationPage')

  const { data } = useQuery({
    queryKey: ['confirmation-pairs-well-with'],
    queryFn: () =>
      fetchProducts({
        limit: PAIRS_WELL_LIMIT + excludeSlugs.length,
        sortBy: 'avgRating',
        sortOrder: 'desc',
      }),
  })

  const products = (data?.data ?? [])
    .filter((product) => !excludeSlugs.includes(product.slug))
    .slice(0, PAIRS_WELL_LIMIT)

  if (products.length === 0) return null

  return (
    <section aria-labelledby="confirmation-pairs-heading">
      <h2
        id="confirmation-pairs-heading"
        className="mb-4 font-display text-xl font-normal text-foreground"
      >
        {t('pairsWellHeading')}
      </h2>
      <ul role="list" className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-4">
        {products.map((product) => (
          <li key={product.id}>
            <ProductCard product={product} />
          </li>
        ))}
      </ul>
    </section>
  )
}
