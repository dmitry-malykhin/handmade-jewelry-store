import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { fetchCategories } from '@/lib/api/products'
import { AdminProductEditLoader } from './_components/admin-product-edit-loader'

interface AdminEditProductPageProps {
  params: Promise<{ locale: string; slug: string }>
}

export async function generateMetadata({ params }: AdminEditProductPageProps): Promise<Metadata> {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations({ locale, namespace: 'admin' })

  return {
    title: t('productsEditTitle'),
    robots: { index: false, follow: false },
  }
}

export default async function AdminEditProductPage({ params }: AdminEditProductPageProps) {
  const { locale, slug } = await params
  setRequestLocale(locale)
  const t = await getTranslations({ locale, namespace: 'admin' })

  // .catch(() => null) + sync notFound() — same rationale as products/[slug]/page.tsx
  const categories = await fetchCategories().catch(() => null)
  if (!categories) notFound()

  return (
    <section aria-label={t('productsEditTitle')} className="mx-auto max-w-3xl">
      <AdminProductEditLoader productSlug={slug} categories={categories} />
    </section>
  )
}
