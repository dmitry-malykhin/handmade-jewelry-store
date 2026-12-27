import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common'
import { Role } from '@prisma/client'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { RolesGuard } from '../auth/guards/roles.guard'
import { Roles } from '../common/decorators/roles.decorator'
import { BulkShipOrdersDto } from './dto/bulk-ship-orders.dto'
import { OrderExportQueryDto } from './dto/order-export-query.dto'
import { OrderQueryDto } from './dto/order-query.dto'
import { RefundOrderDto } from './dto/refund-order.dto'
import { RefundsQueryDto } from './dto/refunds-query.dto'
import { UpdateOrderStatusDto } from './dto/update-order-status.dto'
import { UpdateOrderTrackingDto } from './dto/update-order-tracking.dto'
import { UpdateProductionDto } from './dto/update-production.dto'
import { OrdersProductionService } from './orders-production.service'
import { OrdersRefundsService } from './orders-refunds.service'
import { OrdersService } from './orders.service'
import { AuditAction } from '../admin-audit/audit-action.decorator'

@Controller('admin/orders')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class AdminOrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly ordersRefundsService: OrdersRefundsService,
    private readonly ordersProductionService: OrdersProductionService,
  ) {}

  @Get()
  findAll(@Query() orderQueryDto: OrderQueryDto) {
    return this.ordersService.findAll(orderQueryDto)
  }

  // CSV export — placed before :id route so 'export' doesn't match :id
  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="orders-export.csv"')
  exportCsv(@Query() orderExportQueryDto: OrderExportQueryDto) {
    return this.ordersService.exportToCsv(orderExportQueryDto)
  }

  // Refunds list — placed before :id route so 'refunds' doesn't match :id
  @Get('refunds')
  findAllRefunds(@Query() refundsQueryDto: RefundsQueryDto) {
    return this.ordersRefundsService.findAllRefunds(refundsQueryDto)
  }

  // Production queue — placed before :id route so 'production' doesn't match :id
  @Get('production')
  findProductionQueue() {
    return this.ordersProductionService.findProductionQueue()
  }

  // Bulk ship — placed before :id route so 'bulk-ship' doesn't match :id
  @AuditAction({
    action: 'order.bulk_ship',
    entityType: 'Order',
    keySource: { from: 'bodyItems', name: 'items', field: 'orderId' },
  })
  @Patch('bulk-ship')
  @HttpCode(HttpStatus.OK)
  bulkShip(@Body() bulkShipOrdersDto: BulkShipOrdersDto) {
    return this.ordersService.bulkMarkShipped(bulkShipOrdersDto)
  }

  @Get(':id')
  findOne(@Param('id') orderId: string) {
    return this.ordersService.findOneById(orderId)
  }

  @AuditAction({
    action: 'order.status_update',
    entityType: 'Order',
    keySource: { from: 'param', name: 'id' },
  })
  @Patch(':id/status')
  @HttpCode(HttpStatus.OK)
  updateStatus(@Param('id') orderId: string, @Body() updateOrderStatusDto: UpdateOrderStatusDto) {
    return this.ordersService.updateStatus(orderId, updateOrderStatusDto)
  }

  @AuditAction({
    action: 'order.tracking_update',
    entityType: 'Order',
    keySource: { from: 'param', name: 'id' },
  })
  @Patch(':id/tracking')
  @HttpCode(HttpStatus.OK)
  updateTracking(
    @Param('id') orderId: string,
    @Body() updateOrderTrackingDto: UpdateOrderTrackingDto,
  ) {
    return this.ordersService.updateTracking(orderId, updateOrderTrackingDto)
  }

  @AuditAction({
    action: 'order.refund',
    entityType: 'Order',
    keySource: { from: 'param', name: 'id' },
  })
  @Post(':id/refund')
  @HttpCode(HttpStatus.OK)
  refund(@Param('id') orderId: string, @Body() refundOrderDto: RefundOrderDto) {
    return this.ordersRefundsService.refundOrder(orderId, refundOrderDto)
  }

  @AuditAction({
    action: 'order.production_update',
    entityType: 'Order',
    keySource: { from: 'param', name: 'id' },
  })
  @Patch(':id/production')
  @HttpCode(HttpStatus.OK)
  updateProduction(@Param('id') orderId: string, @Body() updateProductionDto: UpdateProductionDto) {
    return this.ordersProductionService.updateProduction(orderId, updateProductionDto)
  }
}
