import type { CartItem } from '@jewelry/shared'
import type { CreateOrderPayload } from '@/lib/api/orders'
import type { CheckoutAddressFormValues } from '../_components/checkout-address-schema'
import type { ShippingOptionId } from './shipping-options'

/**
 * Converts cart items and address form values into the CreateOrderPayload
 * expected by POST /api/orders. Separates email (contact only) from the
 * shipping address snapshot stored on the order.
 */
interface BuildOrderPayloadOptions {
  /** Selected shipping method. The API prices shipping from this id, not from shippingCost (#816). */
  shippingMethod?: ShippingOptionId
  /** Loyalty points the buyer chose to redeem. Server clamps. */
  loyaltyPointsToRedeem?: number
  /** Discount code the buyer entered. Server re-validates and computes amount. */
  discountCode?: string
  /** Gift / handwritten note (#521). Stored on the Order, shown to admin + echoed in confirmation email. */
  orderNote?: string
  /** Free gift-wrap toggle (#474). */
  isGiftWrapped?: boolean
  /** "Ship as a gift" — tells the packer to leave prices out of the box (#474). */
  hideGiftPrices?: boolean
}

export function buildOrderPayload(
  cartItems: CartItem[],
  formValues: CheckoutAddressFormValues,
  shippingCost: number,
  options: BuildOrderPayloadOptions = {},
): CreateOrderPayload {
  const { email, ...shippingAddress } = formValues

  const subtotal = cartItems.reduce((sum, cartItem) => sum + cartItem.price * cartItem.quantity, 0)
  const loyaltyDiscountUsd = (options.loyaltyPointsToRedeem ?? 0) / 100
  // Server re-validates against the user's real balance; this is the visible
  // expected total we send up-front for analytics + display consistency.
  const total = Math.max(0, Number((subtotal + shippingCost - loyaltyDiscountUsd).toFixed(2)))

  return {
    guestEmail: email,
    items: cartItems.map((cartItem) => ({
      productId: cartItem.productId,
      quantity: cartItem.quantity,
      price: cartItem.price,
    })),
    shippingAddress,
    subtotal,
    shippingCost,
    ...(options.shippingMethod ? { shippingMethod: options.shippingMethod } : {}),
    total,
    ...(options.loyaltyPointsToRedeem
      ? { loyaltyPointsToRedeem: options.loyaltyPointsToRedeem }
      : {}),
    ...(options.discountCode ? { discountCode: options.discountCode } : {}),
    ...(options.orderNote?.trim() ? { orderNote: options.orderNote.trim() } : {}),
    ...(options.isGiftWrapped ? { isGiftWrapped: true } : {}),
    ...(options.hideGiftPrices ? { hideGiftPrices: true } : {}),
    source: 'web',
  }
}
