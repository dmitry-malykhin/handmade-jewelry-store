import { StockType, type Prisma } from '@prisma/client'

export interface ReadyStockClaimResult {
  claimedProductIds: string[]
  // Ready-stock items whose piece was already taken by another paid order: the master
  // has to make them, so the order gets a note instead of being refused.
  itemTitlesToMake: string[]
}

// stock = 1 is one finished piece on the shelf, stock = 0 means "made on order", and a
// handmade product stays orderable either way. Only one paid order may take the finished
// piece; the conditional decrement settles concurrent payments for the same piece (#818).
export async function claimReadyStockForPaidOrder(
  transaction: Prisma.TransactionClient,
  orderId: string,
): Promise<ReadyStockClaimResult> {
  const orderItems = await transaction.orderItem.findMany({
    where: { orderId },
    select: {
      productId: true,
      quantity: true,
      product: { select: { title: true, stockType: true } },
    },
  })

  const claimResult: ReadyStockClaimResult = { claimedProductIds: [], itemTitlesToMake: [] }
  for (const orderItem of orderItems) {
    if (!orderItem.productId || !orderItem.product) continue

    const { count: claimedProductCount } = await transaction.product.updateMany({
      where: { id: orderItem.productId, stock: { gte: orderItem.quantity } },
      data: { stock: { decrement: orderItem.quantity } },
    })
    if (claimedProductCount > 0) {
      claimResult.claimedProductIds.push(orderItem.productId)
    } else if (orderItem.product.stockType !== StockType.MADE_TO_ORDER) {
      claimResult.itemTitlesToMake.push(orderItem.product.title)
    }
  }
  return claimResult
}

export function buildItemsToMakeNote(itemTitlesToMake: string[]): string | null {
  if (itemTitlesToMake.length === 0) return null
  return `No finished piece left in stock, make to order: ${itemTitlesToMake.join(', ')}`
}
