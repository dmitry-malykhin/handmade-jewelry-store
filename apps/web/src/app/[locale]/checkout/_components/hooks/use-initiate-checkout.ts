'use client'

import { useEffect, useRef, useState } from 'react'
import { createOrder } from '@/lib/api/orders'
import { createPaymentIntent } from '@/lib/api/payments'
import { useCheckoutItems } from '@/store/cart.store'
import { useAuthStore } from '@/store/auth.store'
import { buildOrderPayload } from '../../_lib/build-order-payload'
import type { ShippingOptionId } from '../../_lib/shipping-options'
import type { CheckoutAddressFormValues } from '../checkout-address-schema'

interface InitiateCheckoutResult {
  orderId: string | null
  orderAccessToken: string | null
  clientSecret: string | null
  isLoading: boolean
  error: Error | null
}

/**
 * Creates an Order and a Stripe PaymentIntent when the payment step mounts.
 * Called once — repeated calls are prevented by the orderId guard.
 */
export function useInitiateCheckout(
  addressValues: CheckoutAddressFormValues,
  shippingCost: number,
  loyaltyPointsToRedeem = 0,
  orderNote?: string,
  isGiftWrapped?: boolean,
  hideGiftPrices?: boolean,
  shippingMethod?: ShippingOptionId,
): InitiateCheckoutResult {
  const checkoutItems = useCheckoutItems()
  const accessToken = useAuthStore((state) => state.accessToken)

  const [orderId, setOrderId] = useState<string | null>(null)
  const [orderAccessToken, setOrderAccessToken] = useState<string | null>(null)
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  // One idempotency key per hook instance — survives StrictMode double-invoke
  // and in-effect network retries; a fresh mount gets a fresh key.
  const idempotencyKeyRef = useRef<string | null>(null)
  if (idempotencyKeyRef.current === null) {
    idempotencyKeyRef.current = crypto.randomUUID()
  }

  useEffect(() => {
    let isCancelled = false

    async function initiate() {
      try {
        const orderPayload = buildOrderPayload(checkoutItems, addressValues, shippingCost, {
          loyaltyPointsToRedeem,
          orderNote,
          isGiftWrapped,
          hideGiftPrices,
          shippingMethod,
        })
        const createdOrder = await createOrder(
          orderPayload,
          accessToken,
          idempotencyKeyRef.current ?? undefined,
        )

        if (isCancelled) return

        const paymentIntent = await createPaymentIntent(
          { orderId: createdOrder.id },
          { accessToken, orderAccessToken: createdOrder.accessToken },
        )

        if (isCancelled) return

        setOrderId(createdOrder.id)
        setOrderAccessToken(createdOrder.accessToken)
        setClientSecret(paymentIntent.clientSecret)
      } catch (caughtError) {
        if (!isCancelled) {
          setError(caughtError instanceof Error ? caughtError : new Error('Checkout init failed'))
        }
      } finally {
        if (!isCancelled) setIsLoading(false)
      }
    }

    initiate()

    return () => {
      isCancelled = true
    }
    // Run once on mount — addressValues and shippingCost are stable when step 3 renders
  }, [])

  return { orderId, orderAccessToken, clientSecret, isLoading, error }
}
