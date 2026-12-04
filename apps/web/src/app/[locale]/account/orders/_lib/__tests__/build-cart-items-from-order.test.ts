import { describe, it, expect } from 'vitest'
import { buildCartItemsFromOrder } from '../build-cart-items-from-order'
import type { OrderItem } from '@/lib/api/orders'

describe('buildCartItemsFromOrder (#526)', () => {
  it('maps order items to cart items using the paid price, not a live lookup', () => {
    const items: OrderItem[] = [
      {
        id: 'item-1',
        productId: 'prod-1',
        quantity: 2,
        price: 49.99,
        productSnapshot: {
          title: 'Silver Ring',
          slug: 'silver-ring',
          image: 'https://cdn/ring.jpg',
        },
      },
    ]

    const cartItems = buildCartItemsFromOrder(items)

    expect(cartItems).toEqual([
      {
        productId: 'prod-1',
        slug: 'silver-ring',
        title: 'Silver Ring',
        price: 49.99,
        image: 'https://cdn/ring.jpg',
      },
    ])
  })

  it('falls back to an empty image string when the snapshot has none', () => {
    const items: OrderItem[] = [
      {
        id: 'item-1',
        productId: 'prod-1',
        quantity: 1,
        price: 10,
        productSnapshot: { title: 'Earrings', slug: 'earrings' },
      },
    ]

    const [cartItem] = buildCartItemsFromOrder(items)
    expect(cartItem?.image).toBe('')
  })

  it('preserves order across multiple items', () => {
    const items: OrderItem[] = [
      {
        id: 'a',
        productId: 'p1',
        quantity: 1,
        price: 10,
        productSnapshot: { title: 'A', slug: 'a' },
      },
      {
        id: 'b',
        productId: 'p2',
        quantity: 1,
        price: 20,
        productSnapshot: { title: 'B', slug: 'b' },
      },
    ]

    const cartItems = buildCartItemsFromOrder(items)
    expect(cartItems.map((item) => item.productId)).toEqual(['p1', 'p2'])
  })
})
