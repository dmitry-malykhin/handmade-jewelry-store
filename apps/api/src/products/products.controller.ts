import {
  Body,
  Controller,
  Delete,
  Get,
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
import { CreateProductDto } from './dto/create-product.dto'
import { ProductQueryDto } from './dto/product-query.dto'
import { UpdateProductDto } from './dto/update-product.dto'
import { CatalogCacheService } from '../cache/catalog-cache.service'
import { ProductsService } from './products.service'
import { AuditAction } from '../admin-audit/audit-action.decorator'

@Controller('products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly catalogCacheService: CatalogCacheService,
  ) {}

  @Get()
  findAll(@Query() productQueryDto: ProductQueryDto) {
    return this.catalogCacheService.getOrLoad('products-list', productQueryDto, () =>
      this.productsService.findAll(productQueryDto),
    )
  }

  // Placed before :slug so the literal 'search' segment doesn't get captured
  // as a slug param.
  @Get('search')
  search(@Query('q') query?: string) {
    return this.productsService.searchProducts(query ?? '')
  }

  @Get(':slug')
  findOne(@Param('slug') productSlug: string) {
    return this.catalogCacheService.getOrLoad('product', productSlug, () =>
      this.productsService.findPublishedBySlug(productSlug),
    )
  }

  @AuditAction({ action: 'product.create', entityType: 'Product', keySource: { from: 'response' } })
  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  create(@Body() createProductDto: CreateProductDto) {
    return this.productsService.create(createProductDto)
  }

  @AuditAction({
    action: 'product.update',
    entityType: 'Product',
    keySource: { from: 'param', name: 'slug', lookupField: 'slug' },
  })
  @Patch(':slug')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  update(@Param('slug') productSlug: string, @Body() updateProductDto: UpdateProductDto) {
    return this.productsService.update(productSlug, updateProductDto)
  }

  @AuditAction({
    action: 'product.delete',
    entityType: 'Product',
    keySource: { from: 'param', name: 'slug', lookupField: 'slug' },
  })
  @Delete(':slug')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('slug') productSlug: string) {
    return this.productsService.remove(productSlug)
  }
}
