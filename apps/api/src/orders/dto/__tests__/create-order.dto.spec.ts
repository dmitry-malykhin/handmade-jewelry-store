import 'reflect-metadata'
import { validate } from 'class-validator'
import { plainToInstance } from 'class-transformer'
import { CreateOrderDto, OrderItemDto } from '../create-order.dto'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

// Every handmade piece is unique. The order DTO must reject:
//   1. quantity > 1 on a single line item
//   2. the same productId appearing twice in items[]
// Both invariants protect the master from impossible commitments at order-create time.

function buildBaseOrder(items: Partial<OrderItemDto>[]): Record<string, unknown> {
  return {
    guestEmail: 'shopper@example.com',
    items: items.map((item) => ({
      productId: 'prod-1',
      quantity: 1,
      price: 49.99,
      productSnapshot: { title: 'Test', slug: 'test' },
      ...item,
    })),
    shippingAddress: {
      fullName: 'Test User',
      addressLine1: '1 Test St',
      city: 'Austin',
      postalCode: '78701',
      country: 'US',
    },
    subtotal: 49.99,
    shippingCost: 0,
    total: 49.99,
  }
}

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/orders')
  await $allureSubSuite('create-order.dto')
  await $allureSeverity('normal')
})

describe('OrderItemDto quantity validation', () => {
  it('accepts quantity = 1', async () => {
    const dto = plainToInstance(CreateOrderDto, buildBaseOrder([{ quantity: 1 }]))
    const errors = await validate(dto, { skipMissingProperties: false })
    const itemErrors = errors.find((error) => error.property === 'items')
    expect(itemErrors).toBeUndefined()
  })

  it('rejects quantity = 2 on a single line item (handmade pieces are unique)', async () => {
    const dto = plainToInstance(CreateOrderDto, buildBaseOrder([{ quantity: 2 }]))
    const errors = await validate(dto)
    const itemsError = errors.find((error) => error.property === 'items')
    expect(itemsError).toBeDefined()
  })
})

describe('CreateOrderDto unique productIds validation', () => {
  it('accepts an order with two different products', async () => {
    const dto = plainToInstance(
      CreateOrderDto,
      buildBaseOrder([{ productId: 'prod-1' }, { productId: 'prod-2' }]),
    )
    const errors = await validate(dto)
    const itemsError = errors.find(
      (error) => error.property === 'items' && error.constraints?.hasUniqueProductIds,
    )
    expect(itemsError).toBeUndefined()
  })

  it('rejects an order with the same productId in two line items', async () => {
    const dto = plainToInstance(
      CreateOrderDto,
      buildBaseOrder([{ productId: 'prod-1' }, { productId: 'prod-1' }]),
    )
    const errors = await validate(dto)
    const itemsError = errors.find(
      (error) => error.property === 'items' && error.constraints?.hasUniqueProductIds,
    )
    expect(itemsError).toBeDefined()
  })
})

// #474: gift options chosen at checkout
describe('CreateOrderDto gift options validation', () => {
  it('accepts isGiftWrapped/hideGiftPrices as booleans', async () => {
    const dto = plainToInstance(CreateOrderDto, {
      ...buildBaseOrder([{}]),
      isGiftWrapped: true,
      hideGiftPrices: true,
    })
    const errors = await validate(dto)
    expect(errors.find((error) => error.property === 'isGiftWrapped')).toBeUndefined()
    expect(errors.find((error) => error.property === 'hideGiftPrices')).toBeUndefined()
  })

  it('accepts an order with gift options omitted', async () => {
    const dto = plainToInstance(CreateOrderDto, buildBaseOrder([{}]))
    const errors = await validate(dto)
    expect(errors.find((error) => error.property === 'isGiftWrapped')).toBeUndefined()
    expect(errors.find((error) => error.property === 'hideGiftPrices')).toBeUndefined()
  })

  it('rejects a non-boolean isGiftWrapped value', async () => {
    const dto = plainToInstance(CreateOrderDto, {
      ...buildBaseOrder([{}]),
      isGiftWrapped: 'yes',
    })
    const errors = await validate(dto)
    expect(errors.find((error) => error.property === 'isGiftWrapped')).toBeDefined()
  })
})

describe('ShippingAddressDto length limits (#760)', () => {
  async function findShippingAddressErrorFor(addressOverride: Record<string, string>) {
    const baseOrder = buildBaseOrder([{}])
    const dto = plainToInstance(CreateOrderDto, {
      ...baseOrder,
      shippingAddress: { ...(baseOrder.shippingAddress as object), ...addressOverride },
    })
    const errors = await validate(dto)
    return errors.find((error) => error.property === 'shippingAddress')
  }

  it('accepts an address at the maximum lengths the checkout form allows', async () => {
    const addressAtLimits = {
      fullName: 'a'.repeat(100),
      addressLine1: 'a'.repeat(200),
      addressLine2: 'a'.repeat(200),
      city: 'a'.repeat(100),
      state: 'a'.repeat(100),
      postalCode: 'a'.repeat(20),
      phone: '1'.repeat(30),
    }
    expect(await findShippingAddressErrorFor(addressAtLimits)).toBeUndefined()
  })

  it.each([
    ['fullName', 101],
    ['addressLine1', 201],
    ['addressLine2', 201],
    ['city', 101],
    ['state', 101],
    ['postalCode', 21],
    ['phone', 31],
  ])('rejects %s of %i characters, one over the limit', async (fieldName, tooLongLength) => {
    expect(
      await findShippingAddressErrorFor({ [fieldName]: 'a'.repeat(tooLongLength) }),
    ).toBeDefined()
  })

  it.each(['USA', 'U', ''])(
    'rejects country %p that is not a 2-letter code',
    async (countryCode) => {
      expect(await findShippingAddressErrorFor({ country: countryCode })).toBeDefined()
    },
  )
})

describe('OrderItemDto productSnapshot (#762)', () => {
  it('accepts an item without productSnapshot because the server builds it', async () => {
    const baseOrder = buildBaseOrder([{}])
    const itemsWithoutSnapshot = (baseOrder.items as Array<Record<string, unknown>>).map(
      ({ productSnapshot: _ignoredSnapshot, ...orderItem }) => orderItem,
    )
    const dto = plainToInstance(CreateOrderDto, { ...baseOrder, items: itemsWithoutSnapshot })
    expect(await validate(dto)).toHaveLength(0)
  })
})

describe('CreateOrderDto shippingMethod validation (#816)', () => {
  it.each(['standard', 'express'])('accepts the known shipping method %s', async (methodId) => {
    const dto = plainToInstance(CreateOrderDto, {
      ...buildBaseOrder([{}]),
      shippingMethod: methodId,
    })
    const errors = await validate(dto)
    expect(errors.find((error) => error.property === 'shippingMethod')).toBeUndefined()
  })

  it('rejects an unknown shipping method', async () => {
    const dto = plainToInstance(CreateOrderDto, {
      ...buildBaseOrder([{}]),
      shippingMethod: 'pickup-for-free',
    })
    const errors = await validate(dto)
    expect(errors.find((error) => error.property === 'shippingMethod')).toBeDefined()
  })

  it('accepts an order without shippingCost because the server prices shipping', async () => {
    const { shippingCost: _omittedShippingCost, ...orderWithoutShippingCost } = buildBaseOrder([{}])
    const dto = plainToInstance(CreateOrderDto, orderWithoutShippingCost)
    const errors = await validate(dto)
    expect(errors.find((error) => error.property === 'shippingCost')).toBeUndefined()
  })
})

describe('CreateOrderDto size bounds (#821)', () => {
  it('rejects an order without items', async () => {
    const dto = plainToInstance(CreateOrderDto, buildBaseOrder([]))
    const errors = await validate(dto)
    expect(errors.find((error) => error.property === 'items')).toBeDefined()
  })

  it('rejects more than 50 line items', async () => {
    const tooManyItems = Array.from({ length: 51 }, (_, itemIndex) => ({
      productId: `prod-${itemIndex}`,
    }))
    const dto = plainToInstance(CreateOrderDto, buildBaseOrder(tooManyItems))
    const errors = await validate(dto)
    expect(errors.find((error) => error.property === 'items')).toBeDefined()
  })

  it('rejects an oversized source label', async () => {
    const dto = plainToInstance(CreateOrderDto, { ...buildBaseOrder([{}]), source: 'x'.repeat(51) })
    const errors = await validate(dto)
    expect(errors.find((error) => error.property === 'source')).toBeDefined()
  })
})
