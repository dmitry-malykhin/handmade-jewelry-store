'use client'

import { usePathname } from 'next/navigation'
import { isSecretBearingPath } from '@/lib/analytics/analytics-url'

export function useIsSecretBearingPage(): boolean {
  const pathname = usePathname()
  return isSecretBearingPath(pathname ?? '')
}
