import { screen } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { render } from '@/test-utils'
import * as productsApi from '@/lib/api/products'
import { AdminProductEditLoader } from '../admin-product-edit-loader'

vi.mock('@/lib/api/products', () => ({
  fetchAdminProductBySlug: vi.fn(),
}))

vi.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: { accessToken: string }) => unknown) =>
    selector({ accessToken: 'mock-admin-token' }),
}))

// The form itself has its own tests; here only the hand-off matters.
vi.mock('../../../../_components/product-form', () => ({
  ProductForm: ({ product }: { product: { title: string; status: string } }) => (
    <p>
      editing {product.title} ({product.status})
    </p>
  ),
}))

const mockFetchAdminProductBySlug = vi.mocked(productsApi.fetchAdminProductBySlug)

describe('AdminProductEditLoader (#821)', () => {
  beforeEach(() => {
    mockFetchAdminProductBySlug.mockReset()
  })

  it('loads a draft through the admin endpoint with the admin token and opens the form', async () => {
    mockFetchAdminProductBySlug.mockResolvedValue({
      title: 'Unreleased moonstone ring',
      status: 'DRAFT',
    } as Awaited<ReturnType<typeof productsApi.fetchAdminProductBySlug>>)

    render(<AdminProductEditLoader productSlug="unreleased-ring" categories={[]} />)

    expect(await screen.findByText('editing Unreleased moonstone ring (DRAFT)')).toBeInTheDocument()
    expect(mockFetchAdminProductBySlug).toHaveBeenCalledWith('unreleased-ring', 'mock-admin-token')
  })

  it('shows a not-found message when the product does not exist', async () => {
    mockFetchAdminProductBySlug.mockRejectedValue(new Error('Not found'))

    render(<AdminProductEditLoader productSlug="missing-ring" categories={[]} />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Product not found.')
  })
})
