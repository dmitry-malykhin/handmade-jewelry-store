import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { CancelReason, OrderStatus } from '@prisma/client'
import * as Sentry from '@sentry/nestjs'
import type Stripe from 'stripe'
import { releaseDiscountUsageForUnpaidCancel } from '../discounts/discount-usage-release'
import { returnSpentPointsForUnpaidCancel } from '../loyalty/spent-points-return'
import { PrismaService } from '../prisma/prisma.service'
import { StripeService } from '../stripe/stripe.service'

// Longer than any 3DS / bank-redirect round trip, short enough that an unpaid order
// cannot sit on a limited discount code or spent loyalty points for days (#607).
export const ABANDONED_ORDER_AGE_MS = 24 * 60 * 60 * 1000
// One hourly run handles this many; the rest wait for the next run.
export const ABANDONED_ORDER_BATCH_SIZE = 100

// Money is already on its way: leave the order for the payment webhook.
const PAYMENT_INTENT_STATUSES_IN_FLIGHT = new Set<Stripe.PaymentIntent.Status>([
  'succeeded',
  'processing',
  'requires_capture',
])

export interface AbandonedOrdersReapReport {
  ordersCancelled: number
  ordersSkipped: number
}

type AbandonedOrderOutcome = 'cancelled' | 'skipped'

@Injectable()
export class AbandonedOrdersReaperService {
  private readonly logger = new Logger(AbandonedOrdersReaperService.name)

  constructor(
    private readonly prismaService: PrismaService,
    private readonly stripeService: StripeService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async runHourlyReap(): Promise<AbandonedOrdersReapReport> {
    const report = await this.reapAbandonedOrders()
    this.logger.log(
      `abandoned-orders cron: cancelled=${report.ordersCancelled} skipped=${report.ordersSkipped}`,
    )
    Sentry.addBreadcrumb({
      category: 'orders',
      level: 'info',
      message: 'orders.abandoned-reap',
      data: { ...report },
    })
    return report
  }

  async reapAbandonedOrders(now: Date = new Date()): Promise<AbandonedOrdersReapReport> {
    const abandonedOrders = await this.prismaService.order.findMany({
      where: {
        status: OrderStatus.PENDING,
        createdAt: { lt: new Date(now.getTime() - ABANDONED_ORDER_AGE_MS) },
      },
      select: {
        id: true,
        userId: true,
        discountCode: true,
        payment: { select: { stripeId: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: ABANDONED_ORDER_BATCH_SIZE,
    })

    const report: AbandonedOrdersReapReport = { ordersCancelled: 0, ordersSkipped: 0 }
    for (const abandonedOrder of abandonedOrders) {
      const outcome = await this.reapAbandonedOrder(abandonedOrder)
      if (outcome === 'cancelled') report.ordersCancelled += 1
      else report.ordersSkipped += 1
    }
    return report
  }

  private async reapAbandonedOrder(abandonedOrder: {
    id: string
    userId: string | null
    discountCode: string | null
    payment: { stripeId: string } | null
  }): Promise<AbandonedOrderOutcome> {
    const paymentIntentId = abandonedOrder.payment?.stripeId
    if (paymentIntentId) {
      const isPaymentIntentClosed = await this.cancelPaymentIntentUnlessInFlight(
        abandonedOrder.id,
        paymentIntentId,
      )
      if (!isPaymentIntentClosed) return 'skipped'
    }

    const isOrderCancelled = await this.prismaService.$transaction(async (transaction) => {
      // Guarded on PENDING: a payment webhook or a second API instance running the
      // same cron may have moved the order since it was read.
      const { count: claimedOrderCount } = await transaction.order.updateMany({
        where: { id: abandonedOrder.id, status: OrderStatus.PENDING },
        data: {
          status: OrderStatus.CANCELLED,
          cancelledAt: new Date(),
          cancelReason: CancelReason.PAYMENT_TIMEOUT,
        },
      })
      if (claimedOrderCount === 0) return false

      await transaction.orderStatusHistory.create({
        data: {
          orderId: abandonedOrder.id,
          fromStatus: OrderStatus.PENDING,
          toStatus: OrderStatus.CANCELLED,
          note: 'Not paid within 24 hours',
          createdBy: 'system',
        },
      })
      await releaseDiscountUsageForUnpaidCancel(transaction, {
        previousStatus: OrderStatus.PENDING,
        discountCode: abandonedOrder.discountCode,
      })
      await returnSpentPointsForUnpaidCancel(transaction, {
        id: abandonedOrder.id,
        userId: abandonedOrder.userId,
        previousStatus: OrderStatus.PENDING,
      })
      return true
    })

    if (isOrderCancelled) {
      this.logger.log(`Cancelled abandoned order ${abandonedOrder.id} (PAYMENT_TIMEOUT)`)
    }
    return isOrderCancelled ? 'cancelled' : 'skipped'
  }

  // Cancelling the PaymentIntent first means a late confirmation cannot charge the
  // buyer for an order we have already cancelled.
  private async cancelPaymentIntentUnlessInFlight(
    orderId: string,
    paymentIntentId: string,
  ): Promise<boolean> {
    try {
      const paymentIntent = await this.stripeService.client.paymentIntents.retrieve(paymentIntentId)
      if (paymentIntent.status === 'canceled') return true
      if (PAYMENT_INTENT_STATUSES_IN_FLIGHT.has(paymentIntent.status)) {
        this.logger.warn(
          `Order ${orderId} is PENDING but PaymentIntent ${paymentIntentId} is ${paymentIntent.status}; left for the webhook`,
        )
        return false
      }
      await this.stripeService.client.paymentIntents.cancel(paymentIntentId, {
        cancellation_reason: 'abandoned',
      })
      return true
    } catch (error) {
      this.logger.warn(
        `Could not cancel PaymentIntent ${paymentIntentId} for order ${orderId}; retrying next run: ${
          error instanceof Error ? error.message : String(error)
        }`,
      )
      return false
    }
  }
}
