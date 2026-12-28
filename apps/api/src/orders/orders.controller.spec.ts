import { Test, TestingModule } from '@nestjs/testing'
import { OrderStatus, Role, type User } from '@prisma/client'
import { CreateOrderDto } from './dto/create-order.dto'
import { OrderQueryDto } from './dto/order-query.dto'
import { UpdateOrderStatusDto } from './dto/update-order-status.dto'
import { OrdersController } from './orders.controller'
import { OrdersService } from './orders.service'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

const mockOrdersService = {
  create: jest.fn(),
  findAll: jest.fn(),
  findOneById: jest.fn(),
  findOneByIdForCaller: jest.fn(),
  updateStatus: jest.fn(),
  acceptTerms: jest.fn(),
}

const mockCreateOrderDto: CreateOrderDto = {
  items: [
    {
      productId: 'prod-1',
      quantity: 1,
      price: 49.99,
      productSnapshot: { title: 'Silver Ring', slug: 'silver-ring' },
    },
  ],
  shippingAddress: {
    fullName: 'Jane Doe',
    addressLine1: '123 Main St',
    city: 'New York',
    postalCode: '10001',
    country: 'US',
  },
  subtotal: 49.99,
  shippingCost: 5.0,
  total: 54.99,
}

const mockOrder = {
  id: 'order-1',
  status: OrderStatus.PENDING,
  total: 54.99,
}

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/orders')
  await $allureSubSuite('orders.controller')
  await $allureSeverity('normal')
})

describe('OrdersController', () => {
  let ordersController: OrdersController

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [OrdersController],
      providers: [{ provide: OrdersService, useValue: mockOrdersService }],
    }).compile()

    ordersController = module.get<OrdersController>(OrdersController)

    jest.clearAllMocks()
  })

  describe('create()', () => {
    it('passes null userId when the caller is anonymous', async () => {
      mockOrdersService.create.mockResolvedValue(mockOrder)

      const result = await ordersController.create(mockCreateOrderDto, null)

      expect(mockOrdersService.create).toHaveBeenCalledWith(mockCreateOrderDto, null, null)
      expect(result).toEqual(mockOrder)
    })

    it('derives userId from the JWT-attached user, ignoring anything in the body', async () => {
      mockOrdersService.create.mockResolvedValue(mockOrder)
      const authedUser = { id: 'user-real', email: 'a@b.c', role: Role.USER } as User

      await ordersController.create(mockCreateOrderDto, authedUser)

      // Controller passes user.id, not any client-supplied field — the fix for #391.
      expect(mockOrdersService.create).toHaveBeenCalledWith(mockCreateOrderDto, 'user-real', null)
    })

    // #543
    it('forwards a UUID Idempotency-Key header to the service', async () => {
      mockOrdersService.create.mockResolvedValue(mockOrder)

      await ordersController.create(
        mockCreateOrderDto,
        null,
        ' 3F2504E0-4F89-41D3-9A0C-0305E82C3301 ',
      )

      expect(mockOrdersService.create).toHaveBeenCalledWith(
        mockCreateOrderDto,
        null,
        '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
      )
    })

    it('ignores an Idempotency-Key that is not a UUID (#821)', async () => {
      mockOrdersService.create.mockResolvedValue(mockOrder)

      await ordersController.create(mockCreateOrderDto, null, 'key-abc-123')

      expect(mockOrdersService.create).toHaveBeenCalledWith(mockCreateOrderDto, null, null)
    })

    it('normalises whitespace-only Idempotency-Key to null', async () => {
      mockOrdersService.create.mockResolvedValue(mockOrder)

      await ordersController.create(mockCreateOrderDto, null, '   ')

      expect(mockOrdersService.create).toHaveBeenCalledWith(mockCreateOrderDto, null, null)
    })
  })

  describe('findAll()', () => {
    it('delegates to OrdersService.findAll with query params', async () => {
      const paginatedResult = {
        data: [mockOrder],
        meta: { totalCount: 1, page: 1, limit: 20, totalPages: 1 },
      }
      mockOrdersService.findAll.mockResolvedValue(paginatedResult)

      const orderQueryDto: OrderQueryDto = { page: 1, limit: 20 }
      const result = await ordersController.findAll(orderQueryDto)

      expect(mockOrdersService.findAll).toHaveBeenCalledWith(orderQueryDto)
      expect(result).toEqual(paginatedResult)
    })
  })

  describe('findOne()', () => {
    it('delegates to findOneByIdForCaller passing the JWT-attached user and no token (owner path)', async () => {
      mockOrdersService.findOneByIdForCaller.mockResolvedValue(mockOrder)
      const authedUser = { id: 'user-real', email: 'a@b.c', role: Role.USER } as User

      const result = await ordersController.findOne('order-1', authedUser, undefined, undefined)

      expect(mockOrdersService.findOneByIdForCaller).toHaveBeenCalledWith(
        'order-1',
        authedUser,
        null,
      )
      expect(result).toEqual(mockOrder)
    })

    it('accepts the guest order-access token via X-Order-Access-Token header', async () => {
      mockOrdersService.findOneByIdForCaller.mockResolvedValue(mockOrder)

      await ordersController.findOne('order-1', null, 'signed-order-token', undefined)

      expect(mockOrdersService.findOneByIdForCaller).toHaveBeenCalledWith(
        'order-1',
        null,
        'signed-order-token',
      )
    })

    it('falls back to ?token= query when header is absent (Stripe redirect callback)', async () => {
      mockOrdersService.findOneByIdForCaller.mockResolvedValue(mockOrder)

      await ordersController.findOne('order-1', null, undefined, 'signed-order-token')

      expect(mockOrdersService.findOneByIdForCaller).toHaveBeenCalledWith(
        'order-1',
        null,
        'signed-order-token',
      )
    })

    it('prefers header over query when both provided', async () => {
      mockOrdersService.findOneByIdForCaller.mockResolvedValue(mockOrder)

      await ordersController.findOne('order-1', null, 'header-token', 'query-token')

      expect(mockOrdersService.findOneByIdForCaller).toHaveBeenCalledWith(
        'order-1',
        null,
        'header-token',
      )
    })
  })

  describe('acceptTerms()', () => {
    const mockRequest = { ip: '203.0.113.4', headers: { 'user-agent': 'jest/1' } }

    it('delegates DTO + auth context to OrdersService.acceptTerms', async () => {
      mockOrdersService.acceptTerms.mockResolvedValue({ id: 'terms-1' })
      const dto = {
        termsVersion: 'v1-2026-09',
        privacyVersion: 'v1-2026-09',
        refundPolicyVersion: 'v2-2026-11',
      }
      const authedUser = { id: 'user-real', email: 'a@b.c', role: Role.USER } as User

      const result = await ordersController.acceptTerms(
        'order-1',
        dto,
        authedUser,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        mockRequest as any,
        'signed-order-token',
      )

      expect(mockOrdersService.acceptTerms).toHaveBeenCalledWith(
        'order-1',
        dto,
        authedUser,
        'signed-order-token',
        { ipAddress: '203.0.113.4', userAgent: 'jest/1' },
      )
      expect(result).toEqual({ id: 'terms-1' })
    })

    it('passes null orderAccessToken when the header is absent (owner path)', async () => {
      mockOrdersService.acceptTerms.mockResolvedValue({ id: 'terms-1' })
      const authedUser = { id: 'user-real', email: 'a@b.c', role: Role.USER } as User
      const dto = {
        termsVersion: 'v1-2026-09',
        privacyVersion: 'v1-2026-09',
        refundPolicyVersion: 'v2-2026-11',
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await ordersController.acceptTerms('order-1', dto, authedUser, mockRequest as any, undefined)

      expect(mockOrdersService.acceptTerms).toHaveBeenCalledWith('order-1', dto, authedUser, null, {
        ipAddress: '203.0.113.4',
        userAgent: 'jest/1',
      })
    })
  })

  describe('updateStatus()', () => {
    it('delegates to OrdersService.updateStatus with id and DTO', async () => {
      const updateOrderStatusDto: UpdateOrderStatusDto = { status: OrderStatus.PAID }
      const updatedOrder = { ...mockOrder, status: OrderStatus.PAID }
      mockOrdersService.updateStatus.mockResolvedValue(updatedOrder)

      const result = await ordersController.updateStatus('order-1', updateOrderStatusDto)

      expect(mockOrdersService.updateStatus).toHaveBeenCalledWith('order-1', updateOrderStatusDto)
      expect(result).toEqual(updatedOrder)
    })
  })
})
