// One source of truth for branded illustration files (#846). Light and dark are separate
// files because an SVG shown through <img> cannot read the page's CSS variables.

export type BrandIllustrationName =
  | 'placeholder-product'
  | 'empty-cart'
  | 'search-no-results'
  | 'not-found'

export interface BrandIllustrationSize {
  width: number
  height: number
}

export const BRAND_ILLUSTRATION_SIZES: Record<BrandIllustrationName, BrandIllustrationSize> = {
  'placeholder-product': { width: 800, height: 800 },
  'empty-cart': { width: 400, height: 300 },
  'search-no-results': { width: 400, height: 300 },
  'not-found': { width: 450, height: 300 },
}

export const ERROR_ILLUSTRATION_URL = '/illustrations/error-generic.svg'
export const ERROR_ILLUSTRATION_SIZE: BrandIllustrationSize = { width: 450, height: 300 }

export function buildBrandIllustrationUrl(
  illustrationName: BrandIllustrationName,
  colorTheme: 'light' | 'dark',
): string {
  return `/illustrations/${illustrationName}-${colorTheme}.svg`
}
