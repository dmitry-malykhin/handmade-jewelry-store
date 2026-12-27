export const SHIPPING_METHOD_IDS = ['standard', 'express'] as const

export type ShippingMethodId = (typeof SHIPPING_METHOD_IDS)[number]

export const DEFAULT_SHIPPING_METHOD_ID: ShippingMethodId = 'standard'

export const FREE_STANDARD_SHIPPING_THRESHOLD_CENTS = 5_000

export interface ShippingRate {
  methodId: ShippingMethodId
  businessDaysMin: number
  businessDaysMax: number
  baseCostCents: number
  /** Minimum subtotal for free shipping. null = never free. */
  freeShippingThresholdCents: number | null
}

// Single table for the checkout display and the API's order total (#816): the server
// never trusts a shipping amount sent by the browser.
export const SHIPPING_RATES: readonly ShippingRate[] = [
  {
    methodId: 'standard',
    businessDaysMin: 5,
    businessDaysMax: 7,
    baseCostCents: 599,
    freeShippingThresholdCents: FREE_STANDARD_SHIPPING_THRESHOLD_CENTS,
  },
  {
    methodId: 'express',
    businessDaysMin: 2,
    businessDaysMax: 3,
    baseCostCents: 1_299,
    freeShippingThresholdCents: null,
  },
]

export function isShippingMethodId(value: unknown): value is ShippingMethodId {
  return typeof value === 'string' && (SHIPPING_METHOD_IDS as readonly string[]).includes(value)
}

export function findShippingRate(methodId: ShippingMethodId): ShippingRate {
  const shippingRate = SHIPPING_RATES.find((rate) => rate.methodId === methodId)
  if (!shippingRate) throw new Error(`Unknown shipping method: ${methodId}`)
  return shippingRate
}

export function calculateShippingCostCents(
  methodId: ShippingMethodId,
  subtotalCents: number,
): number {
  const shippingRate = findShippingRate(methodId)
  const isFreeShipping =
    shippingRate.freeShippingThresholdCents !== null &&
    subtotalCents >= shippingRate.freeShippingThresholdCents
  return isFreeShipping ? 0 : shippingRate.baseCostCents
}
