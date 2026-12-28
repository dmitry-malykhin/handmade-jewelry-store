'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { hasSecretBearingQuery, isSecretBearingPath } from '@/lib/analytics/analytics-url'

// Callers must sit under a <Suspense> boundary: useSearchParams opts static pages out
// of prerendering otherwise.
export function useIsSecretBearingPage(): boolean {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  return isSecretBearingPath(pathname ?? '') || hasSecretBearingQuery(searchParams)
}
