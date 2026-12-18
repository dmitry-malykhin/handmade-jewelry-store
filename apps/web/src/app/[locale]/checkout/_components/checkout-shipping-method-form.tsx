'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { useCheckoutTotalPrice } from '@/store/cart.store'
import {
  SHIPPING_OPTIONS,
  calculateShippingCost,
  type ShippingOption,
  type ShippingOptionId,
} from '../_lib/shipping-options'
import {
  calculateEstimatedDelivery,
  formatDeliveryRange,
} from '../_lib/calculate-estimated-delivery'
import { CheckoutOrderSummary } from './checkout-order-summary'
import { CheckoutSteps } from './checkout-steps'

interface CheckoutShippingMethodFormProps {
  onNext: (
    selectedOption: ShippingOption,
    shippingCost: number,
    orderNote: string,
    isGiftWrapped: boolean,
    hideGiftPrices: boolean,
  ) => void
  onBack: () => void
  initialOrderNote?: string
  initialIsGiftWrapped?: boolean
  initialHideGiftPrices?: boolean
}

const ORDER_NOTE_MAX_LENGTH = 500

interface ShippingOptionViewModel {
  option: ShippingOption
  shippingCost: number
  isFree: boolean
  deliveryRange: string
}

export function CheckoutShippingMethodForm({
  onNext,
  onBack,
  initialOrderNote = '',
  initialIsGiftWrapped = false,
  initialHideGiftPrices = false,
}: CheckoutShippingMethodFormProps) {
  const t = useTranslations('checkoutPage')
  const cartSubtotal = useCheckoutTotalPrice()
  const [selectedOptionId, setSelectedOptionId] = useState<ShippingOptionId>('standard')
  const [orderNote, setOrderNote] = useState<string>(initialOrderNote)
  const [isGiftWrapped, setIsGiftWrapped] = useState<boolean>(initialIsGiftWrapped)
  const [hideGiftPrices, setHideGiftPrices] = useState<boolean>(initialHideGiftPrices)

  // Precompute display data for each option — avoids redundant calls inside map
  const shippingOptionViewModels = useMemo<ShippingOptionViewModel[]>(
    () =>
      SHIPPING_OPTIONS.map((option) => {
        const shippingCost = calculateShippingCost(option, cartSubtotal)
        const delivery = calculateEstimatedDelivery(option.businessDaysMin, option.businessDaysMax)
        return {
          option,
          shippingCost,
          isFree: shippingCost === 0,
          deliveryRange: formatDeliveryRange(delivery.earliest, delivery.latest),
        }
      }),
    [cartSubtotal],
  )

  const selectedViewModel = shippingOptionViewModels.find((vm) => vm.option.id === selectedOptionId)
  // selectedOptionId is always valid — initialised to 'standard' which exists in SHIPPING_OPTIONS
  const resolvedViewModel = selectedViewModel ?? shippingOptionViewModels[0]

  function handleContinue() {
    if (resolvedViewModel) {
      onNext(
        resolvedViewModel.option,
        resolvedViewModel.shippingCost,
        orderNote.trim(),
        isGiftWrapped,
        hideGiftPrices,
      )
    }
  }

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
      <div className="lg:col-span-2">
        <CheckoutSteps currentStep={2} />

        <fieldset>
          <legend className="mb-4 text-lg font-semibold text-foreground">
            {t('shippingMethodTitle')}
          </legend>

          <ul role="list" className="space-y-3">
            {shippingOptionViewModels.map(({ option, shippingCost, isFree, deliveryRange }) => {
              const isSelected = selectedOptionId === option.id

              const inputId = `shippingMethod-${option.id}`
              const nameId = `${inputId}-name`
              const priceId = `${inputId}-price`
              const etaId = `${inputId}-eta`

              return (
                <li key={option.id}>
                  <label
                    htmlFor={inputId}
                    className={cn(
                      'flex cursor-pointer items-start gap-4 rounded-lg border p-4 transition-colors',
                      isSelected
                        ? 'border-primary bg-primary/5'
                        : 'border-border bg-card hover:bg-accent',
                    )}
                  >
                    <input
                      id={inputId}
                      type="radio"
                      name="shippingMethod"
                      value={option.id}
                      checked={isSelected}
                      onChange={() => setSelectedOptionId(option.id)}
                      aria-labelledby={`${nameId} ${priceId} ${etaId}`}
                      className="mt-1 accent-primary"
                    />
                    <div className="flex flex-1 flex-col gap-0.5">
                      <div className="flex items-center justify-between">
                        <span id={nameId} className="font-medium text-foreground">
                          {t(`shippingOption_${option.id}`)}
                        </span>
                        <data
                          id={priceId}
                          value={shippingCost}
                          className="font-semibold text-foreground"
                        >
                          {isFree ? (
                            <span className="text-green-600 dark:text-green-400">
                              {t('shippingFree')}
                            </span>
                          ) : (
                            `$${shippingCost.toFixed(2)}`
                          )}
                        </data>
                      </div>
                      <p id={etaId} className="text-sm text-muted-foreground">
                        {t('estimatedDelivery', { date: deliveryRange })}
                      </p>
                    </div>
                  </label>
                </li>
              )
            })}
          </ul>
        </fieldset>

        <div className="mt-8">
          <label htmlFor="orderNote" className="mb-2 block text-sm font-medium text-foreground">
            {t('orderNoteLabel')}
          </label>
          <textarea
            id="orderNote"
            name="orderNote"
            rows={3}
            maxLength={ORDER_NOTE_MAX_LENGTH}
            value={orderNote}
            onChange={(event) => setOrderNote(event.target.value)}
            placeholder={t('orderNotePlaceholder')}
            className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            {t('orderNoteHelper', { count: ORDER_NOTE_MAX_LENGTH - orderNote.length })}
          </p>
        </div>

        {/* #474: free gift-wrap + "ship as gift" (hide prices) toggles —
            distinct from the orderNote textarea above (#521), which only
            captures the message, not fulfillment instructions. */}
        <fieldset className="mt-6 space-y-3">
          <legend className="mb-1 text-sm font-medium text-foreground">
            {t('giftOptionsTitle')}
          </legend>
          <label htmlFor="isGiftWrapped" className="flex items-start gap-2 text-sm text-foreground">
            <input
              id="isGiftWrapped"
              type="checkbox"
              checked={isGiftWrapped}
              onChange={(event) => setIsGiftWrapped(event.target.checked)}
              className="mt-0.5 size-4 shrink-0 rounded border-input accent-primary"
            />
            <span>{t('giftWrapLabel')}</span>
          </label>
          <label
            htmlFor="hideGiftPrices"
            className="flex items-start gap-2 text-sm text-foreground"
          >
            <input
              id="hideGiftPrices"
              type="checkbox"
              checked={hideGiftPrices}
              onChange={(event) => setHideGiftPrices(event.target.checked)}
              className="mt-0.5 size-4 shrink-0 rounded border-input accent-primary"
            />
            <span>{t('hideGiftPricesLabel')}</span>
          </label>
        </fieldset>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row-reverse">
          <Button size="lg" className="w-full sm:w-auto sm:min-w-48" onClick={handleContinue}>
            {t('continueToPayment')}
          </Button>
          <Button
            variant="ghost"
            size="lg"
            className="w-full sm:w-auto"
            onClick={onBack}
            aria-label={t('backToShippingAddress')}
          >
            {t('back')}
          </Button>
        </div>
      </div>

      {/* Pass selectedOption so sidebar shows correct delivery dates */}
      <CheckoutOrderSummary
        shippingCost={resolvedViewModel?.shippingCost}
        selectedOption={resolvedViewModel?.option}
      />
    </div>
  )
}
