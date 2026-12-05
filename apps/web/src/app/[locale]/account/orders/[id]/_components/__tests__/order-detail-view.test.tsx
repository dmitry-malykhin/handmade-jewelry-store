import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import enMessages from '../../../../../../../../messages/en.json'

const mockFetchOrderById = vi.fn()
vi.mock('@/lib/api/orders', () => ({
  fetchOrderById: (...args: unknown[]) => mockFetchOrderById(...args),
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

import { OrderDetailView } from '../order-detail-view'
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
  status: 'PROCESSING' as const,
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
      product: { productionDays: 5 },
    },
  ],
  createdAt: '2026-04-20T10:00:00.000Z',
  updatedAt: '2026-04-20T10:00:00.000Z',
}

beforeEach(async () => {
  vi.clearAllMocks()
  if (!process.env.CI) return
  await $allureSuite('web/app/locale')
  await $allureSubSuite('order-detail-view')
  await $allureSeverity('normal')
})

describe('OrderDetailView (#526)', () => {
  it('renders a loading placeholder before the order resolves', () => {
    mockFetchOrderById.mockReturnValue(new Promise(() => undefined))
    renderWithIntl(<OrderDetailView orderId="order-abc12345" />)

    expect(screen.getByLabelText(/loading orders/i)).toBeInTheDocument()
  })

  it('shows an error state when the fetch fails', async () => {
    mockFetchOrderById.mockRejectedValueOnce(new Error('Network error'))
    renderWithIntl(<OrderDetailView orderId="order-abc12345" />)

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i)
  })

  it('renders order id, status, items, totals, shipping address, and the arriving-by estimate', async () => {
    mockFetchOrderById.mockResolvedValueOnce(sampleOrder)
    renderWithIntl(<OrderDetailView orderId="order-abc12345" />)

    expect(await screen.findByText(/#ORDER-AB/)).toBeInTheDocument()
    expect(screen.getByText('Processing')).toBeInTheDocument()
    expect(screen.getByText('Beaded Bracelet')).toBeInTheDocument()
    expect(screen.getByText('Jane Doe')).toBeInTheDocument()
    expect(screen.getByText(/arriving by/i)).toBeInTheDocument()
  })

  it('shows tracking info when the order carries a tracking number', async () => {
    mockFetchOrderById.mockResolvedValueOnce({
      ...sampleOrder,
      status: 'SHIPPED',
      trackingNumber: 'TRK123456',
      shippingCarrier: 'USPS',
    })
    renderWithIntl(<OrderDetailView orderId="order-abc12345" />)

    expect(await screen.findByText(/USPS.*TRK123456/)).toBeInTheDocument()
  })

  it('fetches the order with the owner JWT (not a guest access token)', async () => {
    mockFetchOrderById.mockResolvedValueOnce(sampleOrder)
    renderWithIntl(<OrderDetailView orderId="order-abc12345" />)

    await waitFor(() =>
      expect(mockFetchOrderById).toHaveBeenCalledWith('order-abc12345', { jwt: 'test-token' }),
    )
  })

  it('reorder adds every item to the cart', async () => {
    const user = userEvent.setup()
    mockFetchOrderById.mockResolvedValueOnce(sampleOrder)
    renderWithIntl(<OrderDetailView orderId="order-abc12345" />)

    const reorderButton = await screen.findByRole('button', { name: /reorder/i })
    await user.click(reorderButton)

    expect(mockAddCartItem).toHaveBeenCalledWith({
      productId: 'prod-1',
      slug: 'bracelet',
      title: 'Beaded Bracelet',
      price: 45,
      image: '',
    })
    expect(mockToastSuccess).toHaveBeenCalled()
  })
})
