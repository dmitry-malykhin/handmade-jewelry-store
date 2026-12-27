import {
  DEFAULT_SHIPPING_METHOD_ID,
  SHIPPING_RATES,
  calculateShippingCostCents,
  type ShippingMethodId,
} from '@jewelry/shared'
import { FREE_SHIPPING_THRESHOLD } from '@/lib/pricing-constants'

export { FREE_SHIPPING_THRESHOLD }

export type ShippingOptionId = ShippingMethodId

export interface ShippingOption {
  id: ShippingOptionId
  businessDaysMin: number
  businessDaysMax: number
  baseCost: number
  /** Minimum subtotal for free shipping. null = never free. */
  freeThreshold: number | null
}

export const DEFAULT_SHIPPING_OPTION_ID: ShippingOptionId = DEFAULT_SHIPPING_METHOD_ID

export const SHIPPING_OPTIONS: ShippingOption[] = SHIPPING_RATES.map((shippingRate) => ({
  id: shippingRate.methodId,
  businessDaysMin: shippingRate.businessDaysMin,
  businessDaysMax: shippingRate.businessDaysMax,
  baseCost: shippingRate.baseCostCents / 100,
  freeThreshold:
    shippingRate.freeShippingThresholdCents === null
      ? null
      : shippingRate.freeShippingThresholdCents / 100,
}))

// Same function the API uses for the order total, so the price shown is the price charged.
export function calculateShippingCost(option: ShippingOption, subtotal: number): number {
  return calculateShippingCostCents(option.id, Math.round(subtotal * 100)) / 100
}
