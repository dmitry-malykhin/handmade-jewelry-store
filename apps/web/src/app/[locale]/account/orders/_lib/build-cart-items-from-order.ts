import type { CartItem } from '@jewelry/shared'
import type { OrderItem } from '@/lib/api/orders'

/**
 * Converts an order's line items back into cart items for the "Reorder"
 * action (#526). Price comes from the order snapshot (what the customer
 * actually paid), not a live product lookup — the product may have been
 * repriced or discontinued since. `productionDays` is intentionally omitted:
 * it isn't captured in productSnapshot, and the cart treats it as optional.
 */
export function buildCartItemsFromOrder(items: OrderItem[]): Array<Omit<CartItem, 'quantity'>> {
  return items.map((item) => ({
    productId: item.productId,
    slug: item.productSnapshot.slug,
    title: item.productSnapshot.title,
    price: item.price,
    image: item.productSnapshot.image ?? '',
  }))
}
