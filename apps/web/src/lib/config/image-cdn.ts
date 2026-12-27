// Origin used to preconnect before LCP images are fetched (R2 / S3 / CDN host).
// Returns null when unset — caller skips the <link rel="preconnect"> tag
// instead of emitting one for the seed's placehold.co placeholder.
export function getImageCdnOrigin(): string | null {
  const raw = process.env.NEXT_PUBLIC_IMAGE_CDN_ORIGIN?.trim()
  return raw && raw !== '' ? raw : null
}

const SEED_PLACEHOLDER_IMAGE_ORIGIN = 'https://placehold.co'

// Single source for where remote images may come from: next.config remotePatterns,
// the CSP img-src directive and isAllowedRemoteImageUrl all read this list, so the
// three can never disagree about a host.
export function getAllowedRemoteImageOrigins(): string[] {
  const cdnOrigin = getImageCdnOrigin()
  return [SEED_PLACEHOLDER_IMAGE_ORIGIN, ...(cdnOrigin ? [cdnOrigin] : [])]
}

// next/image throws on a host missing from remotePatterns, which would take down the
// whole page. Order snapshots written before #762 may hold any client-supplied URL, so
// components check this first and fall back instead of rendering it.
export function isAllowedRemoteImageUrl(imageUrl: string | null | undefined): imageUrl is string {
  if (!imageUrl) return false
  if (imageUrl.startsWith('/') && !imageUrl.startsWith('//')) return true
  let imageOrigin: string
  try {
    imageOrigin = new URL(imageUrl).origin
  } catch {
    return false
  }
  return getAllowedRemoteImageOrigins().some(
    (allowedOrigin) => new URL(allowedOrigin).origin === imageOrigin,
  )
}
