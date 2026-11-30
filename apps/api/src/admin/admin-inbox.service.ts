import { Injectable } from '@nestjs/common'
import { OrderStatus, ProductStatus, ReviewStatus } from '@prisma/client'
import type { AdminInbox } from '@jewelry/shared'
import { PrismaService } from '../prisma/prisma.service'

const LOW_STOCK_THRESHOLD = 3

@Injectable()
export class AdminInboxService {
  constructor(private readonly prismaService: PrismaService) {}

  async getInbox(): Promise<AdminInbox> {
    const [
      newPaidOrdersCount,
      overdueProductionCount,
      pendingReviewsCount,
      lowStockCount,
      draftProductsCount,
    ] = await Promise.all([
      this.prismaService.order.count({ where: { status: OrderStatus.PAID } }),
      this.countOverdueProductionOrders(),
      this.prismaService.review.count({ where: { status: ReviewStatus.PENDING } }),
      this.prismaService.product.count({
        where: { status: ProductStatus.ACTIVE, stock: { lte: LOW_STOCK_THRESHOLD } },
      }),
      this.prismaService.product.count({ where: { status: ProductStatus.DRAFT } }),
    ])

    return {
      newPaidOrdersCount,
      overdueProductionCount,
      pendingReviewsCount,
      lowStockCount,
      draftProductsCount,
    }
  }

  // PROCESSING orders where every item's promised ship date
  // (createdAt + max productionDays across items) has passed. Prisma cannot
  // express the per-row date math inline, so we load the candidate set and
  // compute in JS — the PROCESSING cohort is bounded by the owner's throughput.
  private async countOverdueProductionOrders(): Promise<number> {
    const orders = await this.prismaService.order.findMany({
      where: { status: OrderStatus.PROCESSING },
      select: {
        createdAt: true,
        items: { select: { product: { select: { productionDays: true } } } },
      },
    })

    const now = Date.now()
    return orders.filter((order) => {
      const maxProductionDays = order.items.reduce(
        (longest, orderItem) => Math.max(longest, orderItem.product?.productionDays ?? 0),
        0,
      )
      if (maxProductionDays === 0) return false
      const deadlineMs = order.createdAt.getTime() + maxProductionDays * 86_400_000
      return deadlineMs < now
    }).length
  }
}
