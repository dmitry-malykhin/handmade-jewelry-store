import { Test, TestingModule } from '@nestjs/testing'
import { OrderStatus, ProductStatus, ReviewStatus } from '@prisma/client'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'
import { PrismaService } from '../prisma/prisma.service'
import { AdminInboxService } from './admin-inbox.service'

const mockPrismaService = {
  order: {
    count: jest.fn(),
    findMany: jest.fn(),
  },
  review: {
    count: jest.fn(),
  },
  product: {
    count: jest.fn(),
  },
}

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/admin')
  await $allureSubSuite('admin-inbox.service')
  await $allureSeverity('normal')
})

describe('AdminInboxService (#479)', () => {
  let adminInboxService: AdminInboxService

  beforeEach(async () => {
    jest.clearAllMocks()
    const module: TestingModule = await Test.createTestingModule({
      providers: [AdminInboxService, { provide: PrismaService, useValue: mockPrismaService }],
    }).compile()
    adminInboxService = module.get<AdminInboxService>(AdminInboxService)
  })

  it('returns counts for each inbox row', async () => {
    mockPrismaService.order.count.mockResolvedValueOnce(4) // newPaidOrders
    mockPrismaService.order.findMany.mockResolvedValueOnce([]) // overdueProduction (none)
    mockPrismaService.review.count.mockResolvedValueOnce(2) // pendingReviews
    mockPrismaService.product.count
      .mockResolvedValueOnce(5) // lowStock
      .mockResolvedValueOnce(3) // draftProducts

    const inbox = await adminInboxService.getInbox()

    expect(inbox).toEqual({
      newPaidOrdersCount: 4,
      overdueProductionCount: 0,
      pendingReviewsCount: 2,
      lowStockCount: 5,
      draftProductsCount: 3,
    })
    expect(mockPrismaService.order.count).toHaveBeenCalledWith({
      where: { status: OrderStatus.PAID },
    })
    expect(mockPrismaService.review.count).toHaveBeenCalledWith({
      where: { status: ReviewStatus.PENDING },
    })
  })

  it('counts a PROCESSING order whose createdAt + maxProductionDays has passed', async () => {
    const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000)
    mockPrismaService.order.count.mockResolvedValueOnce(0)
    mockPrismaService.order.findMany.mockResolvedValueOnce([
      {
        createdAt: tenDaysAgo,
        items: [{ product: { productionDays: 7 } }],
      },
    ])
    mockPrismaService.review.count.mockResolvedValueOnce(0)
    mockPrismaService.product.count.mockResolvedValueOnce(0).mockResolvedValueOnce(0)

    const inbox = await adminInboxService.getInbox()

    expect(inbox.overdueProductionCount).toBe(1)
  })

  it('does not count a PROCESSING order whose production window has not elapsed', async () => {
    const oneDayAgo = new Date(Date.now() - 1 * 86_400_000)
    mockPrismaService.order.count.mockResolvedValueOnce(0)
    mockPrismaService.order.findMany.mockResolvedValueOnce([
      {
        createdAt: oneDayAgo,
        items: [{ product: { productionDays: 7 } }],
      },
    ])
    mockPrismaService.review.count.mockResolvedValueOnce(0)
    mockPrismaService.product.count.mockResolvedValueOnce(0).mockResolvedValueOnce(0)

    const inbox = await adminInboxService.getInbox()

    expect(inbox.overdueProductionCount).toBe(0)
  })

  it('counts low-stock only against ACTIVE products at stock <= 3', async () => {
    mockPrismaService.order.count.mockResolvedValueOnce(0)
    mockPrismaService.order.findMany.mockResolvedValueOnce([])
    mockPrismaService.review.count.mockResolvedValueOnce(0)
    mockPrismaService.product.count.mockResolvedValueOnce(2).mockResolvedValueOnce(0)

    await adminInboxService.getInbox()

    expect(mockPrismaService.product.count).toHaveBeenNthCalledWith(1, {
      where: { status: ProductStatus.ACTIVE, stock: { lte: 3 } },
    })
  })
})
