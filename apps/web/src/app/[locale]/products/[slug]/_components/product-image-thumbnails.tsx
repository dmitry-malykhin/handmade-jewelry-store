'use client'

import { useState, type ReactNode } from 'react'
import Image from 'next/image'
import { useTranslations } from 'next-intl'

interface ProductImageThumbnailsProps {
  images: string[]
  productTitle: string
  // Server-rendered first photo; stays in the DOM under any overlay so the LCP element never changes.
  children: ReactNode
}

export function ProductImageThumbnails({
  images,
  productTitle,
  children,
}: ProductImageThumbnailsProps) {
  const t = useTranslations('productDetail')
  const [activeImageIndex, setActiveImageIndex] = useState(0)
  const activeImage = images[activeImageIndex]
  const activeImageAlt = `${productTitle} — ${t('imageAlt', { index: activeImageIndex + 1 })}`

  return (
    <div className="flex flex-col gap-4">
      <figure className="relative aspect-square overflow-hidden rounded-xl bg-accent/10">
        {children}
        {activeImageIndex > 0 && activeImage && (
          <Image
            src={activeImage}
            alt={activeImageAlt}
            fill
            sizes="(max-width: 768px) 100vw, 50vw"
            className="object-cover"
          />
        )}
        <figcaption className="sr-only">{activeImageAlt}</figcaption>
      </figure>

      <ul role="list" className="flex gap-2 overflow-x-auto" aria-label={t('thumbnailsLabel')}>
        {images.map((imageUrl, index) => (
          <li key={imageUrl} className="shrink-0">
            <button
              type="button"
              onClick={() => setActiveImageIndex(index)}
              aria-label={t('thumbnailAlt', { index: index + 1 })}
              aria-current={activeImageIndex === index ? 'true' : undefined}
              className={`relative h-16 w-16 overflow-hidden rounded-lg border-2 transition-colors ${
                activeImageIndex === index
                  ? 'border-primary'
                  : 'border-border hover:border-primary/50'
              }`}
            >
              <Image
                src={imageUrl}
                alt={`${productTitle} — ${t('imageAlt', { index: index + 1 })}`}
                fill
                sizes="64px"
                className="object-cover"
              />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
