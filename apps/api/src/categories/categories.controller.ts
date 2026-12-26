import { Controller, Get } from '@nestjs/common'
import { CatalogCacheService } from '../cache/catalog-cache.service'
import { CategoriesService } from './categories.service'

@Controller('categories')
export class CategoriesController {
  constructor(
    private readonly categoriesService: CategoriesService,
    private readonly catalogCacheService: CatalogCacheService,
  ) {}

  @Get()
  findAll() {
    return this.catalogCacheService.getOrLoad('categories', 'all', () =>
      this.categoriesService.findAll(),
    )
  }
}
