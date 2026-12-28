'use server'

import { revalidateTag } from 'next/cache'
import { fetchCurrentUser } from '@/lib/api/auth'

// Tags set by fetchProducts / fetchProductBySlug / fetchCategories. 'products' covers
// every listing, every product page and the sitemap.
const PUBLIC_CATALOG_CACHE_TAGS = ['products', 'categories']

// Server Actions are public endpoints, so the caller proves it is an admin with its
// access token; otherwise anyone could keep flushing the catalog cache (#507).
export async function revalidatePublicCatalog(accessToken: string): Promise<boolean> {
  if (!accessToken) return false
  try {
    const currentUser = await fetchCurrentUser(accessToken)
    if (currentUser.role !== 'ADMIN') return false
  } catch {
    return false
  }
  PUBLIC_CATALOG_CACHE_TAGS.forEach((cacheTag) => revalidateTag(cacheTag))
  return true
}
