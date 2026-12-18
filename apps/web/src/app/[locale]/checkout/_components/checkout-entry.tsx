'use client'

import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/store/auth.store'
import { useCheckoutItems, useCheckoutTotalPrice } from '@/store/cart.store'
import { trackCheckoutStarted } from '@/lib/analytics/posthog'
import { trackBeginCheckout } from '@/lib/analytics/gtag'
import { trackFbInitiateCheckout } from '@/lib/analytics/fbq'
import { klaviyoStartedCheckout } from '@/lib/analytics/klaviyo'
import { CheckoutAddressForm } from './checkout-address-form'
import { CheckoutShippingMethodForm } from './checkout-shipping-method-form'
import { LoyaltyRedeemSection } from './loyalty-redeem-section'
import type { CheckoutAddressFormValues } from './checkout-address-schema'
import type { ShippingOption } from '../_lib/shipping-options'

// Stripe Elements pulls ~165 KiB of stripe.js — dynamic-import so it only
// downloads when the user actually reaches the payment step (#365).
const CheckoutPaymentForm = dynamic(
  () => import('./checkout-payment-form').then((mod) => mod.CheckoutPaymentForm),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-4" aria-busy="true" aria-label="Loading payment form">
        <div className="h-40 animate-pulse rounded-lg bg-muted" />
        <div className="h-10 animate-pulse rounded-md bg-muted" />
      </div>
    ),
  },
)

type CheckoutPath = 'guest' | 'auth' | null
type CheckoutStep = 1 | 2 | 3

interface CheckoutFlowState {
  path: CheckoutPath
  step: CheckoutStep
  addressValues: CheckoutAddressFormValues | null
  selectedShippingOption: ShippingOption | null
  resolvedShippingCost: number
  /** Loyalty points the user applied on the shipping step. */
  loyaltyPointsToRedeem: number
  /** Gift / handwritten note entered on the shipping step (#521). */
  orderNote: string
  /** Gift options chosen on the shipping step (#474). */
  isGiftWrapped: boolean
  hideGiftPrices: boolean
}

export function CheckoutEntry() {
  const t = useTranslations('checkoutPage')
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const cartItems = useCheckoutItems()
  const cartSubtotal = useCheckoutTotalPrice()
  const checkoutStartedFired = useRef(false)

  const [flowState, setFlowState] = useState<CheckoutFlowState>({
    path: null,
    step: 1,
    addressValues: null,
    selectedShippingOption: null,
    resolvedShippingCost: 0,
    loyaltyPointsToRedeem: 0,
    orderNote: '',
    isGiftWrapped: false,
    hideGiftPrices: false,
  })

  // Fire checkout_started once per checkout session — only after the cart is
  // confirmed non-empty (avoids firing on an immediate redirect-to-cart case
  // before users have hydrated their cart from localStorage).
  useEffect(() => {
    if (checkoutStartedFired.current) return
    if (cartItems.length === 0) return
    const itemCount = cartItems.reduce((sum, cartItem) => sum + cartItem.quantity, 0)
    const trackerItems = cartItems.map((cartItem) => ({
      productId: cartItem.productId,
      title: cartItem.title,
      price: cartItem.price,
      quantity: cartItem.quantity,
    }))
    trackCheckoutStarted({ cartItemCount: itemCount, cartTotalUsd: cartSubtotal })
    trackBeginCheckout(cartSubtotal, trackerItems)
    trackFbInitiateCheckout(itemCount, cartSubtotal)
    klaviyoStartedCheckout(trackerItems, cartSubtotal)
    checkoutStartedFired.current = true
  }, [cartItems, cartSubtotal])

  // Skip the guest/sign-in gateway for authenticated users — they're already
  // identified, asking them to "continue as guest or sign in" is redundant
  // friction (especially via the Buy Now flow from /account/wishlist where the
  // user must be logged in to even be there).
  // Auth state lives in localStorage; isAuthenticated is `false` on first
  // render and flips after rehydration, so this effect runs once on hydration.
  useEffect(() => {
    if (isAuthenticated && flowState.path === null) {
      setFlowState((prev) => ({ ...prev, path: 'auth' }))
    }
  }, [isAuthenticated, flowState.path])

  function handleGuestSelected() {
    setFlowState((prev) => ({ ...prev, path: 'guest', step: 1 }))
  }

  function handleAddressCompleted(addressValues: CheckoutAddressFormValues) {
    setFlowState((prev) => ({ ...prev, addressValues, step: 2 }))
  }

  function handleShippingMethodCompleted(
    selectedShippingOption: ShippingOption,
    resolvedShippingCost: number,
    orderNote: string,
    isGiftWrapped: boolean,
    hideGiftPrices: boolean,
  ) {
    setFlowState((prev) => ({
      ...prev,
      selectedShippingOption,
      resolvedShippingCost,
      orderNote,
      isGiftWrapped,
      hideGiftPrices,
      step: 3,
    }))
  }

  function handleBackToAddressForm() {
    setFlowState((prev) => ({ ...prev, step: 1 }))
  }

  function handleBackToShippingMethod() {
    setFlowState((prev) => ({ ...prev, step: 2 }))
  }

  // Both 'guest' and 'auth' use the same form sequence today. They differ only
  // semantically: 'auth' came from a logged-in user (gateway was skipped). When
  // saved-address auto-fill / loyalty wiring lands, 'auth' will diverge.
  if (flowState.path === 'guest' || flowState.path === 'auth') {
    if (flowState.step === 1) {
      return (
        <CheckoutAddressForm
          defaultValues={flowState.addressValues ?? undefined}
          onNext={handleAddressCompleted}
        />
      )
    }

    if (flowState.step === 2) {
      return (
        <div className="space-y-6">
          <LoyaltyRedeemSection
            subtotalUsd={cartSubtotal}
            appliedPoints={flowState.loyaltyPointsToRedeem}
            onAppliedPointsChange={(points) =>
              setFlowState((prev) => ({ ...prev, loyaltyPointsToRedeem: points }))
            }
          />
          <CheckoutShippingMethodForm
            onNext={handleShippingMethodCompleted}
            onBack={handleBackToAddressForm}
            initialOrderNote={flowState.orderNote}
            initialIsGiftWrapped={flowState.isGiftWrapped}
            initialHideGiftPrices={flowState.hideGiftPrices}
          />
        </div>
      )
    }

    if (flowState.step === 3 && flowState.addressValues) {
      return (
        <CheckoutPaymentForm
          addressValues={flowState.addressValues}
          shippingCost={flowState.resolvedShippingCost}
          selectedShippingOption={flowState.selectedShippingOption ?? undefined}
          loyaltyPointsToRedeem={flowState.loyaltyPointsToRedeem}
          orderNote={flowState.orderNote}
          isGiftWrapped={flowState.isGiftWrapped}
          hideGiftPrices={flowState.hideGiftPrices}
          onBack={handleBackToShippingMethod}
        />
      )
    }
  }

  // Gateway screen — choose guest or sign in
  return (
    <div className="mx-auto max-w-md py-8">
      <h1 className="mb-2 text-2xl font-semibold text-foreground">{t('entryTitle')}</h1>
      <p className="mb-8 text-muted-foreground">{t('entrySubtitle')}</p>

      <div className="space-y-4">
        {/* Guest path — primary CTA */}
        <div className="rounded-lg border border-border bg-card p-6">
          <h2 className="mb-1 font-semibold text-foreground">{t('guestTitle')}</h2>
          <p className="mb-4 text-sm text-muted-foreground">{t('guestDescription')}</p>
          <Button className="w-full" size="lg" onClick={handleGuestSelected}>
            {t('continueAsGuest')}
          </Button>
        </div>

        {/* Auth path — secondary */}
        <div className="rounded-lg border border-border bg-card p-6">
          <h2 className="mb-1 font-semibold text-foreground">{t('authTitle')}</h2>
          <p className="mb-4 text-sm text-muted-foreground">{t('authDescription')}</p>
          <Button variant="outline" className="w-full" size="lg" asChild>
            <Link href="/login">{t('signIn')}</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}
