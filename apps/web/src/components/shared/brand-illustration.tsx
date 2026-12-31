import Image from 'next/image'
import {
  BRAND_ILLUSTRATION_SIZES,
  buildBrandIllustrationUrl,
  type BrandIllustrationName,
} from '@/lib/brand-illustrations'
import { cn } from '@/lib/utils'

interface BrandIllustrationProps {
  illustrationName: Exclude<BrandIllustrationName, 'placeholder-product'>
  className?: string
}

// Decorative: the visible heading next to it carries the meaning, so screen readers skip it.
// Both themes are in the DOM and CSS picks one; the hidden one is lazy and is never fetched.
export function BrandIllustration({ illustrationName, className }: BrandIllustrationProps) {
  const { width, height } = BRAND_ILLUSTRATION_SIZES[illustrationName]

  return (
    <span className={cn('block', className)} aria-hidden="true">
      <Image
        src={buildBrandIllustrationUrl(illustrationName, 'light')}
        alt=""
        width={width}
        height={height}
        unoptimized
        className="h-auto w-full dark:hidden"
      />
      <Image
        src={buildBrandIllustrationUrl(illustrationName, 'dark')}
        alt=""
        width={width}
        height={height}
        unoptimized
        className="hidden h-auto w-full dark:block"
      />
    </span>
  )
}
