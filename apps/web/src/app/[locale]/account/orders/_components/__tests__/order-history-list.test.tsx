import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import enMessages from '../../../../../../../messages/en.json'

const mockFetchMyOrders = vi.fn()
vi.mock('@/lib/api/orders', () => ({
  fetchMyOrders: (...args: unknown[]) => mockFetchMyOrders(...args),
}))

vi.mock('@/i18n/navigation', () => ({
  Link: ({
    children,
    href,
    ...rest
  }: {
    children?: React.ReactNode
    href: string
    [key: string]: unknown
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: { accessToken: string | null }) => unknown) =>
    selector({ accessToken: 'test-token' }),
}))

const mockAddCartItem = vi.fn()
vi.mock('@/store', () => ({
  useCartStore: (selector: (state: { addItem: typeof mockAddCartItem }) => unknown) =>
    selector({ addItem: mockAddCartItem }),
}))

const mockToastSuccess = vi.fn()
vi.mock('sonner', () => ({
  toast: { success: (...args: unknown[]) => mockToastSuccess(...args) },
}))

import { OrderHistoryList } from '../order-history-list'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      {ui}
    </NextIntlClientProvider>,
  )
}

const sampleOrder = {
  id: 'order-abc12345',
  status: 'PAID' as const,
  subtotal: 90,
  shippingCost: 5,
  total: 95,
  guestEmail: null,
  shippingAddress: {
    fullName: 'Jane Doe',
    addressLine1: '123 Main St',
    city: 'NYC',
    postalCode: '10001',
    country: 'US',
  },
  items: [
    {
      id: 'item-1',
      productId: 'prod-1',
      quantity: 2,
      price: 45,
      productSnapshot: { title: 'Beaded Bracelet', slug: 'bracelet' },
    },
  ],
  createdAt: '2026-04-20T10:00:00.000Z',
  updatedAt: '2026-04-20T10:00:00.000Z',
}

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/app/locale')
  await $allureSubSuite('order-history-list')
  await $allureSeverity('normal')
})

describe('OrderHistoryList', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders skeleton while loading', () => {
    mockFetchMyOrders.mockReturnValue(new Promise(() => undefined))
    renderWithIntl(<OrderHistoryList />)

    expect(screen.getByRole('list', { name: /loading orders/i })).toBeInTheDocument()
  })

  it('renders empty state with browse CTA when no orders', async () => {
    mockFetchMyOrders.mockResolvedValueOnce([])
    renderWithIntl(<OrderHistoryList />)

    expect(await screen.findByText(/no orders yet/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /browse jewelry/i })).toBeInTheDocument()
  })

  it('renders order with status badge and total', async () => {
    mockFetchMyOrders.mockResolvedValueOnce([sampleOrder])
    renderWithIntl(<OrderHistoryList />)

    await waitFor(() => expect(screen.getByText('Paid')).toBeInTheDocument())
    expect(screen.getByText(/\$95/)).toBeInTheDocument()
    // Order ID prefix shown as monospace #ORDER-AB
    expect(screen.getByText(/#ORDER-AB/)).toBeInTheDocument()
  })

  it('shows error state when API fails', async () => {
    mockFetchMyOrders.mockRejectedValueOnce(new Error('Network error'))
    renderWithIntl(<OrderHistoryList />)

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i)
  })

  // ── Click-through, reorder, arriving-by (#526) ────────────────────────────

  it('links the order card to its detail page', async () => {
    mockFetchMyOrders.mockResolvedValueOnce([sampleOrder])
    renderWithIntl(<OrderHistoryList />)

    const detailLink = await screen.findByRole('link', { name: /view order #order-ab/i })
    expect(detailLink).toHaveAttribute('href', `/account/orders/${sampleOrder.id}`)
  })

  it('shows an "Arriving by" estimate for a PAID order', async () => {
    mockFetchMyOrders.mockResolvedValueOnce([sampleOrder])
    renderWithIntl(<OrderHistoryList />)

    expect(await screen.findByText(/arriving by/i)).toBeInTheDocument()
  })

  it('omits the "Arriving by" line for a DELIVERED order', async () => {
    mockFetchMyOrders.mockResolvedValueOnce([{ ...sampleOrder, status: 'DELIVERED' as const }])
    renderWithIntl(<OrderHistoryList />)

    await screen.findByText(/#ORDER-AB/)
    expect(screen.queryByText(/arriving by/i)).not.toBeInTheDocument()
  })

  it('reorder button adds every item to the cart and shows a success toast', async () => {
    const user = userEvent.setup()
    mockFetchMyOrders.mockResolvedValueOnce([sampleOrder])
    renderWithIntl(<OrderHistoryList />)

    const reorderButton = await screen.findByRole('button', { name: /reorder/i })
    await user.click(reorderButton)

    expect(mockAddCartItem).toHaveBeenCalledWith({
      productId: 'prod-1',
      slug: 'bracelet',
      title: 'Beaded Bracelet',
      price: 45,
      image: '',
    })
    expect(mockToastSuccess).toHaveBeenCalledWith(expect.stringMatching(/added to your cart/i))
  })
})
