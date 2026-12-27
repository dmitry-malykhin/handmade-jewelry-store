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
  UseGuards,
} from '@nestjs/common'
import { Role } from '@prisma/client'
import { Roles } from '../common/decorators/roles.decorator'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { RolesGuard } from '../auth/guards/roles.guard'
import { CategoriesService } from './categories.service'
import { CreateCategoryDto } from './dto/create-category.dto'
import { UpdateCategoryDto } from './dto/update-category.dto'
import { AuditAction } from '../admin-audit/audit-action.decorator'

@Controller('admin/categories')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class AdminCategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  findAll() {
    return this.categoriesService.findAll()
  }

  @Get(':id')
  findOne(@Param('id') categoryId: string) {
    return this.categoriesService.findOne(categoryId)
  }

  @AuditAction({
    action: 'category.create',
    entityType: 'Category',
    keySource: { from: 'response' },
  })
  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Body() createCategoryDto: CreateCategoryDto) {
    return this.categoriesService.create(createCategoryDto)
  }

  @AuditAction({
    action: 'category.update',
    entityType: 'Category',
    keySource: { from: 'param', name: 'id' },
  })
  @Patch(':id')
  update(@Param('id') categoryId: string, @Body() updateCategoryDto: UpdateCategoryDto) {
    return this.categoriesService.update(categoryId, updateCategoryDto)
  }

  @AuditAction({
    action: 'category.delete',
    entityType: 'Category',
    keySource: { from: 'param', name: 'id' },
  })
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') categoryId: string) {
    return this.categoriesService.remove(categoryId)
  }
}
