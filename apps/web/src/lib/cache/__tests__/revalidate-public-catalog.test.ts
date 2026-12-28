import { describe, it, expect, vi, beforeEach } from 'vitest'
import { revalidatePublicCatalog } from '../revalidate-public-catalog'

const mockRevalidateTag = vi.fn()
const mockFetchCurrentUser = vi.fn()

vi.mock('next/cache', () => ({
  revalidateTag: (cacheTag: string) => mockRevalidateTag(cacheTag),
}))

vi.mock('@/lib/api/auth', () => ({
  fetchCurrentUser: (accessToken: string) => mockFetchCurrentUser(accessToken),
}))

describe('revalidatePublicCatalog (#507)', () => {
  beforeEach(() => {
    mockRevalidateTag.mockClear()
    mockFetchCurrentUser.mockReset()
  })

  it('flushes the product and category caches for an admin', async () => {
    mockFetchCurrentUser.mockResolvedValue({ role: 'ADMIN' })

    const isRevalidated = await revalidatePublicCatalog('admin-access-token')

    expect(isRevalidated).toBe(true)
    expect(mockFetchCurrentUser).toHaveBeenCalledWith('admin-access-token')
    expect(mockRevalidateTag).toHaveBeenCalledWith('products')
    expect(mockRevalidateTag).toHaveBeenCalledWith('categories')
  })

  it('refuses a signed-in customer', async () => {
    mockFetchCurrentUser.mockResolvedValue({ role: 'USER' })

    expect(await revalidatePublicCatalog('customer-access-token')).toBe(false)
    expect(mockRevalidateTag).not.toHaveBeenCalled()
  })

  it('refuses an invalid or expired token', async () => {
    mockFetchCurrentUser.mockRejectedValue(new Error('401'))

    expect(await revalidatePublicCatalog('expired-token')).toBe(false)
    expect(mockRevalidateTag).not.toHaveBeenCalled()
  })

  it('refuses an empty token without calling the API', async () => {
    expect(await revalidatePublicCatalog('')).toBe(false)
    expect(mockFetchCurrentUser).not.toHaveBeenCalled()
  })
})
