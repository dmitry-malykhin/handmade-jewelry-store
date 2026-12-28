import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { DEFAULT_SHIPPING_METHOD_ID, calculateShippingCostCents } from '@jewelry/shared'
import { OrderStatus, Prisma, ProductStatus, Role, type User } from '@prisma/client'
import { InputJsonValue } from '@prisma/client/runtime/library'
import { DiscountsService, type AppliedDiscount } from '../discounts/discounts.service'
import { LoyaltyService } from '../loyalty/loyalty.service'
import { PrismaService } from '../prisma/prisma.service'
import { AcceptOrderTermsDto } from './dto/accept-order-terms.dto'
import { CreateOrderDto } from './dto/create-order.dto'
import {
  CURRENT_PRIVACY_VERSION,
  CURRENT_REFUND_POLICY_VERSION,
  CURRENT_TERMS_VERSION,
} from './legal-versions'
import { issueOrderAccessToken } from './order-access-token'
import { buildProductSnapshot } from './product-snapshot'

export const INVALID_DISCOUNT_CODE_MESSAGE = 'Discount code is not valid for this order'

export interface AcceptTermsCallerContext {
  ipAddress: string | null
  userAgent: string | null
}

@Injectable()
export class OrdersCreateService {
  private readonly logger = new Logger(OrdersCreateService.name)

  constructor(
    private readonly prismaService: PrismaService,
    private readonly loyaltyService: LoyaltyService,
    private readonly discountsService: DiscountsService,
    private readonly jwtService: JwtService,
  ) {}

  // /discounts/validate is the rate-limited place to learn why a code fails. Here every
  // failure reads the same, so checkout cannot be used to tell unknown codes from
  // expired or exhausted ones (#825).
  private async applyDiscountWithoutRevealingWhy(
    transaction: Prisma.TransactionClient,
    discountCode: string,
    { subtotalCents }: { subtotalCents: number },
  ): Promise<AppliedDiscount> {
    try {
      return await this.discountsService.applyOnOrderCreate(transaction, {
        code: discountCode,
        subtotalCents,
      })
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw new BadRequestException(INVALID_DISCOUNT_CODE_MESSAGE)
      }
      throw error
    }
  }

  private issueOrderAccessToken(orderId: string): string {
    return issueOrderAccessToken(this.jwtService, orderId)
  }

  async create(
    createOrderDto: CreateOrderDto,
    callerUserId: string | null,
    idempotencyKey: string | null = null,
  ) {
    const {
      items,
      shippingAddress,
      guestEmail,
      subtotal,
      shippingCost,
      shippingMethod,
      total,
      loyaltyPointsToRedeem,
      discountCode,
      source,
      orderNote,
      isGiftWrapped,
      hideGiftPrices,
    } = createOrderDto
    // Trust only the JWT. A client-supplied userId in the body used to be
    // accepted here (see #391) — anyone could attach a guest order to any
    // other user's account.
    const userId = callerUserId

    // #543: fast path for client retries. The frontend generates one UUID
    // per submit attempt; a network retry carries the same header, so we
    // return the already-created order instead of charging twice.
    if (idempotencyKey) {
      const existing = await this.prismaService.order.findUnique({
        where: { idempotencyKey },
        include: { items: true, statusHistory: true },
      })
      if (existing) {
        // Ownership check: a stolen key must not leak someone else's order. For guests both
        // userIds are null, so the guest e-mail has to match as well (#821).
        const isSameCaller =
          (existing.userId ?? null) === (userId ?? null) &&
          (userId !== null ||
            (existing.guestEmail ?? '').toLowerCase() === (guestEmail ?? '').toLowerCase())
        if (!isSameCaller) {
          throw new ForbiddenException('Idempotency key belongs to a different order')
        }
        return { ...existing, accessToken: this.issueOrderAccessToken(existing.id) }
      }
    }

    // #533: never trust client-supplied money. Re-read every product price
    // from the DB and recompute subtotal/total — refuse the request if the
    // client's numbers disagree by more than a cent (rounding tolerance).
    const productsFromDb = await this.prismaService.product.findMany({
      where: { id: { in: items.map((orderItem) => orderItem.productId) } },
      select: {
        id: true,
        price: true,
        status: true,
        title: true,
        slug: true,
        sku: true,
        images: true,
      },
    })
    const productsById = new Map(productsFromDb.map((product) => [product.id, product]))

    let authoritativeSubtotalCents = 0
    const orderItemsToCreate: Prisma.OrderItemUncheckedCreateWithoutOrderInput[] = []
    for (const orderItem of items) {
      const productFromDb = productsById.get(orderItem.productId)
      if (!productFromDb) {
        throw new BadRequestException(`Product ${orderItem.productId} is unavailable`)
      }
      if (productFromDb.status !== ProductStatus.ACTIVE) {
        throw new BadRequestException(
          `Product ${orderItem.productId} is no longer available for purchase`,
        )
      }
      const dbPriceCents = Math.round(productFromDb.price.toNumber() * 100)
      const clientPriceCents = Math.round(orderItem.price * 100)
      if (Math.abs(dbPriceCents - clientPriceCents) > 1) {
        throw new BadRequestException(
          `Price mismatch for product ${orderItem.productId} — refresh the cart`,
        )
      }
      // DB price and DB product data win: the line must match what we charge, and the
      // snapshot is rendered in e-mails and the admin UI, so it never comes from the client (#762).
      orderItemsToCreate.push({
        productId: productFromDb.id,
        quantity: orderItem.quantity,
        price: productFromDb.price,
        productSnapshot: buildProductSnapshot(productFromDb) as unknown as InputJsonValue,
      })
      authoritativeSubtotalCents += dbPriceCents * orderItem.quantity
    }

    const authoritativeSubtotal = Number((authoritativeSubtotalCents / 100).toFixed(2))
    const clientSubtotalCents = Math.round(subtotal * 100)
    if (Math.abs(authoritativeSubtotalCents - clientSubtotalCents) > 1) {
      throw new BadRequestException('Subtotal mismatch — refresh the cart')
    }
    const shippingCostCents = calculateShippingCostCents(
      shippingMethod ?? DEFAULT_SHIPPING_METHOD_ID,
      authoritativeSubtotalCents,
    )
    if (
      shippingCost !== undefined &&
      Math.abs(Math.round(shippingCost * 100) - shippingCostCents) > 1
    ) {
      throw new BadRequestException('Shipping cost mismatch: refresh the cart')
    }
    const authoritativeTotalCents = authoritativeSubtotalCents + shippingCostCents
    const clientTotalCents = Math.round(total * 100)
    if (Math.abs(authoritativeTotalCents - clientTotalCents) > 1) {
      throw new BadRequestException('Total mismatch — refresh the cart')
    }
    // Re-verify the client's loyaltyPointsToRedeem against the real balance
    // and the per-order cap (50% of subtotal); recalculate `total` server-side.
    // #538: stay in integer cents end-to-end (1 point = 1 cent) — dollar-based
    // float subtraction here was the rounding-drift risk flagged for refunds.
    let pointsToRedeem = 0
    let adjustedTotalCents = authoritativeTotalCents
    if (userId && loyaltyPointsToRedeem && loyaltyPointsToRedeem > 0) {
      const { balance } = await this.loyaltyService.getBalance(userId)
      const maxRedeemable = Math.floor(authoritativeSubtotalCents * 0.5)
      pointsToRedeem = Math.min(loyaltyPointsToRedeem, balance, maxRedeemable)
      if (pointsToRedeem > 0) {
        adjustedTotalCents = Math.max(0, authoritativeTotalCents - pointsToRedeem)
      }
    }

    try {
      const order = await this.prismaService.$transaction(async (tx) => {
        // Discount applies before order.create so a rejected code aborts
        // the whole transaction — the counter bump and the row insert
        // succeed or fail together.
        let appliedDiscount: AppliedDiscount | null = null
        if (discountCode) {
          appliedDiscount = await this.applyDiscountWithoutRevealingWhy(tx, discountCode, {
            subtotalCents: authoritativeSubtotalCents,
          })
          adjustedTotalCents = Math.max(0, adjustedTotalCents - appliedDiscount.discountAmountCents)
        }

        // Dollars are needed only at the Prisma write boundary (Decimal(10,2)
        // columns) — every computation above stays in integer cents.
        const adjustedTotal = Number((adjustedTotalCents / 100).toFixed(2))

        const created = await tx.order.create({
          data: {
            userId: userId ?? null,
            guestEmail: guestEmail ?? null,
            idempotencyKey: idempotencyKey ?? null,
            subtotal: authoritativeSubtotal,
            shippingCost: shippingCostCents / 100,
            total: adjustedTotal,
            loyaltyPointsUsed: pointsToRedeem,
            discountCode: appliedDiscount?.code ?? null,
            discountAmountCents: appliedDiscount?.discountAmountCents ?? null,
            discountType: appliedDiscount?.type ?? null,
            shippingAddress: shippingAddress as unknown as InputJsonValue,
            orderNote: orderNote?.trim() ? orderNote.trim() : null,
            isGiftWrapped: isGiftWrapped ?? false,
            hideGiftPrices: hideGiftPrices ?? false,
            source: source ?? 'web',
            status: OrderStatus.PENDING,
            items: { create: orderItemsToCreate },
            statusHistory: {
              create: {
                fromStatus: null,
                toStatus: OrderStatus.PENDING,
                createdBy: userId ?? guestEmail ?? 'guest',
              },
            },
          },
          include: {
            items: true,
            statusHistory: true,
          },
        })

        if (pointsToRedeem > 0 && userId) {
          await this.loyaltyService.spendForCheckout(tx, {
            userId,
            orderId: created.id,
            points: pointsToRedeem,
          })
        }

        return created
      })

      return { ...order, accessToken: this.issueOrderAccessToken(order.id) }
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        // Concurrent submit with the same Idempotency-Key — the first request
        // won the unique insert; return that row instead of surfacing an error.
        if (error.code === 'P2002' && idempotencyKey) {
          const existing = await this.prismaService.order.findUnique({
            where: { idempotencyKey },
            include: { items: true, statusHistory: true },
          })
          if (existing) {
            return { ...existing, accessToken: this.issueOrderAccessToken(existing.id) }
          }
        }
        if (error.code === 'P2003') {
          const field = error.meta?.field_name ?? 'unknown field'
          this.logger.warn(`Order creation failed — foreign key constraint on ${field}`)
          throw new BadRequestException(
            `One or more items reference a product that does not exist (${field})`,
          )
        }
        if (error.code === 'P2025') {
          throw new BadRequestException('One or more referenced records do not exist')
        }
      }
      throw error
    }
  }

  // Records the buyer's acceptance of Terms/Privacy/Refund-Policy on their
  // Order. Called before stripe.confirmPayment so we hold the evidence
  // required by EU CRD Art. 8(2) and GDPR Art. 7(1) before any charge fires.
  // Idempotent: re-submitting for the same order is a no-op that returns the
  // existing row (buyer may retry payment after a decline).
  async acceptTerms(
    orderId: string,
    dto: AcceptOrderTermsDto,
    caller: User | null,
    orderAccessToken: string | null,
    context: AcceptTermsCallerContext,
  ) {
    if (
      dto.termsVersion !== CURRENT_TERMS_VERSION ||
      dto.privacyVersion !== CURRENT_PRIVACY_VERSION ||
      dto.refundPolicyVersion !== CURRENT_REFUND_POLICY_VERSION
    ) {
      throw new BadRequestException(
        'Legal policy versions have changed. Reload the page and re-accept the updated terms.',
      )
    }

    const order = await this.prismaService.order.findUnique({
      where: { id: orderId },
      select: { id: true, userId: true, terms: { select: { id: true } } },
    })
    if (!order) {
      throw new NotFoundException('Order not found')
    }

    this.authorizeOrderAccess(order.id, order.userId, caller, orderAccessToken)

    if (order.terms) {
      return this.prismaService.orderTerms.findUniqueOrThrow({ where: { orderId } })
    }

    return this.prismaService.orderTerms.create({
      data: {
        orderId,
        termsVersion: dto.termsVersion,
        privacyVersion: dto.privacyVersion,
        refundPolicyVersion: dto.refundPolicyVersion,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      },
    })
  }

  private authorizeOrderAccess(
    orderId: string,
    orderOwnerUserId: string | null,
    caller: User | null,
    orderAccessToken: string | null,
  ): void {
    if (caller) {
      if (caller.role === Role.ADMIN || orderOwnerUserId === caller.id) return
      throw new ForbiddenException('You do not have access to this order')
    }
    if (!orderAccessToken) {
      throw new UnauthorizedException('Authentication required to accept terms for this order')
    }
    let payload: { orderId?: string; purpose?: string }
    try {
      payload = this.jwtService.verify(orderAccessToken)
    } catch {
      throw new UnauthorizedException('Invalid or expired order access token')
    }
    if (payload.purpose !== 'order-access' || payload.orderId !== orderId) {
      throw new UnauthorizedException('Order access token does not match this order')
    }
  }
}
