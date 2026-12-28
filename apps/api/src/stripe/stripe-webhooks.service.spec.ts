import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import { Test, TestingModule } from '@nestjs/testing'
import { OrderStatus, PaymentStatus, StockType } from '@prisma/client'
import { Decimal } from '@prisma/client/runtime/library'
import type Stripe from 'stripe'

const mockSentrySetContext = jest.fn()
const mockSentryAddBreadcrumb = jest.fn()
jest.mock('@sentry/nestjs', () => ({
  setContext: (...args: unknown[]) => mockSentrySetContext(...args),
  addBreadcrumb: (...args: unknown[]) => mockSentryAddBreadcrumb(...args),
}))
import { AnalyticsService } from '../analytics/analytics.service'
import { EmailService } from '../email/email.service'
import { PrismaService } from '../prisma/prisma.service'
import { SlackNotifierService } from './slack-notifier.service'
import { StripeService } from './stripe.service'
import { StripeWebhooksService } from './stripe-webhooks.service'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

const ORDER_ID = 'order_test_123'
const PAYMENT_ID = 'payment_test_abc'
const STRIPE_INTENT_ID = 'pi_test_abc'
const STRIPE_CHARGE_ID = 'ch_test_xyz'

const buildMockPayment = (overrides: Record<string, unknown> = {}) => ({
  id: PAYMENT_ID,
  orderId: ORDER_ID,
  stripeId: STRIPE_INTENT_ID,
  status: PaymentStatus.PENDING,
  amount: new Decimal('49.98'),
  order: {
    id: ORDER_ID,
    status: OrderStatus.PENDING,
    guestEmail: 'guest@example.com',
  },
  ...overrides,
})

const buildMockFullOrder = () => ({
  id: ORDER_ID,
  guestEmail: 'guest@example.com',
  subtotal: new Decimal('99.98'),
  shippingCost: new Decimal('5.00'),
  total: new Decimal('104.98'),
  shippingAddress: {
    fullName: 'Jane Doe',
    addressLine1: '123 Main St',
    city: 'New York',
    postalCode: '10001',
    country: 'US',
  },
  items: [
    {
      id: 'item-1',
      quantity: 2,
      price: new Decimal('49.99'),
      productSnapshot: { title: 'Silver Ring' },
    },
  ],
})

const buildMockPaymentIntent = (overrides: Partial<Stripe.PaymentIntent> = {}) =>
  ({ id: STRIPE_INTENT_ID, ...overrides }) as Stripe.PaymentIntent

const buildMockCharge = (overrides: Partial<Stripe.Charge> = {}) =>
  ({
    id: STRIPE_CHARGE_ID,
    payment_intent: STRIPE_INTENT_ID,
    // amount and amount_refunded equal → full refund (default case)
    amount: 4998,
    amount_refunded: 4998,
    ...overrides,
  }) as unknown as Stripe.Charge

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/stripe')
  await $allureSubSuite('stripe-webhooks.service')
  await $allureSeverity('normal')
})

describe('StripeWebhooksService', () => {
  let stripeWebhooksService: StripeWebhooksService
  let mockPrismaService: {
    payment: { findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock }
    order: { findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock }
    user: { update: jest.Mock }
    loyaltyTransaction: { create: jest.Mock }
    orderItem: { findMany: jest.Mock }
    discount: { updateMany: jest.Mock }
    product: { updateMany: jest.Mock }
    $transaction: jest.Mock
  }
  let mockEmailService: {
    sendOrderConfirmation: jest.Mock
    sendRefundProcessed: jest.Mock
    sendDisputeAlert: jest.Mock
  }
  let mockAnalyticsService: {
    trackPaymentSucceeded: jest.Mock
    trackOrderCreated: jest.Mock
  }
  let mockSlackNotifierService: { sendDisputeAlert: jest.Mock }
  let mockStripeService: { client: { charges: { retrieve: jest.Mock } } }
  let mockConfigService: { get: jest.Mock }

  beforeEach(async () => {
    mockSentrySetContext.mockClear()
    mockSentryAddBreadcrumb.mockClear()
    mockPrismaService = {
      payment: {
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      order: {
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      user: { update: jest.fn() },
      loyaltyTransaction: { create: jest.fn() },
      orderItem: { findMany: jest.fn().mockResolvedValue([]) },
      discount: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      product: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      // Execute the callback directly so we can assert individual prisma calls
      $transaction: jest.fn((callback) => callback(mockPrismaService)),
    }
    mockEmailService = {
      sendOrderConfirmation: jest.fn(),
      sendRefundProcessed: jest.fn(),
      sendDisputeAlert: jest.fn(),
    }
    mockAnalyticsService = {
      trackPaymentSucceeded: jest.fn(),
      trackOrderCreated: jest.fn(),
    }
    mockSlackNotifierService = { sendDisputeAlert: jest.fn() }
    mockStripeService = { client: { charges: { retrieve: jest.fn() } } }
    mockConfigService = {
      get: jest.fn((key: string) => (key === 'FRONTEND_URL' ? 'https://shop.example' : undefined)),
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StripeWebhooksService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: EmailService, useValue: mockEmailService },
        { provide: AnalyticsService, useValue: mockAnalyticsService },
        { provide: SlackNotifierService, useValue: mockSlackNotifierService },
        { provide: StripeService, useValue: mockStripeService },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: JwtService, useValue: { sign: jest.fn().mockReturnValue('signed-token') } },
      ],
    }).compile()

    stripeWebhooksService = module.get<StripeWebhooksService>(StripeWebhooksService)
  })

  describe('handlePaymentIntentSucceeded', () => {
    it('updates payment to SUCCEEDED and order to PAID', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(buildMockPayment())

      await stripeWebhooksService.handlePaymentIntentSucceeded(buildMockPaymentIntent())

      expect(mockPrismaService.payment.updateMany).toHaveBeenCalledWith({
        where: { id: expect.any(String), status: { not: PaymentStatus.SUCCEEDED } },
        data: { status: PaymentStatus.SUCCEEDED },
      })
      expect(mockPrismaService.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: OrderStatus.PAID }),
        }),
      )
    })

    // #541: a throw further down this handler must land in Sentry with the
    // PaymentIntent id and amount already attached, not a bare stack trace.
    it('attaches the PaymentIntent id and amount to Sentry before processing', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(buildMockPayment())

      await stripeWebhooksService.handlePaymentIntentSucceeded(
        buildMockPaymentIntent({ amount: 4998 }),
      )

      expect(mockSentrySetContext).toHaveBeenCalledWith('stripeEvent', {
        eventType: 'payment_intent.succeeded',
        paymentIntentId: STRIPE_INTENT_ID,
        amountCents: 4998,
      })
      expect(mockSentryAddBreadcrumb).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'stripe.webhook' }),
      )
    })

    it('skips processing when payment is already SUCCEEDED (idempotency)', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({ status: PaymentStatus.SUCCEEDED }),
      )

      await stripeWebhooksService.handlePaymentIntentSucceeded(buildMockPaymentIntent())

      expect(mockPrismaService.$transaction).not.toHaveBeenCalled()
    })

    it('stops after the transaction when a concurrent delivery already marked the payment', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(buildMockPayment())
      mockPrismaService.payment.updateMany.mockResolvedValueOnce({ count: 0 })

      await stripeWebhooksService.handlePaymentIntentSucceeded(buildMockPaymentIntent())

      expect(mockPrismaService.order.update).not.toHaveBeenCalled()
      expect(mockPrismaService.product.updateMany).not.toHaveBeenCalled()
      expect(mockAnalyticsService.trackPaymentSucceeded).not.toHaveBeenCalled()
      expect(mockEmailService.sendOrderConfirmation).not.toHaveBeenCalled()
    })

    it('takes the finished piece off the shelf for the paid order (#818)', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(buildMockPayment())
      mockPrismaService.orderItem.findMany.mockResolvedValueOnce([
        {
          productId: 'product-ready',
          quantity: 1,
          product: { title: 'Moonstone ring', stockType: StockType.ONE_OF_A_KIND },
        },
      ])

      await stripeWebhooksService.handlePaymentIntentSucceeded(buildMockPaymentIntent())

      expect(mockPrismaService.product.updateMany).toHaveBeenCalledWith({
        where: { id: 'product-ready', stock: { gte: 1 } },
        data: { stock: { decrement: 1 } },
      })
      expect(mockPrismaService.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            statusHistory: {
              create: expect.objectContaining({
                note: expect.not.stringContaining('make to order'),
              }),
            },
          }),
        }),
      )
    })

    it('keeps the order and notes the piece to make when another buyer took the finished one', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(buildMockPayment())
      mockPrismaService.orderItem.findMany.mockResolvedValueOnce([
        {
          productId: 'product-sold',
          quantity: 1,
          product: { title: 'Moonstone ring', stockType: StockType.ONE_OF_A_KIND },
        },
      ])
      mockPrismaService.product.updateMany.mockResolvedValueOnce({ count: 0 })

      await stripeWebhooksService.handlePaymentIntentSucceeded(buildMockPaymentIntent())

      expect(mockPrismaService.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: OrderStatus.PAID,
            statusHistory: {
              create: expect.objectContaining({
                note: expect.stringContaining('make to order: Moonstone ring'),
              }),
            },
          }),
        }),
      )
    })

    it('skips when no payment record found for PaymentIntent', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(null)

      await stripeWebhooksService.handlePaymentIntentSucceeded(buildMockPaymentIntent())

      expect(mockPrismaService.$transaction).not.toHaveBeenCalled()
    })

    it('sends order confirmation email to guest after successful payment', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(buildMockPayment())
      mockPrismaService.order.findUnique.mockResolvedValueOnce(buildMockFullOrder())

      await stripeWebhooksService.handlePaymentIntentSucceeded(buildMockPaymentIntent())

      expect(mockEmailService.sendOrderConfirmation).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientEmail: 'guest@example.com',
          orderId: ORDER_ID,
        }),
      )
    })

    // PostHog server-side capture — webhook is the trusted source of revenue
    // events. Client `order_placed` can be lost, so this server event is the
    // source of truth in funnel analysis.
    it('captures payment_succeeded with guest email as distinct_id for guest orders', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(buildMockPayment())

      await stripeWebhooksService.handlePaymentIntentSucceeded(
        buildMockPaymentIntent({
          amount: 14998,
          payment_method_types: ['card'],
        } as Partial<Stripe.PaymentIntent>),
      )

      expect(mockAnalyticsService.trackPaymentSucceeded).toHaveBeenCalledWith('guest@example.com', {
        orderId: ORDER_ID,
        amountUsd: 149.98,
        paymentMethod: 'card',
      })
    })

    it('captures payment_succeeded with userId as distinct_id for registered orders', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({
          order: {
            id: ORDER_ID,
            status: OrderStatus.PENDING,
            userId: 'user-42',
            guestEmail: null,
          },
        }),
      )

      await stripeWebhooksService.handlePaymentIntentSucceeded(
        buildMockPaymentIntent({
          amount: 4998,
          payment_method_types: ['klarna'],
        } as Partial<Stripe.PaymentIntent>),
      )

      expect(mockAnalyticsService.trackPaymentSucceeded).toHaveBeenCalledWith(
        'user-42',
        expect.objectContaining({
          orderId: ORDER_ID,
          amountUsd: 49.98,
          paymentMethod: 'klarna',
        }),
      )
    })

    it('does not capture payment_succeeded on idempotent re-delivery', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({ status: PaymentStatus.SUCCEEDED }),
      )

      await stripeWebhooksService.handlePaymentIntentSucceeded(buildMockPaymentIntent())

      expect(mockAnalyticsService.trackPaymentSucceeded).not.toHaveBeenCalled()
    })
  })

  describe('handlePaymentIntentFailed', () => {
    it('updates payment to FAILED and order to CANCELLED', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(buildMockPayment())

      await stripeWebhooksService.handlePaymentIntentFailed(buildMockPaymentIntent())

      expect(mockPrismaService.payment.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: PaymentStatus.FAILED } }),
      )
      expect(mockPrismaService.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: OrderStatus.CANCELLED,
            cancelReason: 'PAYMENT_FAILED',
          }),
        }),
      )
    })

    it('gives the discount use back when the unpaid order is cancelled (#825)', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({
          order: { id: ORDER_ID, status: OrderStatus.PENDING, discountCode: 'SPRING10' },
        }),
      )

      await stripeWebhooksService.handlePaymentIntentFailed(buildMockPaymentIntent())

      expect(mockPrismaService.discount.updateMany).toHaveBeenCalledWith({
        where: { code: 'SPRING10', usageCount: { gt: 0 } },
        data: { usageCount: { decrement: 1 } },
      })
    })

    it('returns the loyalty points the unpaid order spent (#831)', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({
          order: { id: ORDER_ID, status: OrderStatus.PENDING, userId: 'user-loyal' },
        }),
      )
      mockPrismaService.order.findUnique.mockResolvedValueOnce({ loyaltyPointsUsed: 1000 })

      await stripeWebhooksService.handlePaymentIntentFailed(buildMockPaymentIntent())

      expect(mockPrismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user-loyal' },
        data: { loyaltyBalance: { increment: 1000 } },
      })
      expect(mockPrismaService.loyaltyTransaction.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ points: 1000, type: 'RETURNED', orderId: ORDER_ID }),
      })
    })

    // #541
    it('attaches the PaymentIntent id and amount to Sentry before processing', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(buildMockPayment())

      await stripeWebhooksService.handlePaymentIntentFailed(
        buildMockPaymentIntent({ amount: 4998 }),
      )

      expect(mockSentrySetContext).toHaveBeenCalledWith('stripeEvent', {
        eventType: 'payment_intent.payment_failed',
        paymentIntentId: STRIPE_INTENT_ID,
        amountCents: 4998,
      })
    })

    it('skips processing when payment is already FAILED (idempotency)', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({ status: PaymentStatus.FAILED }),
      )

      await stripeWebhooksService.handlePaymentIntentFailed(buildMockPaymentIntent())

      expect(mockPrismaService.$transaction).not.toHaveBeenCalled()
    })
  })

  describe('handleChargeRefunded', () => {
    it('updates payment to REFUNDED and order to REFUNDED with refund amount', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({ order: { id: ORDER_ID, status: OrderStatus.DELIVERED } }),
      )

      await stripeWebhooksService.handleChargeRefunded(buildMockCharge())

      expect(mockPrismaService.payment.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: PaymentStatus.REFUNDED } }),
      )
      expect(mockPrismaService.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: OrderStatus.REFUNDED,
            // amount_refunded 4998 cents → $49.98
            refundAmount: 49.98,
          }),
        }),
      )
    })

    // #541
    it('attaches the charge id and refunded amount to Sentry before processing', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({ order: { id: ORDER_ID, status: OrderStatus.DELIVERED } }),
      )

      await stripeWebhooksService.handleChargeRefunded(buildMockCharge())

      expect(mockSentrySetContext).toHaveBeenCalledWith('stripeEvent', {
        eventType: 'charge.refunded',
        chargeId: STRIPE_CHARGE_ID,
        amountCents: 4998,
      })
    })

    it('skips when charge has no payment_intent', async () => {
      await stripeWebhooksService.handleChargeRefunded(buildMockCharge({ payment_intent: null }))

      expect(mockPrismaService.payment.findUnique).not.toHaveBeenCalled()
    })

    it('skips processing when payment is already REFUNDED (idempotency)', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({ status: PaymentStatus.REFUNDED }),
      )

      await stripeWebhooksService.handleChargeRefunded(buildMockCharge())

      expect(mockPrismaService.$transaction).not.toHaveBeenCalled()
    })

    it('sends refund processed email to guest after charge is refunded', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({
          order: { id: ORDER_ID, status: OrderStatus.DELIVERED, guestEmail: 'guest@example.com' },
        }),
      )

      await stripeWebhooksService.handleChargeRefunded(buildMockCharge())

      expect(mockEmailService.sendRefundProcessed).toHaveBeenCalledWith({
        recipientEmail: 'guest@example.com',
        orderId: ORDER_ID,
        refundAmount: 49.98,
      })
    })

    // Partial refund detection: when charge.amount_refunded < charge.amount,
    // the order must transition to PARTIALLY_REFUNDED, not REFUNDED.
    it('sets PARTIALLY_REFUNDED when amount_refunded < charge.amount', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({ order: { id: ORDER_ID, status: OrderStatus.DELIVERED } }),
      )

      await stripeWebhooksService.handleChargeRefunded(
        buildMockCharge({ amount: 4998, amount_refunded: 2000 } as Partial<Stripe.Charge>),
      )

      expect(mockPrismaService.payment.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: PaymentStatus.PARTIALLY_REFUNDED } }),
      )
      expect(mockPrismaService.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: OrderStatus.PARTIALLY_REFUNDED,
            refundAmount: 20,
          }),
        }),
      )
    })

    it('skips when payment already PARTIALLY_REFUNDED and webhook reports same partial', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({ status: PaymentStatus.PARTIALLY_REFUNDED }),
      )

      await stripeWebhooksService.handleChargeRefunded(
        buildMockCharge({ amount: 4998, amount_refunded: 2000 } as Partial<Stripe.Charge>),
      )

      expect(mockPrismaService.$transaction).not.toHaveBeenCalled()
    })

    // Stripe may deliver payment_intent either as an id string or an expanded
    // object depending on the API configuration — the handler must accept both.
    it('resolves the payment when payment_intent arrives as an expanded object', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({ order: { id: ORDER_ID, status: OrderStatus.DELIVERED } }),
      )

      await stripeWebhooksService.handleChargeRefunded(
        buildMockCharge({
          payment_intent: { id: STRIPE_INTENT_ID } as Stripe.PaymentIntent,
        }),
      )

      expect(mockPrismaService.payment.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { stripeId: STRIPE_INTENT_ID } }),
      )
      expect(mockPrismaService.order.update).toHaveBeenCalled()
    })

    it('records an OrderStatusHistory entry with the from/to status and Stripe charge note', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({ order: { id: ORDER_ID, status: OrderStatus.DELIVERED } }),
      )

      await stripeWebhooksService.handleChargeRefunded(buildMockCharge())

      expect(mockPrismaService.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            statusHistory: {
              create: {
                fromStatus: OrderStatus.DELIVERED,
                toStatus: OrderStatus.REFUNDED,
                note: `Stripe charge ${STRIPE_CHARGE_ID} refunded — $49.98`,
                createdBy: 'system',
              },
            },
          }),
        }),
      )
    })

    it('does not send a refund email when the order has no guest email (registered user)', async () => {
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({
          order: { id: ORDER_ID, status: OrderStatus.DELIVERED, guestEmail: null },
        }),
      )

      await stripeWebhooksService.handleChargeRefunded(buildMockCharge())

      expect(mockEmailService.sendRefundProcessed).not.toHaveBeenCalled()
    })
  })

  describe('handleChargeDisputeCreated', () => {
    const buildMockDispute = (overrides: Partial<Stripe.Dispute> = {}) =>
      ({
        id: 'dp_test_123',
        charge: STRIPE_CHARGE_ID,
        amount: 4998,
        reason: 'fraudulent',
        ...overrides,
      }) as Stripe.Dispute

    it('transitions the order to ON_HOLD and records the history entry', async () => {
      mockStripeService.client.charges.retrieve.mockResolvedValueOnce({
        id: STRIPE_CHARGE_ID,
        payment_intent: STRIPE_INTENT_ID,
      })
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({ order: { id: ORDER_ID, status: OrderStatus.PAID } }),
      )

      await stripeWebhooksService.handleChargeDisputeCreated(buildMockDispute())

      expect(mockPrismaService.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: ORDER_ID },
          data: expect.objectContaining({
            status: OrderStatus.ON_HOLD,
            statusHistory: expect.objectContaining({
              create: expect.objectContaining({
                fromStatus: OrderStatus.PAID,
                toStatus: OrderStatus.ON_HOLD,
                createdBy: 'stripe-webhook',
              }),
            }),
          }),
        }),
      )
    })

    // #541
    it('attaches the dispute charge id and amount to Sentry before processing', async () => {
      mockStripeService.client.charges.retrieve.mockResolvedValueOnce({
        id: STRIPE_CHARGE_ID,
        payment_intent: STRIPE_INTENT_ID,
      })
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({ order: { id: ORDER_ID, status: OrderStatus.PAID } }),
      )

      await stripeWebhooksService.handleChargeDisputeCreated(buildMockDispute())

      expect(mockSentrySetContext).toHaveBeenCalledWith('stripeEvent', {
        eventType: 'charge.dispute.created',
        chargeId: STRIPE_CHARGE_ID,
        amountCents: 4998,
      })
    })

    it('fires both Slack + email alerts with the dispute payload', async () => {
      mockStripeService.client.charges.retrieve.mockResolvedValueOnce({
        id: STRIPE_CHARGE_ID,
        payment_intent: STRIPE_INTENT_ID,
      })
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({ order: { id: ORDER_ID, status: OrderStatus.PAID } }),
      )

      await stripeWebhooksService.handleChargeDisputeCreated(buildMockDispute())

      const expectedPayload = {
        disputeId: 'dp_test_123',
        chargeId: STRIPE_CHARGE_ID,
        orderId: ORDER_ID,
        amountUsd: 49.98,
        reason: 'fraudulent',
        adminUrl: `https://shop.example/admin/orders/${ORDER_ID}`,
      }
      expect(mockSlackNotifierService.sendDisputeAlert).toHaveBeenCalledWith(expectedPayload)
      expect(mockEmailService.sendDisputeAlert).toHaveBeenCalledWith(expectedPayload)
    })

    it('still emails admin when Slack notification throws (Slack outage tolerance)', async () => {
      mockStripeService.client.charges.retrieve.mockResolvedValueOnce({
        id: STRIPE_CHARGE_ID,
        payment_intent: STRIPE_INTENT_ID,
      })
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({ order: { id: ORDER_ID, status: OrderStatus.PAID } }),
      )
      mockSlackNotifierService.sendDisputeAlert.mockRejectedValueOnce(new Error('Slack 503'))

      await stripeWebhooksService.handleChargeDisputeCreated(buildMockDispute())

      expect(mockEmailService.sendDisputeAlert).toHaveBeenCalled()
    })

    it('skips ON_HOLD transition when order is already in a terminal state (REFUNDED)', async () => {
      mockStripeService.client.charges.retrieve.mockResolvedValueOnce({
        id: STRIPE_CHARGE_ID,
        payment_intent: STRIPE_INTENT_ID,
      })
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(
        buildMockPayment({ order: { id: ORDER_ID, status: OrderStatus.REFUNDED } }),
      )

      await stripeWebhooksService.handleChargeDisputeCreated(buildMockDispute())

      // Guard against writing an invalid state transition — alerts still fire so admin
      // sees the flag, but the order stays in its terminal state.
      expect(mockPrismaService.order.update).not.toHaveBeenCalled()
      expect(mockEmailService.sendDisputeAlert).toHaveBeenCalled()
    })

    it('skips silently when no Payment row matches the charge (unknown intent)', async () => {
      mockStripeService.client.charges.retrieve.mockResolvedValueOnce({
        id: STRIPE_CHARGE_ID,
        payment_intent: STRIPE_INTENT_ID,
      })
      mockPrismaService.payment.findUnique.mockResolvedValueOnce(null)

      await stripeWebhooksService.handleChargeDisputeCreated(buildMockDispute())

      expect(mockPrismaService.order.update).not.toHaveBeenCalled()
      expect(mockEmailService.sendDisputeAlert).not.toHaveBeenCalled()
      expect(mockSlackNotifierService.sendDisputeAlert).not.toHaveBeenCalled()
    })
  })
})
