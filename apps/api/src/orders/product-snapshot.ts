import type { ProductSnapshot } from '@jewelry/shared'

interface ProductSnapshotSource {
  title: string
  slug: string
  sku: string | null
  images: string[]
}

export function buildProductSnapshot(product: ProductSnapshotSource): ProductSnapshot {
  const primaryImageUrl = product.images[0]
  return {
    title: product.title,
    slug: product.slug,
    ...(product.sku ? { sku: product.sku } : {}),
    ...(primaryImageUrl ? { image: primaryImageUrl } : {}),
  }
}
