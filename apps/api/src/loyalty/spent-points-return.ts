import { LoyaltyTransactionType, OrderStatus, type Prisma } from '@prisma/client'

// Points are debited when the order is created, before payment. An order cancelled
// while still unpaid gives them back (#831); paid orders keep the redemption.
// Zeroing loyaltyPointsUsed behind a guard makes the return exactly-once even when
// the payment-failed webhook and an admin cancel race.
export async function returnSpentPointsForUnpaidCancel(
  transaction: Prisma.TransactionClient,
  cancelledOrder: { id: string; userId: string | null; previousStatus: OrderStatus },
): Promise<number> {
  if (cancelledOrder.previousStatus !== OrderStatus.PENDING) return 0
  if (!cancelledOrder.userId) return 0

  const orderWithSpentPoints = await transaction.order.findUnique({
    where: { id: cancelledOrder.id },
    select: { loyaltyPointsUsed: true },
  })
  const pointsToReturn = orderWithSpentPoints?.loyaltyPointsUsed ?? 0
  if (pointsToReturn <= 0) return 0

  const { count: claimedOrderCount } = await transaction.order.updateMany({
    where: { id: cancelledOrder.id, loyaltyPointsUsed: pointsToReturn },
    data: { loyaltyPointsUsed: 0 },
  })
  if (claimedOrderCount === 0) return 0

  await transaction.user.update({
    where: { id: cancelledOrder.userId },
    data: { loyaltyBalance: { increment: pointsToReturn } },
  })
  await transaction.loyaltyTransaction.create({
    data: {
      userId: cancelledOrder.userId,
      orderId: cancelledOrder.id,
      points: pointsToReturn,
      type: LoyaltyTransactionType.RETURNED,
      note: `Order ${cancelledOrder.id.slice(-8)} cancelled before payment`,
    },
  })
  return pointsToReturn
}
