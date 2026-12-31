import Image from 'next/image'
import { getTranslations } from 'next-intl/server'
import { PlaceholderProductImage } from '@/components/shared/placeholder-product-image'
import { ProductImageThumbnails } from './product-image-thumbnails'

interface ProductImageGalleryProps {
  images: string[]
  productTitle: string
}

// Server Component: the LCP hero is plain server HTML and is never hydrated (#505).
// Only the thumbnail island is client code; it overlays the chosen photo on top.
export async function ProductImageGallery({ images, productTitle }: ProductImageGalleryProps) {
  const t = await getTranslations('productDetail')
  const primaryImage = images[0]
  const primaryImageAlt = `${productTitle} — ${t('imageAlt', { index: 1 })}`

  const heroSizes = '(max-width: 768px) 100vw, 50vw'
  const primaryHeroImage = primaryImage ? (
    <Image
      src={primaryImage}
      alt={primaryImageAlt}
      fill
      sizes={heroSizes}
      className="object-cover"
      priority
    />
  ) : (
    <PlaceholderProductImage alt={primaryImageAlt} sizes={heroSizes} priority />
  )

  if (images.length <= 1) {
    return (
      <div className="flex flex-col gap-4">
        <figure className="relative aspect-square overflow-hidden rounded-xl bg-accent/10">
          {primaryHeroImage}
          <figcaption className="sr-only">{primaryImageAlt}</figcaption>
        </figure>
      </div>
    )
  }

  return (
    <ProductImageThumbnails images={images} productTitle={productTitle}>
      {primaryHeroImage}
    </ProductImageThumbnails>
  )
}
