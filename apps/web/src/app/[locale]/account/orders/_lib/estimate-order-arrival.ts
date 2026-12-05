import type { OrderItem, OrderStatus } from '@/lib/api/orders'
import { SHIPPING_OPTIONS } from '@/app/[locale]/checkout/_lib/shipping-options'
import { formatLatestDeliveryDate } from '@/app/[locale]/checkout/_lib/format-eta'

function requireStandardShipping() {
  const option = SHIPPING_OPTIONS.find((shippingOption) => shippingOption.id === 'standard')
  if (!option) {
    throw new Error('Standard shipping option missing from SHIPPING_OPTIONS')
  }
  return option
}

const STANDARD_SHIPPING = requireStandardShipping()

// Only PAID/PROCESSING orders benefit from an arrival estimate — once
// SHIPPED the order carries a real tracking number instead (#526).
const ETA_ELIGIBLE_STATUSES: ReadonlySet<OrderStatus> = new Set(['PAID', 'PROCESSING'])

/**
 * "Arriving by {date}" string for an order's PAID/PROCESSING window, derived
 * the same way product-info.tsx computes a pre-purchase ETA: standard
 * shipping window + the longest productionDays across the order's items,
 * counted from the order's createdAt. Returns null when the status doesn't
 * qualify. In-stock-only orders (maxProductionDays 0) still get a date —
 * it's just the standard shipping window from the order's createdAt.
 */
export function estimateOrderArrival(
  status: OrderStatus,
  createdAt: string,
  items: OrderItem[],
): string | null {
  if (!ETA_ELIGIBLE_STATUSES.has(status)) return null

  const maxProductionDays = items.reduce(
    (longest, item) => Math.max(longest, item.product?.productionDays ?? 0),
    0,
  )

  return formatLatestDeliveryDate(maxProductionDays, STANDARD_SHIPPING, new Date(createdAt))
}
