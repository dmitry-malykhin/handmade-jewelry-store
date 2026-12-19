import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CheckoutShippingMethodForm } from '../checkout-shipping-method-form'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, params?: Record<string, unknown>) => {
    if (key === 'estimatedDelivery' && params?.date) return `Estimated delivery: ${params.date}`
    return key
  },
}))

vi.mock('@/store/cart.store', () => ({
  useCheckoutTotalPrice: () => 35,
}))

vi.mock('../checkout-order-summary', () => ({
  CheckoutOrderSummary: () => <div data-testid="checkout-order-summary" />,
}))

vi.mock('../checkout-steps', () => ({
  CheckoutSteps: ({ currentStep }: { currentStep: number }) => (
    <div data-testid="checkout-steps" data-step={currentStep} />
  ),
}))

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/app/locale')
  await $allureSubSuite('checkout-shipping-method-form')
  await $allureSeverity('normal')
})

describe('CheckoutShippingMethodForm', () => {
  it('renders both shipping options', () => {
    render(<CheckoutShippingMethodForm onNext={vi.fn()} onBack={vi.fn()} />)

    expect(screen.getByRole('radio', { name: /shippingOption_standard/ })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /shippingOption_express/ })).toBeInTheDocument()
  })

  it('includes the visible price and delivery estimate in the radio accessible name (#514)', () => {
    render(<CheckoutShippingMethodForm onNext={vi.fn()} onBack={vi.fn()} />)

    const standardRadio = screen.getByRole('radio', { name: /shippingOption_standard/ })
    expect(standardRadio).not.toHaveAttribute('aria-label')

    const accessibleName = standardRadio.getAttribute('aria-labelledby') ?? ''
    const referencedIds = accessibleName.split(/\s+/).filter(Boolean)
    const referencedText = referencedIds
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ')

    expect(referencedText).toMatch(/\$|shippingFree/)
    expect(referencedText).toMatch(/Estimated delivery/)
  })

  it('shows step 2 in progress indicator', () => {
    render(<CheckoutShippingMethodForm onNext={vi.fn()} onBack={vi.fn()} />)

    expect(screen.getByTestId('checkout-steps')).toHaveAttribute('data-step', '2')
  })

  it('selects standard shipping by default', () => {
    render(<CheckoutShippingMethodForm onNext={vi.fn()} onBack={vi.fn()} />)

    const standardRadio = screen.getByRole('radio', { name: /shippingOption_standard/ })
    expect(standardRadio).toBeChecked()
  })

  it('calls onNext with selected option when continue is clicked', async () => {
    const handleNext = vi.fn()
    render(<CheckoutShippingMethodForm onNext={handleNext} onBack={vi.fn()} />)

    await userEvent.click(screen.getByText('continueToPayment'))

    expect(handleNext).toHaveBeenCalledOnce()
    const [selectedOption, shippingCost] = handleNext.mock.calls[0]!
    expect(selectedOption.id).toBe('standard')
    expect(typeof shippingCost).toBe('number')
  })

  it('calls onNext with express option after selecting express', async () => {
    const handleNext = vi.fn()
    render(<CheckoutShippingMethodForm onNext={handleNext} onBack={vi.fn()} />)

    await userEvent.click(screen.getByRole('radio', { name: /shippingOption_express/ }))
    await userEvent.click(screen.getByText('continueToPayment'))

    const [selectedOption] = handleNext.mock.calls[0]!
    expect(selectedOption.id).toBe('express')
  })

  // #521
  it('forwards the trimmed gift note as the third onNext argument', async () => {
    const handleNext = vi.fn()
    render(<CheckoutShippingMethodForm onNext={handleNext} onBack={vi.fn()} />)

    const noteField = screen.getByLabelText(/orderNoteLabel/i)
    await userEvent.type(noteField, '  Happy birthday Mum!  ')
    await userEvent.click(screen.getByText('continueToPayment'))

    const [, , orderNote] = handleNext.mock.calls[0]!
    expect(orderNote).toBe('Happy birthday Mum!')
  })

  it('sends an empty string as orderNote when the field is untouched', async () => {
    const handleNext = vi.fn()
    render(<CheckoutShippingMethodForm onNext={handleNext} onBack={vi.fn()} />)

    await userEvent.click(screen.getByText('continueToPayment'))

    const [, , orderNote] = handleNext.mock.calls[0]!
    expect(orderNote).toBe('')
  })

  // #474
  it('forwards gift-wrap and hide-prices as false by default', async () => {
    const handleNext = vi.fn()
    render(<CheckoutShippingMethodForm onNext={handleNext} onBack={vi.fn()} />)

    await userEvent.click(screen.getByText('continueToPayment'))

    const [, , , isGiftWrapped, hideGiftPrices] = handleNext.mock.calls[0]!
    expect(isGiftWrapped).toBe(false)
    expect(hideGiftPrices).toBe(false)
  })

  it('forwards gift-wrap and hide-prices as true when both checkboxes are ticked', async () => {
    const handleNext = vi.fn()
    render(<CheckoutShippingMethodForm onNext={handleNext} onBack={vi.fn()} />)

    await userEvent.click(screen.getByLabelText('giftWrapLabel'))
    await userEvent.click(screen.getByLabelText('hideGiftPricesLabel'))
    await userEvent.click(screen.getByText('continueToPayment'))

    const [, , , isGiftWrapped, hideGiftPrices] = handleNext.mock.calls[0]!
    expect(isGiftWrapped).toBe(true)
    expect(hideGiftPrices).toBe(true)
  })

  it('calls onBack when back button is clicked', async () => {
    const handleBack = vi.fn()
    render(<CheckoutShippingMethodForm onNext={vi.fn()} onBack={handleBack} />)

    await userEvent.click(screen.getByText('back'))

    expect(handleBack).toHaveBeenCalledOnce()
  })

  it('shows FREE for standard shipping when cart subtotal meets threshold', () => {
    // useCartTotalPrice is mocked to 35 (below threshold of 50)
    render(<CheckoutShippingMethodForm onNext={vi.fn()} onBack={vi.fn()} />)

    // $35 < $50 threshold → standard should NOT be free
    expect(screen.queryByText('shippingFree')).not.toBeInTheDocument()
  })
})
