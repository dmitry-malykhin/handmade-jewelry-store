import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common'
import { Role } from '@prisma/client'
import { Roles } from '../common/decorators/roles.decorator'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { RolesGuard } from '../auth/guards/roles.guard'
import { AdminProductQueryDto } from './dto/admin-product-query.dto'
import { BulkProductsActionDto } from './dto/bulk-products-action.dto'
import { UpdateProductStatusDto } from './dto/update-product-status.dto'
import { UpdateStockDto } from './dto/update-stock.dto'
import { ProductsService } from './products.service'
import { AuditAction } from '../admin-audit/audit-action.decorator'

@Controller('admin/products')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class AdminProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  findAll(@Query() adminProductQueryDto: AdminProductQueryDto) {
    return this.productsService.findAllAdmin(adminProductQueryDto)
  }

  // Any status, drafts included: the edit form loads the product through here (#821).
  @Get('by-slug/:slug')
  findOneBySlug(@Param('slug') productSlug: string) {
    return this.productsService.findOneBySlug(productSlug)
  }

  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="products-export.csv"')
  exportCsv() {
    return this.productsService.exportToCsv()
  }

  // Bulk endpoint — placed before :id route so 'bulk' doesn't match :id
  @AuditAction({
    action: 'product.bulk_action',
    entityType: 'Product',
    keySource: { from: 'bodyIds', name: 'ids' },
  })
  @Patch('bulk')
  @HttpCode(HttpStatus.OK)
  bulkAction(@Body() bulkProductsActionDto: BulkProductsActionDto) {
    return this.productsService.bulkAction(bulkProductsActionDto)
  }

  @AuditAction({
    action: 'product.status_update',
    entityType: 'Product',
    keySource: { from: 'param', name: 'id' },
  })
  @Patch(':id/status')
  @HttpCode(HttpStatus.OK)
  updateStatus(
    @Param('id') productId: string,
    @Body() updateProductStatusDto: UpdateProductStatusDto,
  ) {
    return this.productsService.updateStatus(productId, updateProductStatusDto.status)
  }

  @AuditAction({
    action: 'product.stock_update',
    entityType: 'Product',
    keySource: { from: 'param', name: 'id' },
  })
  @Patch(':id/stock')
  @HttpCode(HttpStatus.OK)
  updateStock(@Param('id') productId: string, @Body() updateStockDto: UpdateStockDto) {
    return this.productsService.updateStock(productId, updateStockDto.stock)
  }
}
