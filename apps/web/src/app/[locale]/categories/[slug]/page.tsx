import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { readCspNonce } from '@/lib/csp-nonce'
import { returnNullWhenNotFound } from '@/lib/api/client'
import { fetchCategories, fetchProducts } from '@/lib/api/products'
import { generateBreadcrumbJsonLd } from '@/lib/seo/json-ld'
import { buildLocaleAlternates } from '@/lib/seo/alternates'
import { ProductGrid } from '@/components/features/catalog/product-grid'
import { PaginationArrowButton } from '../../_components/pagination-arrow-button'
import { JsonLdScript } from '@/components/seo/json-ld-script'

// #454: category pages previously existed only as `/?categorySlug=xxx`, which
// self-canonicalizes back to the catalog root — Google drops the parameter
// URL and the category never ranks. This is a real indexable route with its
// own metadata, canonical, and BreadcrumbList.
export const revalidate = 3600

const PRODUCTS_PER_PAGE = 20

interface CategoryPageProps {
  params: Promise<{ locale: string; slug: string }>
  searchParams: Promise<{ page?: string }>
}

async function findCategoryBySlug(slug: string) {
  const categories = await fetchCategories()
  return categories.find((category) => category.slug === slug) ?? null
}

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const { locale, slug } = await params

  const category = await findCategoryBySlug(slug).catch(returnNullWhenNotFound)
  if (!category) return {}

  const t = await getTranslations({ locale, namespace: 'categoryPage' })
  const title = t('metaTitle', { category: category.name })
  const description =
    category.description?.slice(0, 160) ?? t('metaDescriptionFallback', { category: category.name })

  return {
    title,
    description,
    openGraph: { title, description, type: 'website', url: `/${locale}/categories/${slug}` },
    alternates: buildLocaleAlternates(locale, `/categories/${slug}`),
  }
}

export default async function CategoryPage({ params, searchParams }: CategoryPageProps) {
  const { locale, slug } = await params
  const resolvedSearchParams = await searchParams
  setRequestLocale(locale)

  // .catch + sync notFound() instead of try/catch — notFound() throws
  // NEXT_HTTP_ERROR_FALLBACK;404, which a surrounding catch could swallow.
  const category = await findCategoryBySlug(slug).catch(returnNullWhenNotFound)
  if (!category) notFound()

  const t = await getTranslations('categoryPage')

  const parsedPage = Number(resolvedSearchParams.page ?? 1)
  const currentPage = Number.isFinite(parsedPage) ? Math.max(1, parsedPage) : 1

  let products: Awaited<ReturnType<typeof fetchProducts>>['data'] = []
  let totalPages = 1
  try {
    const response = await fetchProducts({
      categorySlug: slug,
      page: currentPage,
      limit: PRODUCTS_PER_PAGE,
    })
    products = response.data
    totalPages = response.meta.totalPages
  } catch {
    // API unavailable — render empty state rather than crashing the page.
  }

  const breadcrumbJsonLd = generateBreadcrumbJsonLd([
    { name: t('breadcrumbHome'), href: `/${locale}` },
    { name: category.name, href: `/${locale}/categories/${slug}` },
  ])

  const nonce = await readCspNonce()

  return (
    <>
      <JsonLdScript jsonLd={breadcrumbJsonLd} nonce={nonce} />

      <section aria-labelledby="category-page-heading" className="container mx-auto px-4 py-8">
        <header className="mb-8">
          <h1
            id="category-page-heading"
            className="font-display text-4xl font-normal text-foreground"
          >
            {category.name}
          </h1>
          {category.description && (
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{category.description}</p>
          )}
        </header>

        <ProductGrid products={products} />

        {totalPages > 1 && (
          <nav
            aria-label={t('paginationLabel')}
            className="mt-8 flex items-center justify-center gap-4"
          >
            <PaginationArrowButton
              href={
                currentPage > 1
                  ? `/categories/${slug}${currentPage - 1 > 1 ? `?page=${currentPage - 1}` : ''}`
                  : null
              }
              ariaLabel={t('paginationPrevious')}
              symbol="←"
            />
            <span className="text-sm text-muted-foreground">
              {t('paginationInfo', { current: currentPage, total: totalPages })}
            </span>
            <PaginationArrowButton
              href={currentPage < totalPages ? `/categories/${slug}?page=${currentPage + 1}` : null}
              ariaLabel={t('paginationNext')}
              symbol="→"
            />
          </nav>
        )}
      </section>
    </>
  )
}
