import { OrderStatus } from '@prisma/client'
import { releaseDiscountUsageForUnpaidCancel } from './discount-usage-release'

function buildDiscountTransaction(releasedDiscountCount = 1) {
  return {
    discount: { updateMany: jest.fn().mockResolvedValue({ count: releasedDiscountCount }) },
  }
}

describe('releaseDiscountUsageForUnpaidCancel (#825)', () => {
  it('gives the use back when an unpaid order with a code is cancelled', async () => {
    const transaction = buildDiscountTransaction()

    const isReleased = await releaseDiscountUsageForUnpaidCancel(transaction as never, {
      previousStatus: OrderStatus.PENDING,
      discountCode: 'SPRING10',
    })

    expect(isReleased).toBe(true)
    expect(transaction.discount.updateMany).toHaveBeenCalledWith({
      where: { code: 'SPRING10', usageCount: { gt: 0 } },
      data: { usageCount: { decrement: 1 } },
    })
  })

  it('keeps the use for an order that was already paid', async () => {
    const transaction = buildDiscountTransaction()

    const isReleased = await releaseDiscountUsageForUnpaidCancel(transaction as never, {
      previousStatus: OrderStatus.PAID,
      discountCode: 'SPRING10',
    })

    expect(isReleased).toBe(false)
    expect(transaction.discount.updateMany).not.toHaveBeenCalled()
  })

  it('does nothing for an order without a code', async () => {
    const transaction = buildDiscountTransaction()

    await releaseDiscountUsageForUnpaidCancel(transaction as never, {
      previousStatus: OrderStatus.PENDING,
      discountCode: null,
    })

    expect(transaction.discount.updateMany).not.toHaveBeenCalled()
  })

  it('never takes the counter below zero', async () => {
    const transaction = buildDiscountTransaction(0)

    const isReleased = await releaseDiscountUsageForUnpaidCancel(transaction as never, {
      previousStatus: OrderStatus.PENDING,
      discountCode: 'SPRING10',
    })

    expect(isReleased).toBe(false)
  })
})
