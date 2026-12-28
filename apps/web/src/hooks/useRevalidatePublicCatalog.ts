'use client'

import { useCallback } from 'react'
import { revalidatePublicCatalog } from '@/lib/cache/revalidate-public-catalog'
import { useAuthStore } from '@/store/auth.store'

// Fire-and-forget after an admin edit: if it fails the storefront catches up on the
// next hourly ISR refresh, so the admin flow never waits on or errors from it.
export function useRevalidatePublicCatalog(): () => void {
  const accessToken = useAuthStore((state) => state.accessToken)
  return useCallback(() => {
    if (!accessToken) return
    void revalidatePublicCatalog(accessToken).catch(() => false)
  }, [accessToken])
}
