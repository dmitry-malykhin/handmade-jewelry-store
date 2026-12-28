import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useRevalidatePublicCatalog } from '../useRevalidatePublicCatalog'

const mockRevalidatePublicCatalog = vi.fn()
let mockAccessToken: string | null = 'admin-access-token'

vi.mock('@/lib/cache/revalidate-public-catalog', () => ({
  revalidatePublicCatalog: (accessToken: string) => mockRevalidatePublicCatalog(accessToken),
}))

vi.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: { accessToken: string | null }) => unknown) =>
    selector({ accessToken: mockAccessToken }),
}))

describe('useRevalidatePublicCatalog (#507)', () => {
  beforeEach(() => {
    mockAccessToken = 'admin-access-token'
    mockRevalidatePublicCatalog.mockReset()
    mockRevalidatePublicCatalog.mockResolvedValue(true)
  })

  it('asks the server to flush the storefront cache with the admin token', () => {
    const { result } = renderHook(() => useRevalidatePublicCatalog())

    result.current()

    expect(mockRevalidatePublicCatalog).toHaveBeenCalledWith('admin-access-token')
  })

  it('does nothing without a token', () => {
    mockAccessToken = null
    const { result } = renderHook(() => useRevalidatePublicCatalog())

    result.current()

    expect(mockRevalidatePublicCatalog).not.toHaveBeenCalled()
  })

  it('swallows a failed revalidation so the admin flow is unaffected', async () => {
    mockRevalidatePublicCatalog.mockRejectedValue(new Error('network'))
    const { result } = renderHook(() => useRevalidatePublicCatalog())

    expect(() => result.current()).not.toThrow()
    await Promise.resolve()
  })
})
