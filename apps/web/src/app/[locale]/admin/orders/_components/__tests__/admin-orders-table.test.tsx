import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@/test-utils'
import userEvent from '@testing-library/user-event'
import { AdminOrdersTable } from '../admin-orders-table'
import type { OrderDetails } from '@/lib/api/orders'
import {
  bulkShipAdminOrders,
  downloadAdminOrdersCsv,
  fetchAdminOrders,
  updateAdminOrderStatus,
} from '@/lib/api/orders'
import { useAuthStore } from '@/store/auth.store'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

// jsdom does not implement Pointer Events or scrollIntoView — required by Radix UI Select
window.HTMLElement.prototype.hasPointerCapture = vi.fn()
window.HTMLElement.prototype.setPointerCapture = vi.fn()
window.HTMLElement.prototype.releasePointerCapture = vi.fn()
window.HTMLElement.prototype.scrollIntoView = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock('@/i18n/navigation', () => ({
  Link: ({
    href,
    children,
    ...props
  }: {
    href: string
    children: React.ReactNode
    [key: string]: unknown
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))

vi.mock('@/lib/api/orders', () => ({
  fetchAdminOrders: vi.fn(),
  updateAdminOrderStatus: vi.fn(),
  downloadAdminOrdersCsv: vi.fn(),
  bulkShipAdminOrders: vi.fn(),
}))

vi.mock('@/store/auth.store', () => ({
  useAuthStore: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

const mockFetchAdminOrders = vi.mocked(fetchAdminOrders)
const mockUpdateAdminOrderStatus = vi.mocked(updateAdminOrderStatus)
const mockDownloadAdminOrdersCsv = vi.mocked(downloadAdminOrdersCsv)
const mockBulkShipAdminOrders = vi.mocked(bulkShipAdminOrders)
const mockUseAuthStore = vi.mocked(useAuthStore)

const sampleShippingAddress = {
  fullName: 'Jane Doe',
  addressLine1: '123 Main St',
  city: 'New York',
  postalCode: '10001',
  country: 'US',
}

const sampleOrder: OrderDetails = {
  id: 'order-00000001',
  status: 'PENDING',
  guestEmail: 'buyer@example.com',
  subtotal: 6800,
  shippingCost: 500,
  total: 7300,
  shippingAddress: sampleShippingAddress,
  orderNote: null,
  items: [
    {
      id: 'item-1',
      productId: 'prod-1',
      quantity: 1,
      price: 6800,
      productSnapshot: { title: 'Silver Ring', slug: 'silver-ring' },
    },
  ],
  createdAt: new Date('2026-01-15').toISOString(),
  updatedAt: new Date('2026-01-15').toISOString(),
}

const singlePageResponse = {
  data: [sampleOrder],
  meta: { totalCount: 1, page: 1, limit: 20, totalPages: 1 },
}

const emptyResponse = {
  data: [],
  meta: { totalCount: 0, page: 1, limit: 20, totalPages: 1 },
}

beforeEach(() => {
  vi.clearAllMocks()
  mockUseAuthStore.mockImplementation((selector) =>
    selector({ accessToken: 'mock-token' } as Parameters<typeof selector>[0]),
  )
})

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/app/locale')
  await $allureSubSuite('admin-orders-table')
  await $allureSeverity('normal')
})

describe('AdminOrdersTable — rendering', () => {
  it('renders the table heading', async () => {
    mockFetchAdminOrders.mockResolvedValue(singlePageResponse)

    render(<AdminOrdersTable />)

    expect(await screen.findByRole('heading', { name: /orders/i })).toBeInTheDocument()
  })

  it('renders order row with last 8 chars of id', async () => {
    mockFetchAdminOrders.mockResolvedValue(singlePageResponse)

    render(<AdminOrdersTable />)

    expect(await screen.findByText('00000001')).toBeInTheDocument()
  })

  it('renders guest email in customer column', async () => {
    mockFetchAdminOrders.mockResolvedValue(singlePageResponse)

    render(<AdminOrdersTable />)

    expect(await screen.findByText('buyer@example.com')).toBeInTheDocument()
  })

  it('renders "Guest" label when guestEmail is null', async () => {
    mockFetchAdminOrders.mockResolvedValue({
      ...singlePageResponse,
      data: [{ ...sampleOrder, guestEmail: null }],
    })

    render(<AdminOrdersTable />)

    expect(await screen.findByText('Guest')).toBeInTheDocument()
  })

  it('renders formatted total price', async () => {
    mockFetchAdminOrders.mockResolvedValue(singlePageResponse)

    render(<AdminOrdersTable />)

    expect(await screen.findByText('$7300.00')).toBeInTheDocument()
  })

  it('shows empty state message when no orders returned', async () => {
    mockFetchAdminOrders.mockResolvedValue(emptyResponse)

    render(<AdminOrdersTable />)

    expect(await screen.findByText('No orders found.')).toBeInTheDocument()
  })

  it('hides pagination when only one page', async () => {
    mockFetchAdminOrders.mockResolvedValue(singlePageResponse)

    render(<AdminOrdersTable />)

    await screen.findByText('00000001')

    expect(screen.queryByRole('button', { name: /previous/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /next/i })).not.toBeInTheDocument()
  })

  it('shows pagination buttons when multiple pages exist', async () => {
    mockFetchAdminOrders.mockResolvedValue({
      ...singlePageResponse,
      meta: { totalCount: 25, page: 1, limit: 20, totalPages: 2 },
    })

    render(<AdminOrdersTable />)

    expect(await screen.findByRole('button', { name: /previous/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /next/i })).toBeInTheDocument()
  })
})

describe('AdminOrdersTable — status transitions', () => {
  it('shows clickable status button for PENDING order (has allowed transitions)', async () => {
    mockFetchAdminOrders.mockResolvedValue(singlePageResponse)

    render(<AdminOrdersTable />)

    const statusButton = await screen.findByRole('button', {
      name: /change status for order 00000001/i,
    })
    expect(statusButton).toBeInTheDocument()
  })

  it('shows static badge for REFUNDED order (terminal state — no transitions)', async () => {
    const refundedOrder: OrderDetails = { ...sampleOrder, status: 'REFUNDED' }
    mockFetchAdminOrders.mockResolvedValue({
      ...singlePageResponse,
      data: [refundedOrder],
    })

    render(<AdminOrdersTable />)

    await screen.findByText('REFUNDED')

    expect(
      screen.queryByRole('button', { name: /change status for order/i }),
    ).not.toBeInTheDocument()
  })

  it('calls updateAdminOrderStatus immediately for silent transitions (PENDING → PAID)', async () => {
    const user = userEvent.setup()
    mockFetchAdminOrders.mockResolvedValue(singlePageResponse)
    mockUpdateAdminOrderStatus.mockResolvedValue({ ...sampleOrder, status: 'PAID' } as never)

    render(<AdminOrdersTable />)

    const statusButton = await screen.findByRole('button', {
      name: /change status for order 00000001/i,
    })
    await user.click(statusButton)

    const paidOption = await screen.findByRole('menuitem', { name: /paid/i })
    await user.click(paidOption)

    // PENDING → PAID is silent-to-customer — must skip the confirm dialog.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(mockUpdateAdminOrderStatus).toHaveBeenCalledWith(
        'order-00000001',
        { status: 'PAID' },
        'mock-token',
      )
    })
  })

  it('opens ConfirmDialog before CANCELLED — destructive transition (#267)', async () => {
    const user = userEvent.setup()
    mockFetchAdminOrders.mockResolvedValue(singlePageResponse)

    render(<AdminOrdersTable />)

    const statusButton = await screen.findByRole('button', {
      name: /change status for order 00000001/i,
    })
    await user.click(statusButton)
    await user.click(await screen.findByRole('menuitem', { name: /cancelled/i }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(mockUpdateAdminOrderStatus).not.toHaveBeenCalled()
  })

  it('dialog confirm for CANCELLED triggers the API call', async () => {
    const user = userEvent.setup()
    mockFetchAdminOrders.mockResolvedValue(singlePageResponse)
    mockUpdateAdminOrderStatus.mockResolvedValue({ ...sampleOrder, status: 'CANCELLED' } as never)

    render(<AdminOrdersTable />)

    const statusButton = await screen.findByRole('button', {
      name: /change status for order 00000001/i,
    })
    await user.click(statusButton)
    await user.click(await screen.findByRole('menuitem', { name: /cancelled/i }))

    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /cancel order/i }))

    await waitFor(() => {
      expect(mockUpdateAdminOrderStatus).toHaveBeenCalledWith(
        'order-00000001',
        { status: 'CANCELLED' },
        'mock-token',
      )
    })
  })

  // ── #477: SHIPPED requires tracking info in the same PATCH ──────────────

  it('SHIPPED opens the tracking dialog (not the plain confirm) and blocks submit until tracking is filled', async () => {
    const user = userEvent.setup()
    const processingOrder: OrderDetails = { ...sampleOrder, status: 'PROCESSING' }
    mockFetchAdminOrders.mockResolvedValue({
      data: [processingOrder],
      meta: { totalCount: 1, page: 1, limit: 20, totalPages: 1 },
    })

    render(<AdminOrdersTable />)

    const statusButton = await screen.findByRole('button', {
      name: /change status for order 00000001/i,
    })
    await user.click(statusButton)
    await user.click(await screen.findByRole('menuitem', { name: /shipped/i }))

    const dialog = await screen.findByRole('dialog')
    const submit = within(dialog).getByRole('button', { name: /mark shipped and notify/i })
    // Empty tracking must keep the submit disabled so no SHIPPED PATCH fires.
    expect(submit).toBeDisabled()
    expect(mockUpdateAdminOrderStatus).not.toHaveBeenCalled()
  })

  it('SHIPPED dialog submits status=SHIPPED with trackingNumber + shippingCarrier in one call', async () => {
    const user = userEvent.setup()
    const processingOrder: OrderDetails = { ...sampleOrder, status: 'PROCESSING' }
    mockFetchAdminOrders.mockResolvedValue({
      data: [processingOrder],
      meta: { totalCount: 1, page: 1, limit: 20, totalPages: 1 },
    })
    mockUpdateAdminOrderStatus.mockResolvedValue({
      ...processingOrder,
      status: 'SHIPPED',
    } as never)

    render(<AdminOrdersTable />)

    const statusButton = await screen.findByRole('button', {
      name: /change status for order 00000001/i,
    })
    await user.click(statusButton)
    await user.click(await screen.findByRole('menuitem', { name: /shipped/i }))

    const dialog = await screen.findByRole('dialog')
    const tracking = within(dialog).getByLabelText(/tracking number/i)
    await user.type(tracking, 'TRK-ABC-123')

    await user.click(within(dialog).getByRole('button', { name: /mark shipped and notify/i }))

    await waitFor(() => {
      expect(mockUpdateAdminOrderStatus).toHaveBeenCalledWith(
        'order-00000001',
        expect.objectContaining({
          status: 'SHIPPED',
          trackingNumber: 'TRK-ABC-123',
          shippingCarrier: expect.any(String),
        }),
        'mock-token',
      )
    })
  })
})

describe('AdminOrdersTable — status filter', () => {
  it('passes status filter to fetchAdminOrders when selected', async () => {
    const user = userEvent.setup()
    mockFetchAdminOrders.mockResolvedValue(emptyResponse)

    render(<AdminOrdersTable />)

    const filterTrigger = await screen.findByRole('combobox', {
      name: /filter by status/i,
    })
    await user.click(filterTrigger)

    const shippedOption = await screen.findByRole('option', { name: /shipped/i })
    await user.click(shippedOption)

    await waitFor(() => {
      expect(mockFetchAdminOrders).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'SHIPPED' }),
        'mock-token',
      )
    })
  })
})

describe('AdminOrdersTable — Export CSV', () => {
  it('renders the Export CSV button', async () => {
    mockFetchAdminOrders.mockResolvedValue(emptyResponse)
    render(<AdminOrdersTable />)
    expect(await screen.findByRole('button', { name: /export csv/i })).toBeInTheDocument()
  })

  it('calls downloadAdminOrdersCsv with empty filters by default', async () => {
    const user = userEvent.setup()
    mockFetchAdminOrders.mockResolvedValue(emptyResponse)
    mockDownloadAdminOrdersCsv.mockResolvedValue(undefined)

    render(<AdminOrdersTable />)

    const exportButton = await screen.findByRole('button', { name: /export csv/i })
    await user.click(exportButton)

    expect(mockDownloadAdminOrdersCsv).toHaveBeenCalledWith({}, 'mock-token')
  })

  it('forwards the active status filter to the export call', async () => {
    const user = userEvent.setup()
    mockFetchAdminOrders.mockResolvedValue(emptyResponse)
    mockDownloadAdminOrdersCsv.mockResolvedValue(undefined)

    render(<AdminOrdersTable />)

    const filterTrigger = await screen.findByRole('combobox', {
      name: /filter by status/i,
    })
    await user.click(filterTrigger)
    await user.click(await screen.findByRole('option', { name: /shipped/i }))

    await user.click(await screen.findByRole('button', { name: /export csv/i }))

    expect(mockDownloadAdminOrdersCsv).toHaveBeenCalledWith({ status: 'SHIPPED' }, 'mock-token')
  })
})

// ── #478: bulk "mark N orders shipped with tracking" ────────────────────────

describe('AdminOrdersTable — bulk ship', () => {
  it('only lets PROCESSING orders be selected for bulk ship', async () => {
    const processingOrder: OrderDetails = {
      ...sampleOrder,
      id: 'order-proc-00000001',
      status: 'PROCESSING',
    }
    const pendingOrder: OrderDetails = {
      ...sampleOrder,
      id: 'order-pend-00000002',
      status: 'PENDING',
    }
    mockFetchAdminOrders.mockResolvedValue({
      data: [processingOrder, pendingOrder],
      meta: { totalCount: 2, page: 1, limit: 20, totalPages: 1 },
    })

    render(<AdminOrdersTable />)
    await screen.findByText('00000001')

    expect(screen.getByLabelText('Select order #00000001')).toBeEnabled()
    expect(screen.getByLabelText('Select order #00000002')).toBeDisabled()
  })

  it('shows the bulk bar and ship button once an eligible order is selected', async () => {
    const user = userEvent.setup()
    const processingOrder: OrderDetails = { ...sampleOrder, status: 'PROCESSING' }
    mockFetchAdminOrders.mockResolvedValue({
      data: [processingOrder],
      meta: { totalCount: 1, page: 1, limit: 20, totalPages: 1 },
    })

    render(<AdminOrdersTable />)
    const rowCheckbox = await screen.findByLabelText('Select order #00000001')

    expect(screen.queryByRole('button', { name: /mark shipped/i })).not.toBeInTheDocument()
    await user.click(rowCheckbox)

    expect(await screen.findByText('1 order(s) selected')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /mark shipped/i })).toBeInTheDocument()
  })

  it('submits bulkShipAdminOrders with the shared carrier and per-order tracking numbers', async () => {
    const user = userEvent.setup()
    const processingOrder: OrderDetails = { ...sampleOrder, status: 'PROCESSING' }
    mockFetchAdminOrders.mockResolvedValue({
      data: [processingOrder],
      meta: { totalCount: 1, page: 1, limit: 20, totalPages: 1 },
    })
    mockBulkShipAdminOrders.mockResolvedValue({
      shippedCount: 1,
      results: [{ orderId: 'order-00000001', success: true }],
    })

    render(<AdminOrdersTable />)
    await user.click(await screen.findByLabelText('Select order #00000001'))
    await user.click(screen.getByRole('button', { name: /mark shipped/i }))

    const dialog = await screen.findByRole('dialog')
    const trackingInput = within(dialog).getByLabelText(/tracking number for #00000001/i)
    await user.type(trackingInput, 'TRK-BULK-1')
    await user.click(within(dialog).getByRole('button', { name: /ship 1 order/i }))

    await waitFor(() => {
      expect(mockBulkShipAdminOrders).toHaveBeenCalledWith(
        {
          shippingCarrier: expect.any(String),
          items: [{ orderId: 'order-00000001', trackingNumber: 'TRK-BULK-1' }],
        },
        'mock-token',
      )
    })
  })
})
