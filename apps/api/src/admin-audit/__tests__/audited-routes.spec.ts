jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
  CronExpression: new Proxy({}, { get: () => '* * * * *' }),
}))

import { AdminDiscountsController } from '../../discounts/discounts.controller'
import { AdminOrdersController } from '../../orders/admin-orders.controller'
import { AdminProductsController } from '../../products/admin-products.controller'
import { ProductsController } from '../../products/products.controller'
import { AdminSiteSettingsController } from '../../site-settings/site-settings.controller'
import { AUDIT_ACTION_METADATA } from '../audit-action.decorator'

function readAuditActionOptions(controllerClass: { prototype: object }, handlerName: string) {
  const routeHandler = (controllerClass.prototype as Record<string, unknown>)[handlerName]
  return Reflect.getMetadata(AUDIT_ACTION_METADATA, routeHandler as object) as unknown
}

// The money-moving actions named in #772 must find the right rows, or the diff is empty.
describe('audited admin routes', () => {
  it.each([
    [
      ProductsController,
      'update',
      {
        action: 'product.update',
        entityType: 'Product',
        keySource: { from: 'param', name: 'slug', lookupField: 'slug' },
      },
    ],
    [
      AdminProductsController,
      'bulkAction',
      {
        action: 'product.bulk_action',
        entityType: 'Product',
        keySource: { from: 'bodyIds', name: 'ids' },
      },
    ],
    [
      AdminDiscountsController,
      'create',
      { action: 'discount.create', entityType: 'Discount', keySource: { from: 'response' } },
    ],
    [
      AdminDiscountsController,
      'update',
      {
        action: 'discount.update',
        entityType: 'Discount',
        keySource: { from: 'param', name: 'id' },
      },
    ],
    [
      AdminSiteSettingsController,
      'update',
      {
        action: 'settings.update',
        entityType: 'SiteSettings',
        keySource: { from: 'singleton', key: 'default' },
      },
    ],
    [
      AdminOrdersController,
      'refund',
      { action: 'order.refund', entityType: 'Order', keySource: { from: 'param', name: 'id' } },
    ],
  ])(
    '%p.%s is audited with the expected target',
    (controllerClass, handlerName, expectedOptions) => {
      expect(readAuditActionOptions(controllerClass, handlerName)).toEqual(expectedOptions)
    },
  )
})
