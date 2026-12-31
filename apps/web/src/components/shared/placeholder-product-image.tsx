import Image from 'next/image'
import { buildBrandIllustrationUrl } from '@/lib/brand-illustrations'
import { cn } from '@/lib/utils'

interface PlaceholderProductImageProps {
  alt: string
  sizes: string
  className?: string
  priority?: boolean
}

// Shown only where a product has no photo of its own. It is deliberately kept out of
// og:image, JSON-LD, the sitemap and the Shopping feed (a placeholder there reads as a
// misleading listing), and a test guards that.
export function PlaceholderProductImage({
  alt,
  sizes,
  className,
  priority = false,
}: PlaceholderProductImageProps) {
  return (
    <>
      <Image
        src={buildBrandIllustrationUrl('placeholder-product', 'light')}
        alt={alt}
        fill
        sizes={sizes}
        unoptimized
        priority={priority}
        className={cn('object-cover dark:hidden', className)}
      />
      <Image
        src={buildBrandIllustrationUrl('placeholder-product', 'dark')}
        alt={alt}
        fill
        sizes={sizes}
        unoptimized
        className={cn('hidden object-cover dark:block', className)}
      />
    </>
  )
}
