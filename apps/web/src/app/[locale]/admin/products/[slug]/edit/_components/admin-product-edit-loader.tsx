'use client'

import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { Package } from 'lucide-react'
import type { Category } from '@jewelry/shared'
import { fetchAdminProductBySlug } from '@/lib/api/products'
import { useAuthStore } from '@/store/auth.store'
import { ProductForm } from '../../../_components/product-form'

interface AdminProductEditLoaderProps {
  productSlug: string
  categories: Category[]
}

// Client-side because drafts are only readable with the admin's access token, which lives
// in memory (#590), not in a cookie the server render could forward.
export function AdminProductEditLoader({ productSlug, categories }: AdminProductEditLoaderProps) {
  const t = useTranslations('admin')
  const accessToken = useAuthStore((state) => state.accessToken)

  const { data: product, isPending: isProductLoading } = useQuery({
    queryKey: ['admin', 'products', 'by-slug', productSlug],
    queryFn: () => fetchAdminProductBySlug(productSlug, accessToken ?? ''),
    enabled: accessToken !== null,
  })

  if (isProductLoading) {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        {t('productsLoading')}
      </p>
    )
  }

  if (!product) {
    return (
      <div className="rounded-lg border border-border bg-card p-8 text-center" role="alert">
        <Package className="mx-auto mb-3 size-10 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">{t('productsEditNotFound')}</p>
      </div>
    )
  }

  return <ProductForm mode="edit" categories={categories} product={product} />
}
