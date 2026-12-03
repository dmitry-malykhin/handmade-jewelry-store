import type { Category } from '@jewelry/shared'
import { getTranslations } from 'next-intl/server'
import Image from 'next/image'
import { fetchProducts } from '@/lib/api/products'
import { Link } from '@/i18n/navigation'

interface CategoryTilesProps {
  categories: Category[]
}

const CATEGORY_TILE_LIMIT = 4

// #466: "shop by category" tiles under the hero — gives the home page an
// editorial entry point beyond a filter sidebar. Each tile's photo is the
// first product image in that category (no dedicated Category.image field
// exists yet), fetched one product per category so this stays cheap.
export async function CategoryTiles({ categories }: CategoryTilesProps) {
  if (categories.length === 0) return null

  const t = await getTranslations('home')
  const tileCategories = categories.slice(0, CATEGORY_TILE_LIMIT)

  const tiles = await Promise.all(
    tileCategories.map(async (category) => {
      try {
        const response = await fetchProducts({ categorySlug: category.slug, limit: 1 })
        return { category, imageUrl: response.data[0]?.images[0] ?? null }
      } catch {
        return { category, imageUrl: null }
      }
    }),
  )

  const tilesWithImages = tiles.filter((tile) => tile.imageUrl !== null)
  if (tilesWithImages.length === 0) return null

  return (
    <section aria-labelledby="category-tiles-heading" className="container mx-auto px-4 py-12">
      <h2
        id="category-tiles-heading"
        className="mb-6 font-display text-2xl font-normal text-foreground"
      >
        {t('shopByCategoryHeading')}
      </h2>
      <ul role="list" className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
        {tilesWithImages.map(({ category, imageUrl }) => (
          <li key={category.id}>
            <Link
              href={`/?categorySlug=${category.slug}`}
              className="group block overflow-hidden rounded-lg border border-border"
            >
              <div className="relative aspect-square overflow-hidden bg-muted">
                {/* imageUrl is non-null here — filtered above */}
                <Image
                  src={imageUrl as string}
                  alt={category.name}
                  fill
                  sizes="(min-width: 1024px) 25vw, 50vw"
                  className="object-cover transition-transform duration-300 group-hover:scale-105"
                />
              </div>
              <p className="p-3 text-center text-sm font-medium text-foreground">{category.name}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
