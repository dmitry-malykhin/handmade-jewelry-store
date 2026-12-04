import { describe, it, expect } from 'vitest'
import { estimateOrderArrival } from '../estimate-order-arrival'
import type { OrderItem } from '@/lib/api/orders'

function buildItem(productionDays: number | null): OrderItem {
  return {
    id: 'item-1',
    productId: 'prod-1',
    quantity: 1,
    price: 50,
    productSnapshot: { title: 'Ring', slug: 'ring' },
    product: productionDays === null ? null : { productionDays },
  }
}

describe('estimateOrderArrival (#526)', () => {
  it('returns null for statuses other than PAID/PROCESSING', () => {
    for (const status of ['PENDING', 'SHIPPED', 'DELIVERED', 'CANCELLED'] as const) {
      expect(estimateOrderArrival(status, '2026-01-01T00:00:00.000Z', [buildItem(5)])).toBeNull()
    }
  })

  it('returns a date string for PAID with an in-stock-only order (productionDays 0)', () => {
    const result = estimateOrderArrival('PAID', '2026-01-01T00:00:00.000Z', [buildItem(0)])
    expect(typeof result).toBe('string')
    expect(result).not.toBeNull()
  })

  it('returns a later date for PROCESSING with a longer production window', () => {
    const shortWindow = estimateOrderArrival('PROCESSING', '2026-01-01T00:00:00.000Z', [
      buildItem(2),
    ])
    const longWindow = estimateOrderArrival('PROCESSING', '2026-01-01T00:00:00.000Z', [
      buildItem(14),
    ])
    expect(new Date(longWindow as string).getTime()).toBeGreaterThan(
      new Date(shortWindow as string).getTime(),
    )
  })

  it('uses the longest productionDays across multiple items', () => {
    const multiItem = estimateOrderArrival('PAID', '2026-01-01T00:00:00.000Z', [
      buildItem(2),
      buildItem(10),
      buildItem(1),
    ])
    const singleLongest = estimateOrderArrival('PAID', '2026-01-01T00:00:00.000Z', [buildItem(10)])
    expect(multiItem).toBe(singleLongest)
  })

  it('treats a deleted product (product: null) as 0 productionDays', () => {
    const result = estimateOrderArrival('PAID', '2026-01-01T00:00:00.000Z', [buildItem(null)])
    expect(result).not.toBeNull()
  })
})
