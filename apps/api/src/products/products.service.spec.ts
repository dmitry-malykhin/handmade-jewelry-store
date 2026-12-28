import { CatalogCacheService } from '../cache/catalog-cache.service'
import { createPassThroughCatalogCacheProvider } from '../cache/testing/pass-through-catalog-cache'
import { NotFoundException } from '@nestjs/common'
import { Test, TestingModule } from '@nestjs/testing'
import { ProductStatus } from '@prisma/client'
import { Decimal } from '@prisma/client/runtime/library'
import { PrismaService } from '../prisma/prisma.service'
import { BulkProductAction } from './dto/bulk-products-action.dto'
import { BackInStockService } from '../wishlist/back-in-stock.service'
import { AdminProductQueryDto } from './dto/admin-product-query.dto'
import { CreateProductDto } from './dto/create-product.dto'
import { ProductQueryDto, ProductSortField, SortOrder } from './dto/product-query.dto'
import { UpdateProductDto } from './dto/update-product.dto'
import { ProductsService } from './products.service'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

const mockProduct = {
  id: 'prod-1',
  slug: 'silver-ring',
  title: 'Silver Ring',
  description: 'A nice ring',
  price: 68.0,
  stock: 5,
  images: [],
  sku: 'RING-001',
  weight: 4.2,
  material: 'Sterling Silver',
  avgRating: 0,
  reviewCount: 0,
  stockType: 'IN_STOCK',
  productionDays: 0,
  lengthCm: null,
  widthCm: 0.6,
  heightCm: 1.2,
  diameterCm: null,
  weightGrams: 4.2,
  beadSizeMm: null,
  categoryId: 'cat-1',
  category: { name: 'Rings', slug: 'rings' },
  createdAt: new Date(),
  updatedAt: new Date(),
}

const mockPrismaService = {
  product: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    delete: jest.fn(),
    deleteMany: jest.fn(),
    count: jest.fn(),
  },
  orderItem: {
    count: jest.fn().mockResolvedValue(0),
    findMany: jest.fn().mockResolvedValue([]),
  },
}

const mockBackInStockService = { notifyForProduct: jest.fn() }

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/products')
  await $allureSubSuite('products.service')
  await $allureSeverity('normal')
})

describe('ProductsService', () => {
  let productsService: ProductsService
  let catalogCacheService: { invalidateCatalog: jest.Mock }

  beforeEach(async () => {
    mockBackInStockService.notifyForProduct.mockReset()

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        createPassThroughCatalogCacheProvider(),
        ProductsService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: BackInStockService, useValue: mockBackInStockService },
      ],
    }).compile()

    productsService = module.get<ProductsService>(ProductsService)
    catalogCacheService = module.get(CatalogCacheService)
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  describe('findAll', () => {
    it('returns paginated products with meta', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([mockProduct])
      mockPrismaService.product.count.mockResolvedValue(1)

      const productQueryDto: ProductQueryDto = { page: 1, limit: 20 }
      const result = await productsService.findAll(productQueryDto)

      expect(result.data).toHaveLength(1)
      expect(result.meta).toEqual({
        totalCount: 1,
        page: 1,
        limit: 20,
        totalPages: 1,
      })
    })

    it('filters by categorySlug when provided', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([mockProduct])
      mockPrismaService.product.count.mockResolvedValue(1)

      await productsService.findAll({ categorySlug: 'rings', page: 1, limit: 20 })

      const findManyCall = mockPrismaService.product.findMany.mock.calls[0][0]
      expect(findManyCall.where).toMatchObject({ category: { slug: 'rings' } })
    })

    it('applies case-insensitive search across title and description', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([])
      mockPrismaService.product.count.mockResolvedValue(0)

      await productsService.findAll({ search: 'moonstone', page: 1, limit: 20 })

      const findManyCall = mockPrismaService.product.findMany.mock.calls[0][0]
      expect(findManyCall.where.OR).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ title: { contains: 'moonstone', mode: 'insensitive' } }),
          expect.objectContaining({
            description: { contains: 'moonstone', mode: 'insensitive' },
          }),
        ]),
      )
    })

    it('calculates correct skip offset for pagination', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([])
      mockPrismaService.product.count.mockResolvedValue(0)

      await productsService.findAll({ page: 3, limit: 10 })

      const findManyCall = mockPrismaService.product.findMany.mock.calls[0][0]
      expect(findManyCall.skip).toBe(20) // (3 - 1) * 10
      expect(findManyCall.take).toBe(10)
    })

    it('filters by price range when minPrice and maxPrice are provided', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([])
      mockPrismaService.product.count.mockResolvedValue(0)

      await productsService.findAll({ minPrice: 20, maxPrice: 80, page: 1, limit: 20 })

      const findManyCall = mockPrismaService.product.findMany.mock.calls[0][0]
      expect(findManyCall.where.price).toEqual({ gte: 20, lte: 80 })
    })

    it('filters by minPrice only when maxPrice is omitted', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([])
      mockPrismaService.product.count.mockResolvedValue(0)

      await productsService.findAll({ minPrice: 50, page: 1, limit: 20 })

      const findManyCall = mockPrismaService.product.findMany.mock.calls[0][0]
      expect(findManyCall.where.price).toEqual({ gte: 50 })
      expect(findManyCall.where.price.lte).toBeUndefined()
    })

    it('filters by material case-insensitively', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([])
      mockPrismaService.product.count.mockResolvedValue(0)

      await productsService.findAll({ material: 'silver', page: 1, limit: 20 })

      const findManyCall = mockPrismaService.product.findMany.mock.calls[0][0]
      expect(findManyCall.where.material).toEqual({ contains: 'silver', mode: 'insensitive' })
    })

    it('sorts by price ascending when sortBy and sortOrder are specified', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([])
      mockPrismaService.product.count.mockResolvedValue(0)

      await productsService.findAll({
        sortBy: ProductSortField.PRICE,
        sortOrder: SortOrder.ASC,
        page: 1,
        limit: 20,
      })

      const findManyCall = mockPrismaService.product.findMany.mock.calls[0][0]
      expect(findManyCall.orderBy).toEqual({ price: 'asc' })
    })

    it('defaults to sorting by createdAt descending', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([])
      mockPrismaService.product.count.mockResolvedValue(0)

      await productsService.findAll({ page: 1, limit: 20 })

      const findManyCall = mockPrismaService.product.findMany.mock.calls[0][0]
      expect(findManyCall.orderBy).toEqual({ createdAt: 'desc' })
    })
  })

  describe('findOneBySlug', () => {
    it('returns the product when slug exists', async () => {
      mockPrismaService.product.findUnique.mockResolvedValue(mockProduct)

      const result = await productsService.findOneBySlug('silver-ring')

      expect(result).toEqual(mockProduct)
      expect(mockPrismaService.product.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { slug: 'silver-ring' } }),
      )
    })

    it('throws NotFoundException when slug does not exist', async () => {
      mockPrismaService.product.findUnique.mockResolvedValue(null)

      await expect(productsService.findOneBySlug('unknown-slug')).rejects.toThrow(NotFoundException)
    })
  })

  describe('findPublishedBySlug (#821)', () => {
    it('looks the slug up excluding drafts', async () => {
      mockPrismaService.product.findFirst.mockResolvedValue(mockProduct)

      const result = await productsService.findPublishedBySlug('silver-ring')

      expect(result).toEqual(mockProduct)
      expect(mockPrismaService.product.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { slug: 'silver-ring', status: { not: ProductStatus.DRAFT } },
        }),
      )
    })

    it('answers 404 for a draft, exactly like a missing slug', async () => {
      mockPrismaService.product.findFirst.mockResolvedValue(null)

      await expect(productsService.findPublishedBySlug('unreleased-ring')).rejects.toThrow(
        NotFoundException,
      )
    })
  })

  describe('create', () => {
    it('creates and returns a product with category included', async () => {
      mockPrismaService.product.create.mockResolvedValue(mockProduct)

      const createProductDto: CreateProductDto = {
        title: 'Silver Ring',
        description: 'A nice ring',
        price: 68.0,
        stock: 5,
        images: [],
        slug: 'silver-ring',
        categoryId: 'cat-1',
      }

      const result = await productsService.create(createProductDto)

      expect(result).toEqual(mockProduct)
      expect(mockPrismaService.product.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: createProductDto,
          include: { category: { select: { name: true, slug: true } } },
        }),
      )
      expect(catalogCacheService.invalidateCatalog).toHaveBeenCalledTimes(1)
    })
  })

  describe('update', () => {
    it('updates the product when slug exists', async () => {
      const updatedProduct = { ...mockProduct, title: 'Updated Ring' }
      mockPrismaService.product.findUnique.mockResolvedValue(mockProduct)
      mockPrismaService.product.update.mockResolvedValue(updatedProduct)

      const updateProductDto: UpdateProductDto = { title: 'Updated Ring' }
      const result = await productsService.update('silver-ring', updateProductDto)

      expect(result.title).toBe('Updated Ring')
      expect(mockPrismaService.product.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { slug: 'silver-ring' }, data: updateProductDto }),
      )
    })

    it('throws NotFoundException when updating a non-existent slug', async () => {
      mockPrismaService.product.findUnique.mockResolvedValue(null)

      await expect(productsService.update('unknown-slug', { title: 'X' })).rejects.toThrow(
        NotFoundException,
      )
    })

    it('triggers back-in-stock notifications when stock transitions from 0 to >0', async () => {
      const outOfStock = { ...mockProduct, stock: 0 }
      const restocked = { ...mockProduct, stock: 5 }
      mockPrismaService.product.findUnique.mockResolvedValue(outOfStock)
      mockPrismaService.product.update.mockResolvedValue(restocked)

      await productsService.update('silver-ring', { stock: 5 })

      expect(mockBackInStockService.notifyForProduct).toHaveBeenCalledWith(restocked.id)
    })

    it('does NOT trigger back-in-stock when stock stays >0 after the update', async () => {
      const inStock = { ...mockProduct, stock: 3 }
      const updated = { ...mockProduct, stock: 7 }
      mockPrismaService.product.findUnique.mockResolvedValue(inStock)
      mockPrismaService.product.update.mockResolvedValue(updated)

      await productsService.update('silver-ring', { stock: 7 })

      expect(mockBackInStockService.notifyForProduct).not.toHaveBeenCalled()
    })

    it('does NOT trigger back-in-stock when stock goes to 0', async () => {
      const inStock = { ...mockProduct, stock: 3 }
      const sold = { ...mockProduct, stock: 0 }
      mockPrismaService.product.findUnique.mockResolvedValue(inStock)
      mockPrismaService.product.update.mockResolvedValue(sold)

      await productsService.update('silver-ring', { stock: 0 })

      expect(mockBackInStockService.notifyForProduct).not.toHaveBeenCalled()
    })
  })

  describe('remove', () => {
    it('deletes the product when slug exists and has no order items', async () => {
      mockPrismaService.product.findUnique.mockResolvedValue(mockProduct)
      mockPrismaService.orderItem.count.mockResolvedValueOnce(0)
      mockPrismaService.product.delete.mockResolvedValue(mockProduct)

      await productsService.remove('silver-ring')

      expect(mockPrismaService.product.delete).toHaveBeenCalledWith({
        where: { slug: 'silver-ring' },
      })
    })

    it('throws NotFoundException when deleting a non-existent slug', async () => {
      mockPrismaService.product.findUnique.mockResolvedValue(null)

      await expect(productsService.remove('unknown-slug')).rejects.toThrow(NotFoundException)
    })

    it('throws ConflictException with hint when the product has order items (#482)', async () => {
      mockPrismaService.product.findUnique.mockResolvedValue(mockProduct)
      mockPrismaService.orderItem.count.mockResolvedValueOnce(3)

      await expect(productsService.remove('silver-ring')).rejects.toMatchObject({
        response: {
          code: 'PRODUCT_HAS_ORDERS',
          orderItemCount: 3,
          message: expect.stringContaining('Archive it instead'),
        },
      })
      expect(mockPrismaService.product.delete).not.toHaveBeenCalled()
    })
  })

  describe('findAllAdmin', () => {
    it('returns paginated products without status filter when status is omitted', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([mockProduct])
      mockPrismaService.product.count.mockResolvedValue(1)

      const adminQueryDto: AdminProductQueryDto = { page: 1, limit: 20 }
      const result = await productsService.findAllAdmin(adminQueryDto)

      expect(result.data).toHaveLength(1)
      expect(result.meta.totalCount).toBe(1)
      const findManyCall = mockPrismaService.product.findMany.mock.calls[0][0]
      expect(findManyCall.where.status).toBeUndefined()
    })

    it('filters by status when status is provided', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([])
      mockPrismaService.product.count.mockResolvedValue(0)

      await productsService.findAllAdmin({ status: ProductStatus.DRAFT, page: 1, limit: 20 })

      const findManyCall = mockPrismaService.product.findMany.mock.calls[0][0]
      expect(findManyCall.where.status).toBe(ProductStatus.DRAFT)
    })

    it('searches by title and SKU case-insensitively', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([])
      mockPrismaService.product.count.mockResolvedValue(0)

      await productsService.findAllAdmin({ search: 'ring', page: 1, limit: 20 })

      const findManyCall = mockPrismaService.product.findMany.mock.calls[0][0]
      expect(findManyCall.where.OR).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ title: { contains: 'ring', mode: 'insensitive' } }),
          expect.objectContaining({ sku: { contains: 'ring', mode: 'insensitive' } }),
        ]),
      )
    })
  })

  describe('updateStatus', () => {
    it('updates product status when product exists', async () => {
      const updatedProduct = {
        id: 'prod-1',
        slug: 'silver-ring',
        title: 'Silver Ring',
        status: ProductStatus.ARCHIVED,
      }
      mockPrismaService.product.findUnique.mockResolvedValue(mockProduct)
      mockPrismaService.product.update.mockResolvedValue(updatedProduct)

      const result = await productsService.updateStatus('prod-1', ProductStatus.ARCHIVED)

      expect(result.status).toBe(ProductStatus.ARCHIVED)
      expect(mockPrismaService.product.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'prod-1' },
          data: { status: ProductStatus.ARCHIVED },
        }),
      )
    })

    it('throws NotFoundException when product id does not exist', async () => {
      mockPrismaService.product.findUnique.mockResolvedValue(null)

      await expect(
        productsService.updateStatus('nonexistent-id', ProductStatus.ACTIVE),
      ).rejects.toThrow(NotFoundException)
    })
  })

  // ── findInventory ─────────────────────────────────────────────────────────

  describe('findInventory()', () => {
    it('returns products with isLowStock=true when IN_STOCK and stock<=threshold', async () => {
      const lowStockProduct = { ...mockProduct, stock: 2, stockType: 'IN_STOCK' }
      const safeStockProduct = { ...mockProduct, id: 'prod-2', stock: 10, stockType: 'IN_STOCK' }
      mockPrismaService.product.findMany.mockResolvedValue([lowStockProduct, safeStockProduct])

      const result = await productsService.findInventory({ threshold: 3 })

      expect(result.threshold).toBe(3)
      expect(result.data[0]?.isLowStock).toBe(true)
      expect(result.data[1]?.isLowStock).toBe(false)
    })

    it('flags MADE_TO_ORDER and ONE_OF_A_KIND as NOT low-stock regardless of stock value', async () => {
      const madeToOrder = { ...mockProduct, id: 'prod-mto', stock: 0, stockType: 'MADE_TO_ORDER' }
      const oneOfAKind = { ...mockProduct, id: 'prod-ooak', stock: 0, stockType: 'ONE_OF_A_KIND' }
      mockPrismaService.product.findMany.mockResolvedValue([madeToOrder, oneOfAKind])

      const result = await productsService.findInventory({ threshold: 3 })

      expect(result.data[0]?.isLowStock).toBe(false)
      expect(result.data[1]?.isLowStock).toBe(false)
    })

    it('uses default threshold 3 when not provided', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([])

      const result = await productsService.findInventory({})

      expect(result.threshold).toBe(3)
    })

    it('sorts by stock ASC then title ASC', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([])

      await productsService.findInventory({ threshold: 3 })

      expect(mockPrismaService.product.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [{ stock: 'asc' }, { title: 'asc' }],
        }),
      )
    })

    it('filters server-side to IN_STOCK + low-stock when lowStockOnly is true', async () => {
      mockPrismaService.product.findMany.mockResolvedValue([])

      await productsService.findInventory({ threshold: 5, lowStockOnly: true })

      expect(mockPrismaService.product.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { stockType: 'IN_STOCK', stock: { lte: 5 } },
        }),
      )
    })
  })

  // ── countLowStock ─────────────────────────────────────────────────────────

  describe('countLowStock()', () => {
    it('counts only IN_STOCK products at or below the threshold', async () => {
      mockPrismaService.product.count.mockResolvedValue(2)

      const count = await productsService.countLowStock(3)

      expect(count).toBe(2)
      expect(mockPrismaService.product.count).toHaveBeenCalledWith({
        where: { stockType: 'IN_STOCK', stock: { lte: 3 } },
      })
    })

    it('defaults the threshold to 3 when not provided', async () => {
      mockPrismaService.product.count.mockResolvedValue(0)

      await productsService.countLowStock()

      expect(mockPrismaService.product.count).toHaveBeenCalledWith({
        where: { stockType: 'IN_STOCK', stock: { lte: 3 } },
      })
    })
  })

  // ── updateStock ───────────────────────────────────────────────────────────

  describe('updateStock()', () => {
    it('updates stock when product exists', async () => {
      mockPrismaService.product.findUnique.mockResolvedValue(mockProduct)
      mockPrismaService.product.update.mockResolvedValue({ ...mockProduct, stock: 7 })

      const result = await productsService.updateStock('prod-1', 7)

      expect(result.stock).toBe(7)
      expect(mockPrismaService.product.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'prod-1' },
          data: { stock: 7 },
        }),
      )
    })

    it('throws NotFoundException when product id does not exist', async () => {
      mockPrismaService.product.findUnique.mockResolvedValue(null)

      await expect(productsService.updateStock('missing-id', 5)).rejects.toThrow(NotFoundException)
    })
  })

  // ── searchProducts ────────────────────────────────────────────────────────

  describe('searchProducts()', () => {
    it('returns empty array for empty query (no DB call)', async () => {
      const result = await productsService.searchProducts('')

      expect(result).toEqual([])
      expect(mockPrismaService.product.findMany).not.toHaveBeenCalled()
    })

    it('returns empty array for whitespace-only query', async () => {
      const result = await productsService.searchProducts('   ')

      expect(result).toEqual([])
      expect(mockPrismaService.product.findMany).not.toHaveBeenCalled()
    })

    it('matches ACTIVE products by title, description, or material', async () => {
      mockPrismaService.product.findMany.mockResolvedValueOnce([])

      await productsService.searchProducts('silver')

      expect(mockPrismaService.product.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            status: ProductStatus.ACTIVE,
            OR: [
              { title: { contains: 'silver', mode: 'insensitive' } },
              { description: { contains: 'silver', mode: 'insensitive' } },
              { material: { contains: 'silver', mode: 'insensitive' } },
            ],
          },
          take: 50,
        }),
      )
    })

    it('trims surrounding whitespace from the query before matching', async () => {
      mockPrismaService.product.findMany.mockResolvedValueOnce([])

      await productsService.searchProducts('  silver ring  ')

      expect(mockPrismaService.product.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([
              { title: { contains: 'silver ring', mode: 'insensitive' } },
            ]),
          }),
        }),
      )
    })
  })

  // ── exportToCsv ───────────────────────────────────────────────────────────

  describe('exportToCsv()', () => {
    function buildProductForExport(
      overrides: Record<string, unknown> = {},
    ): Record<string, unknown> {
      return {
        id: 'prod-1',
        title: 'Silver Ring',
        sku: 'RING-001',
        price: new Decimal('68.00'),
        stock: 5,
        material: 'Sterling Silver',
        status: ProductStatus.ACTIVE,
        category: { name: 'Rings' },
        createdAt: new Date('2026-05-19T12:30:00Z'),
        ...overrides,
      }
    }

    it('returns just the header row when there are no products', async () => {
      mockPrismaService.product.findMany.mockResolvedValueOnce([])

      const csv = await productsService.exportToCsv()

      expect(csv).toBe('id,title,sku,price,stock,material,category,status,created_at')
    })

    it('renders price in USD with two decimals and stock as a plain integer', async () => {
      mockPrismaService.product.findMany.mockResolvedValueOnce([buildProductForExport()])

      const csv = await productsService.exportToCsv()

      // Row layout: id,title,sku,price,stock,...
      expect(csv).toContain(',68.00,5,')
    })

    it('renders createdAt as an ISO 8601 string', async () => {
      mockPrismaService.product.findMany.mockResolvedValueOnce([buildProductForExport()])

      const csv = await productsService.exportToCsv()

      expect(csv).toContain('2026-05-19T12:30:00.000Z')
    })

    it('uses an empty cell for missing optional fields (sku, material)', async () => {
      mockPrismaService.product.findMany.mockResolvedValueOnce([
        buildProductForExport({ sku: null, material: null }),
      ])

      const csv = await productsService.exportToCsv()
      const dataRow = csv.split('\r\n')[1]?.split(',') ?? []

      // sku is column 3, material is column 6 (0-indexed: 2 and 5)
      expect(dataRow[2]).toBe('')
      expect(dataRow[5]).toBe('')
    })

    it('escapes commas in product titles (e.g. "Ring, gold-plated")', async () => {
      mockPrismaService.product.findMany.mockResolvedValueOnce([
        buildProductForExport({ title: 'Ring, gold-plated' }),
      ])

      const csv = await productsService.exportToCsv()

      expect(csv).toContain('"Ring, gold-plated"')
    })

    it('sorts by createdAt desc — newest first', async () => {
      mockPrismaService.product.findMany.mockResolvedValueOnce([])

      await productsService.exportToCsv()

      expect(mockPrismaService.product.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ orderBy: { createdAt: 'desc' } }),
      )
    })
  })

  // ── bulkAction ────────────────────────────────────────────────────────────

  describe('bulkAction()', () => {
    it('publish action: updateMany sets status to ACTIVE for all ids', async () => {
      mockPrismaService.product.updateMany.mockResolvedValueOnce({ count: 3 })

      const result = await productsService.bulkAction({
        ids: ['p1', 'p2', 'p3'],
        action: BulkProductAction.PUBLISH,
      })

      expect(mockPrismaService.product.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['p1', 'p2', 'p3'] } },
        data: { status: ProductStatus.ACTIVE },
      })
      expect(result).toEqual({ affectedCount: 3 })
    })

    it('draft action: updateMany sets status to DRAFT', async () => {
      mockPrismaService.product.updateMany.mockResolvedValueOnce({ count: 2 })

      const result = await productsService.bulkAction({
        ids: ['p1', 'p2'],
        action: BulkProductAction.DRAFT,
      })

      expect(mockPrismaService.product.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['p1', 'p2'] } },
        data: { status: ProductStatus.DRAFT },
      })
      expect(result).toEqual({ affectedCount: 2 })
    })

    it('delete action: deleteMany removes products by id when none have orders', async () => {
      mockPrismaService.orderItem.findMany.mockResolvedValueOnce([])
      mockPrismaService.product.deleteMany.mockResolvedValueOnce({ count: 2 })

      const result = await productsService.bulkAction({
        ids: ['p1', 'p2'],
        action: BulkProductAction.DELETE,
      })

      expect(mockPrismaService.product.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['p1', 'p2'] } },
      })
      expect(mockPrismaService.product.updateMany).not.toHaveBeenCalled()
      expect(result).toEqual({ affectedCount: 2 })
    })

    it('delete action: throws ConflictException and skips deletion when any selected product has orders (#482)', async () => {
      mockPrismaService.orderItem.findMany.mockResolvedValueOnce([{ productId: 'p2' }])

      await expect(
        productsService.bulkAction({
          ids: ['p1', 'p2'],
          action: BulkProductAction.DELETE,
        }),
      ).rejects.toMatchObject({
        response: {
          code: 'PRODUCT_HAS_ORDERS',
          productIdsWithOrders: ['p2'],
        },
      })
      expect(mockPrismaService.product.deleteMany).not.toHaveBeenCalled()
    })

    it('returns affectedCount=0 when no ids match — caller can warn about stale selection', async () => {
      mockPrismaService.product.updateMany.mockResolvedValueOnce({ count: 0 })

      const result = await productsService.bulkAction({
        ids: ['missing'],
        action: BulkProductAction.PUBLISH,
      })

      expect(result).toEqual({ affectedCount: 0 })
    })
  })
})
