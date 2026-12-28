// @nestjs/schedule ships ESM that Jest does not transform; the decorator is irrelevant here.
jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
  CronExpression: { EVERY_HOUR: '0 * * * *' },
}))

import { CancelReason, OrderStatus } from '@prisma/client'
import {
  ABANDONED_ORDER_AGE_MS,
  ABANDONED_ORDER_BATCH_SIZE,
  AbandonedOrdersReaperService,
} from './abandoned-orders-reaper.service'

const NOW = new Date('2026-12-28T12:00:00.000Z')

function buildAbandonedOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: 'order-abandoned1',
    userId: 'user-1',
    discountCode: 'SPRING10',
    payment: { stripeId: 'pi_abandoned' },
    ...overrides,
  }
}

function buildReaper({
  abandonedOrders = [buildAbandonedOrder()],
  paymentIntentStatus = 'requires_payment_method',
  claimedOrderCount = 1,
  loyaltyPointsUsed = 0,
}: {
  abandonedOrders?: ReturnType<typeof buildAbandonedOrder>[]
  paymentIntentStatus?: string
  claimedOrderCount?: number
  loyaltyPointsUsed?: number
} = {}) {
  const mockTransaction = {
    order: {
      updateMany: jest.fn().mockResolvedValue({ count: claimedOrderCount }),
      findUnique: jest.fn().mockResolvedValue({ loyaltyPointsUsed }),
    },
    orderStatusHistory: { create: jest.fn() },
    discount: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    user: { update: jest.fn() },
    loyaltyTransaction: { create: jest.fn() },
  }
  const mockPrismaService = {
    order: { findMany: jest.fn().mockResolvedValue(abandonedOrders) },
    $transaction: jest.fn((callback: (transaction: typeof mockTransaction) => unknown) =>
      callback(mockTransaction),
    ),
  }
  const mockPaymentIntents = {
    retrieve: jest.fn().mockResolvedValue({ status: paymentIntentStatus }),
    cancel: jest.fn().mockResolvedValue({ status: 'canceled' }),
  }
  const mockStripeService = { client: { paymentIntents: mockPaymentIntents } }
  const reaper = new AbandonedOrdersReaperService(
    mockPrismaService as never,
    mockStripeService as never,
  )
  return { reaper, mockPrismaService, mockTransaction, mockPaymentIntents }
}

describe('AbandonedOrdersReaperService (#607)', () => {
  it('selects PENDING orders older than 24 hours, oldest first, in bounded batches', async () => {
    const { reaper, mockPrismaService } = buildReaper({ abandonedOrders: [] })

    await reaper.reapAbandonedOrders(NOW)

    expect(mockPrismaService.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: OrderStatus.PENDING,
          createdAt: { lt: new Date(NOW.getTime() - ABANDONED_ORDER_AGE_MS) },
        },
        orderBy: { createdAt: 'asc' },
        take: ABANDONED_ORDER_BATCH_SIZE,
      }),
    )
  })

  it('cancels the PaymentIntent, then the order, and frees the code and points', async () => {
    const { reaper, mockTransaction, mockPaymentIntents } = buildReaper({ loyaltyPointsUsed: 500 })

    const report = await reaper.reapAbandonedOrders(NOW)

    expect(report).toEqual({ ordersCancelled: 1, ordersSkipped: 0 })
    expect(mockPaymentIntents.cancel).toHaveBeenCalledWith('pi_abandoned', {
      cancellation_reason: 'abandoned',
    })
    expect(mockTransaction.order.updateMany).toHaveBeenCalledWith({
      where: { id: 'order-abandoned1', status: OrderStatus.PENDING },
      data: expect.objectContaining({
        status: OrderStatus.CANCELLED,
        cancelReason: CancelReason.PAYMENT_TIMEOUT,
      }),
    })
    expect(mockTransaction.orderStatusHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        fromStatus: OrderStatus.PENDING,
        toStatus: OrderStatus.CANCELLED,
        createdBy: 'system',
      }),
    })
    expect(mockTransaction.discount.updateMany).toHaveBeenCalledWith({
      where: { code: 'SPRING10', usageCount: { gt: 0 } },
      data: { usageCount: { decrement: 1 } },
    })
    expect(mockTransaction.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { loyaltyBalance: { increment: 500 } },
    })
  })

  it.each(['succeeded', 'processing', 'requires_capture'])(
    'leaves the order alone while the PaymentIntent is %s',
    async (paymentIntentStatus) => {
      const { reaper, mockTransaction, mockPaymentIntents } = buildReaper({ paymentIntentStatus })

      const report = await reaper.reapAbandonedOrders(NOW)

      expect(report).toEqual({ ordersCancelled: 0, ordersSkipped: 1 })
      expect(mockPaymentIntents.cancel).not.toHaveBeenCalled()
      expect(mockTransaction.order.updateMany).not.toHaveBeenCalled()
    },
  )

  it('cancels the order without calling Stripe again when the PaymentIntent is already canceled', async () => {
    const { reaper, mockPaymentIntents } = buildReaper({ paymentIntentStatus: 'canceled' })

    const report = await reaper.reapAbandonedOrders(NOW)

    expect(report.ordersCancelled).toBe(1)
    expect(mockPaymentIntents.cancel).not.toHaveBeenCalled()
  })

  it('skips the order and retries next run when Stripe is unreachable', async () => {
    const { reaper, mockTransaction, mockPaymentIntents } = buildReaper()
    mockPaymentIntents.retrieve.mockRejectedValueOnce(new Error('Stripe down'))

    const report = await reaper.reapAbandonedOrders(NOW)

    expect(report).toEqual({ ordersCancelled: 0, ordersSkipped: 1 })
    expect(mockTransaction.order.updateMany).not.toHaveBeenCalled()
  })

  it('cancels an order that never reached payment without touching Stripe', async () => {
    const { reaper, mockPaymentIntents } = buildReaper({
      abandonedOrders: [buildAbandonedOrder({ payment: null })],
    })

    const report = await reaper.reapAbandonedOrders(NOW)

    expect(report.ordersCancelled).toBe(1)
    expect(mockPaymentIntents.retrieve).not.toHaveBeenCalled()
  })

  it('does not release anything when the order moved on since it was read', async () => {
    const { reaper, mockTransaction } = buildReaper({ claimedOrderCount: 0 })

    const report = await reaper.reapAbandonedOrders(NOW)

    expect(report).toEqual({ ordersCancelled: 0, ordersSkipped: 1 })
    expect(mockTransaction.orderStatusHistory.create).not.toHaveBeenCalled()
    expect(mockTransaction.discount.updateMany).not.toHaveBeenCalled()
  })
})
