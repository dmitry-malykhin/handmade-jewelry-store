import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import { ORDERS_DAILY_THROTTLER } from '../common/rate-limit/api-throttlers'
import { Role, type User } from '@prisma/client'
import type { Request } from 'express'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { RolesGuard } from '../auth/guards/roles.guard'
import { CurrentUser } from '../common/decorators/current-user.decorator'
import { Roles } from '../common/decorators/roles.decorator'
import { AcceptOrderTermsDto } from './dto/accept-order-terms.dto'
import { CreateOrderDto } from './dto/create-order.dto'
import { OrderQueryDto } from './dto/order-query.dto'
import { UpdateOrderStatusDto } from './dto/update-order-status.dto'
import { OrdersService } from './orders.service'
import { AuditAction } from '../admin-audit/audit-action.decorator'

// The web client sends crypto.randomUUID(). Anything else is ignored rather than stored, so a
// short guessable key can never be used to look up an order (#821).
const IDEMPOTENCY_KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function normalizeIdempotencyKey(rawIdempotencyKey: string | undefined): string | null {
  const trimmedKey = rawIdempotencyKey?.trim() ?? ''
  return IDEMPOTENCY_KEY_PATTERN.test(trimmedKey) ? trimmedKey.toLowerCase() : null
}

@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  // The daily cap bounds discount-code guessing through checkout (#825). 50 leaves room
  // for shoppers behind one NAT who reopen the payment step, which creates an order.
  @Throttle({
    default: { limit: 10, ttl: 60_000 },
    [ORDERS_DAILY_THROTTLER]: { limit: 50, ttl: 86_400_000 },
  })
  @UseGuards(OptionalJwtAuthGuard)
  create(
    @Body() createOrderDto: CreateOrderDto,
    @CurrentUser() user: User | null,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const normalizedKey = normalizeIdempotencyKey(idempotencyKey)
    return this.ordersService.create(createOrderDto, user?.id ?? null, normalizedKey)
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  findAll(@Query() orderQueryDto: OrderQueryDto) {
    return this.ordersService.findAll(orderQueryDto)
  }

  @Get('my')
  @UseGuards(JwtAuthGuard)
  findMyOrders(@CurrentUser() user: User) {
    return this.ordersService.findUserOrders(user.id)
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  findOne(
    @Param('id') orderId: string,
    @CurrentUser() user: User | null,
    // Header preferred — query kept for Stripe redirect callback (return_url).
    @Headers('x-order-access-token') headerToken?: string,
    @Query('token') queryToken?: string,
  ) {
    return this.ordersService.findOneByIdForCaller(orderId, user, headerToken ?? queryToken ?? null)
  }

  @Post(':id/terms')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseGuards(OptionalJwtAuthGuard)
  acceptTerms(
    @Param('id') orderId: string,
    @Body() acceptOrderTermsDto: AcceptOrderTermsDto,
    @CurrentUser() user: User | null,
    @Req() request: Request,
    @Headers('x-order-access-token') headerToken?: string,
  ) {
    return this.ordersService.acceptTerms(orderId, acceptOrderTermsDto, user, headerToken ?? null, {
      ipAddress: request.ip ?? null,
      userAgent: request.headers['user-agent'] ?? null,
    })
  }

  @AuditAction({
    action: 'order.status_update',
    entityType: 'Order',
    keySource: { from: 'param', name: 'id' },
  })
  @Patch(':id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  updateStatus(@Param('id') orderId: string, @Body() updateOrderStatusDto: UpdateOrderStatusDto) {
    return this.ordersService.updateStatus(orderId, updateOrderStatusDto)
  }
}
