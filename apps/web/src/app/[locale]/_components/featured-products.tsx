import { getTranslations } from 'next-intl/server'
import type { Product } from '@jewelry/shared'
import { ProductCard } from '@/components/features/catalog/product-card'

interface FeaturedProductsProps {
  products: Product[]
}

// #466: bestseller/new-arrivals strip on the home page — gives the editorial
// shell a concrete entry point into the catalog beyond the category tiles.
export async function FeaturedProducts({ products }: FeaturedProductsProps) {
  if (products.length === 0) return null

  const t = await getTranslations('home')

  return (
    <section aria-labelledby="featured-products-heading" className="container mx-auto px-4 py-12">
      <h2
        id="featured-products-heading"
        className="mb-6 font-display text-2xl font-normal text-foreground"
      >
        {t('featuredProductsHeading')}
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
