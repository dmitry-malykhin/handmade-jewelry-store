'use client'

import { useMutation } from '@tanstack/react-query'
import { useRouter } from '@/i18n/navigation'
import { createOrder } from '@/lib/api/orders'
import { rememberGuestOrderAccessToken } from '@/lib/checkout/order-access-token'
import { useCheckoutItems } from '@/store/cart.store'
import { useAuthStore } from '@/store/auth.store'
import { buildOrderPayload } from '../../_lib/build-order-payload'
import type { ShippingOptionId } from '../../_lib/shipping-options'
import type { CheckoutAddressFormValues } from '../checkout-address-schema'

interface SubmitCheckoutOrderArgs {
  addressValues: CheckoutAddressFormValues
  shippingCost: number
  shippingMethod?: ShippingOptionId
}

export function useSubmitCheckoutOrder() {
  const router = useRouter()
  const checkoutItems = useCheckoutItems()
  const accessToken = useAuthStore((state) => state.accessToken)

  const mutation = useMutation({
    mutationFn: ({ addressValues, shippingCost, shippingMethod }: SubmitCheckoutOrderArgs) => {
      const orderPayload = buildOrderPayload(checkoutItems, addressValues, shippingCost, {
        shippingMethod,
      })
      // Fresh key per user-triggered submit so a retry after a network error
      // collapses to the same row instead of creating a second order.
      const idempotencyKey = crypto.randomUUID()
      return createOrder(orderPayload, accessToken, idempotencyKey)
    },
    onSuccess: (createdOrder) => {
      if (createdOrder.accessToken) {
        rememberGuestOrderAccessToken(createdOrder.id, createdOrder.accessToken)
      }
      router.push(`/checkout/confirmation/${createdOrder.id}`)
    },
  })

  return {
    submitOrder: mutation.mutate,
    isSubmitting: mutation.isPending,
    submitError: mutation.error,
  }
}
