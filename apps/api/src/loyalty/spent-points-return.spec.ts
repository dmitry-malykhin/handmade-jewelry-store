import { LoyaltyTransactionType, OrderStatus } from '@prisma/client'
import { returnSpentPointsForUnpaidCancel } from './spent-points-return'

const ORDER_ID = 'order-1234abcd'

function buildLoyaltyTransaction({ loyaltyPointsUsed = 1000, claimedOrderCount = 1 } = {}) {
  return {
    order: {
      findUnique: jest.fn().mockResolvedValue({ loyaltyPointsUsed }),
      updateMany: jest.fn().mockResolvedValue({ count: claimedOrderCount }),
    },
    user: { update: jest.fn() },
    loyaltyTransaction: { create: jest.fn() },
  }
}

describe('returnSpentPointsForUnpaidCancel (#831)', () => {
  it('credits the spent points back and writes a RETURNED row', async () => {
    const transaction = buildLoyaltyTransaction()

    const returnedPoints = await returnSpentPointsForUnpaidCancel(transaction as never, {
      id: ORDER_ID,
      userId: 'user-1',
      previousStatus: OrderStatus.PENDING,
    })

    expect(returnedPoints).toBe(1000)
    expect(transaction.order.updateMany).toHaveBeenCalledWith({
      where: { id: ORDER_ID, loyaltyPointsUsed: 1000 },
      data: { loyaltyPointsUsed: 0 },
    })
    expect(transaction.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { loyaltyBalance: { increment: 1000 } },
    })
    expect(transaction.loyaltyTransaction.create).toHaveBeenCalledWith({
      data: {
        userId: 'user-1',
        orderId: ORDER_ID,
        points: 1000,
        type: LoyaltyTransactionType.RETURNED,
        note: 'Order 1234abcd cancelled before payment',
      },
    })
  })

  it('returns nothing when a concurrent cancel already claimed the points', async () => {
    const transaction = buildLoyaltyTransaction({ claimedOrderCount: 0 })

    const returnedPoints = await returnSpentPointsForUnpaidCancel(transaction as never, {
      id: ORDER_ID,
      userId: 'user-1',
      previousStatus: OrderStatus.PENDING,
    })

    expect(returnedPoints).toBe(0)
    expect(transaction.user.update).not.toHaveBeenCalled()
    expect(transaction.loyaltyTransaction.create).not.toHaveBeenCalled()
  })

  it('keeps the redemption for an order that was already paid', async () => {
    const transaction = buildLoyaltyTransaction()

    const returnedPoints = await returnSpentPointsForUnpaidCancel(transaction as never, {
      id: ORDER_ID,
      userId: 'user-1',
      previousStatus: OrderStatus.PAID,
    })

    expect(returnedPoints).toBe(0)
    expect(transaction.order.findUnique).not.toHaveBeenCalled()
  })

  it('skips guest orders', async () => {
    const transaction = buildLoyaltyTransaction()

    const returnedPoints = await returnSpentPointsForUnpaidCancel(transaction as never, {
      id: ORDER_ID,
      userId: null,
      previousStatus: OrderStatus.PENDING,
    })

    expect(returnedPoints).toBe(0)
    expect(transaction.order.findUnique).not.toHaveBeenCalled()
  })

  it('does nothing when the order spent no points', async () => {
    const transaction = buildLoyaltyTransaction({ loyaltyPointsUsed: 0 })

    const returnedPoints = await returnSpentPointsForUnpaidCancel(transaction as never, {
      id: ORDER_ID,
      userId: 'user-1',
      previousStatus: OrderStatus.PENDING,
    })

    expect(returnedPoints).toBe(0)
    expect(transaction.order.updateMany).not.toHaveBeenCalled()
  })
})
