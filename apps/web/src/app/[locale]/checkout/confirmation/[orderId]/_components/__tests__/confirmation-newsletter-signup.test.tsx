import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@/test-utils'
import { ConfirmationNewsletterSignup } from '../confirmation-newsletter-signup'
import * as newsletterApi from '@/lib/api/newsletter'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

vi.mock('next/navigation', () => ({
  usePathname: () => '/en/checkout/confirmation/order-1',
}))

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/checkout/confirmation')
  await $allureSubSuite('newsletter-signup')
  await $allureSeverity('normal')
})

describe('ConfirmationNewsletterSignup', () => {
  beforeEach(() => {
    vi.spyOn(newsletterApi, 'subscribeToNewsletter').mockResolvedValue({
      status: 'pending-confirmation',
    })
  })

  it('renders the heading and pre-fills the guest email', () => {
    render(<ConfirmationNewsletterSignup email="guest@example.com" />)

    expect(
      screen.getByRole('heading', { name: /get 10% off your next order/i }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Email address')).toHaveValue('guest@example.com')
  })
})
