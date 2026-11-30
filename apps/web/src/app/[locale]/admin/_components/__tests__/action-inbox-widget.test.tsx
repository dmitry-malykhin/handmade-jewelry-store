import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@/test-utils'
import { ActionInboxWidget } from '../action-inbox-widget'
import * as adminApi from '@/lib/api/admin'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: { accessToken: string }) => unknown) =>
    selector({ accessToken: 'mock-token' }),
}))

beforeEach(async () => {
  vi.clearAllMocks()
  if (!process.env.CI) return
  await $allureSuite('web/admin')
  await $allureSubSuite('action-inbox-widget')
  await $allureSeverity('normal')
})

describe('ActionInboxWidget (#479)', () => {
  it('renders every inbox row with counts and routing to filtered lists', async () => {
    vi.spyOn(adminApi, 'fetchAdminInbox').mockResolvedValue({
      newPaidOrdersCount: 2,
      overdueProductionCount: 1,
      pendingReviewsCount: 3,
      lowStockCount: 4,
      draftProductsCount: 5,
    })

    render(<ActionInboxWidget />)

    // Wait until the fetch resolves — the loading em-dashes are replaced by
    // the real counts. Picking the "5" (draft products) guarantees the full
    // widget is rendered.
    await waitFor(() => expect(screen.getByText('5')).toBeInTheDocument())

    // All 5 rows render
    expect(screen.getByText(/new paid orders to process/i)).toBeInTheDocument()
    expect(screen.getByText(/overdue production/i)).toBeInTheDocument()
    expect(screen.getByText(/reviews waiting on moderation/i)).toBeInTheDocument()
    expect(screen.getByText(/low or out-of-stock/i)).toBeInTheDocument()
    expect(screen.getByText(/draft products not yet published/i)).toBeInTheDocument()

    // Counts render
    expect(screen.getByText('2')).toBeInTheDocument()
    expect(screen.getByText('1')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()

    // Hrefs point to the right filtered admin lists
    const links = screen.getAllByRole('link')
    const hrefs = links.map((link) => link.getAttribute('href'))
    expect(hrefs).toEqual(
      expect.arrayContaining([
        '/admin/orders?status=PAID',
        '/admin/orders/production',
        '/admin/reviews?status=PENDING',
        '/admin/inventory?lowStockOnly=true',
        '/admin/products?status=DRAFT',
      ]),
    )
  })

  it('shows em-dash placeholders while loading, not a zero', () => {
    vi.spyOn(adminApi, 'fetchAdminInbox').mockImplementation(() => new Promise(() => {}))
    render(<ActionInboxWidget />)
    // All 5 rows render — dash per row while pending.
    expect(screen.getAllByText('—')).toHaveLength(5)
  })
})
