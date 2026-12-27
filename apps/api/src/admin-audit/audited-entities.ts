import { Prisma } from '@prisma/client'
import type { PrismaService } from '../prisma/prisma.service'

export type AuditedEntityType =
  | 'Product'
  | 'Discount'
  | 'SiteSettings'
  | 'Order'
  | 'Category'
  | 'Review'
  // Actions on no single row, e.g. a manual retention run: request only, no diff.
  | 'System'

export type AuditSnapshot = Record<string, string | number | boolean | null>

export type AuditLookupField = 'id' | 'slug'

// Allowlists: only business fields worth a before/after diff. Secrets, tokens and customer
// PII (addresses, e-mails) never enter the audit table (#772).
const PRODUCT_AUDIT_SELECT = {
  id: true,
  title: true,
  slug: true,
  sku: true,
  price: true,
  stock: true,
  status: true,
  stockType: true,
  productionDays: true,
  categoryId: true,
} satisfies Prisma.ProductSelect

const DISCOUNT_AUDIT_SELECT = {
  id: true,
  code: true,
  type: true,
  value: true,
  minOrderCents: true,
  maxUsages: true,
  expiresAt: true,
  isActive: true,
  deletedAt: true,
} satisfies Prisma.DiscountSelect

const SITE_SETTINGS_AUDIT_SELECT = {
  id: true,
  storeName: true,
  tagline: true,
  contactEmail: true,
  supportEmail: true,
  instagramUrl: true,
  pinterestUrl: true,
  facebookUrl: true,
  tiktokUrl: true,
  returnPolicyDays: true,
  estimatedDeliveryMinDays: true,
  estimatedDeliveryMaxDays: true,
  freeShippingThresholdCents: true,
} satisfies Prisma.SiteSettingsSelect

const ORDER_AUDIT_SELECT = {
  id: true,
  status: true,
  total: true,
  shippingCarrier: true,
  trackingNumber: true,
  shippedAt: true,
  estimatedDeliveryAt: true,
  refundedAt: true,
  refundAmount: true,
  refundReason: true,
  refundNote: true,
  productionStatus: true,
  productionNotes: true,
  labelUrl: true,
} satisfies Prisma.OrderSelect

const CATEGORY_AUDIT_SELECT = {
  id: true,
  name: true,
  slug: true,
  description: true,
} satisfies Prisma.CategorySelect

const REVIEW_AUDIT_SELECT = {
  id: true,
  status: true,
  sellerReply: true,
} satisfies Prisma.ReviewSelect

function toAuditValue(fieldValue: unknown): string | number | boolean | null {
  if (fieldValue === null || fieldValue === undefined) return null
  if (fieldValue instanceof Date) return fieldValue.toISOString()
  if (Prisma.Decimal.isDecimal(fieldValue)) return (fieldValue as Prisma.Decimal).toString()
  if (typeof fieldValue === 'string' || typeof fieldValue === 'number') return fieldValue
  if (typeof fieldValue === 'boolean') return fieldValue
  return String(fieldValue)
}

export function toAuditSnapshot(entityRow: object): AuditSnapshot {
  return Object.fromEntries(
    Object.entries(entityRow).map(([fieldName, fieldValue]) => [
      fieldName,
      toAuditValue(fieldValue),
    ]),
  )
}

function whereKeyIn(lookupField: AuditLookupField, entityKeys: string[]) {
  return lookupField === 'slug' ? { slug: { in: entityKeys } } : { id: { in: entityKeys } }
}

export async function loadAuditSnapshots(
  prismaService: PrismaService,
  entityType: AuditedEntityType,
  lookupField: AuditLookupField,
  entityKeys: string[],
): Promise<AuditSnapshot[]> {
  if (entityKeys.length === 0) return []

  const entityRows: object[] = await (() => {
    switch (entityType) {
      case 'Product':
        return prismaService.product.findMany({
          where: whereKeyIn(lookupField, entityKeys),
          select: PRODUCT_AUDIT_SELECT,
        })
      case 'Category':
        return prismaService.category.findMany({
          where: whereKeyIn(lookupField, entityKeys),
          select: CATEGORY_AUDIT_SELECT,
        })
      case 'Discount':
        return prismaService.discount.findMany({
          where: { id: { in: entityKeys } },
          select: DISCOUNT_AUDIT_SELECT,
        })
      case 'SiteSettings':
        return prismaService.siteSettings.findMany({
          where: { id: { in: entityKeys } },
          select: SITE_SETTINGS_AUDIT_SELECT,
        })
      case 'Order':
        return prismaService.order.findMany({
          where: { id: { in: entityKeys } },
          select: ORDER_AUDIT_SELECT,
        })
      case 'Review':
        return prismaService.review.findMany({
          where: { id: { in: entityKeys } },
          select: REVIEW_AUDIT_SELECT,
        })
      case 'System':
        return Promise.resolve([])
    }
  })()

  return entityRows.map(toAuditSnapshot)
}

export type AuditFieldDiff = Record<string, { from: unknown; to: unknown }>

export function diffAuditSnapshots(
  beforeSnapshot: AuditSnapshot | null,
  afterSnapshot: AuditSnapshot | null,
): AuditFieldDiff {
  const fieldNames = new Set([
    ...Object.keys(beforeSnapshot ?? {}),
    ...Object.keys(afterSnapshot ?? {}),
  ])
  const fieldDiff: AuditFieldDiff = {}
  for (const fieldName of fieldNames) {
    const previousValue = beforeSnapshot?.[fieldName] ?? null
    const nextValue = afterSnapshot?.[fieldName] ?? null
    if (previousValue !== nextValue) fieldDiff[fieldName] = { from: previousValue, to: nextValue }
  }
  return fieldDiff
}
