import { OrderStatus, type Prisma } from '@prisma/client'

// usageCount is bumped when the order is created, before payment. An order cancelled
// while still unpaid gives its use back, otherwise unpaid checkouts could exhaust a
// limited code (#825). Paid orders keep the use even when refunded.
export async function releaseDiscountUsageForUnpaidCancel(
  transaction: Prisma.TransactionClient,
  cancelledOrder: { previousStatus: OrderStatus; discountCode: string | null },
): Promise<boolean> {
  if (cancelledOrder.previousStatus !== OrderStatus.PENDING) return false
  if (!cancelledOrder.discountCode) return false

  const { count: releasedDiscountCount } = await transaction.discount.updateMany({
    where: { code: cancelledOrder.discountCode, usageCount: { gt: 0 } },
    data: { usageCount: { decrement: 1 } },
  })
  return releasedDiscountCount > 0
}
