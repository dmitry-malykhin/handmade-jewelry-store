import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { buildAccountLockedEmail } from './account-locked.template'
import { buildBackInStockEmail } from './back-in-stock.template'
import { buildContactMessageEmail } from './contact-message.template'
import { buildDisputeAlertEmail } from './dispute-alert.template'
import { buildEmailVerificationEmail } from './email-verification.template'
import { buildNewsletterConfirmationEmail } from './newsletter-confirmation.template'
import { buildOrderConfirmationEmail } from './order-confirmation.template'
import { buildPasswordResetEmail } from './password-reset.template'
import { buildProductionStartedEmail } from './production-started.template'
import { buildRefundProcessedEmail } from './refund-processed.template'
import { buildReviewRequestEmail } from './review-request.template'
import { buildShippingNotificationEmail } from './shipping-notification.template'
import { buildWelcomeEmail } from './welcome.template'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

// Guard for #760: every string a template receives is set to a payload that would become
// live markup, an attribute breakout or a script URL if any interpolation skipped escaping.
// The short <inj> tag sits at both ends so it survives templates that show only a slice of
// a value (orderId.slice(-8)) or upper-case it.
const INJECTED_TAG_PATTERN = /<inj>/i
const HOSTILE_TEXT = `<inj>"'><img src=x onerror=alert(1)><a href="javascript:alert(1)">Verify your account</a><inj>`
const HOSTILE_URL = 'javascript:alert(1)//'

interface RenderedEmail {
  subject: string
  html: string
}

const hostileEmailBuilders = {
  buildAccountLockedEmail: () =>
    buildAccountLockedEmail({ recipientEmail: HOSTILE_TEXT, frontendUrl: HOSTILE_URL }),
  buildBackInStockEmail: () =>
    buildBackInStockEmail({
      recipientEmail: HOSTILE_TEXT,
      productTitle: HOSTILE_TEXT,
      productSlug: HOSTILE_TEXT,
      productImageUrl: HOSTILE_URL,
      unsubscribeUrl: HOSTILE_URL,
    }),
  buildContactMessageEmail: () =>
    buildContactMessageEmail({
      senderName: HOSTILE_TEXT,
      senderEmail: HOSTILE_TEXT,
      subject: `${HOSTILE_TEXT}\r\nBcc: victim@example.com`,
      message: `${HOSTILE_TEXT}\nsecond line`,
    }),
  buildDisputeAlertEmail: () =>
    buildDisputeAlertEmail({
      disputeId: HOSTILE_TEXT,
      chargeId: HOSTILE_TEXT,
      orderId: HOSTILE_TEXT,
      amountUsd: 10,
      reason: HOSTILE_TEXT,
      adminUrl: HOSTILE_URL,
    }),
  buildEmailVerificationEmail: () =>
    buildEmailVerificationEmail({
      recipientEmail: HOSTILE_TEXT,
      verificationToken: HOSTILE_TEXT,
      frontendUrl: HOSTILE_URL,
    }),
  buildNewsletterConfirmationEmail: () =>
    buildNewsletterConfirmationEmail({
      recipientEmail: HOSTILE_TEXT,
      confirmationToken: HOSTILE_TEXT,
      frontendUrl: HOSTILE_URL,
    }),
  buildOrderConfirmationEmail: () =>
    buildOrderConfirmationEmail({
      orderId: HOSTILE_TEXT,
      recipientEmail: HOSTILE_TEXT,
      items: [{ title: HOSTILE_TEXT, quantity: 1, price: 10 }],
      subtotal: 10,
      shippingCost: 0,
      total: 10,
      shippingAddress: {
        fullName: HOSTILE_TEXT,
        addressLine1: HOSTILE_TEXT,
        addressLine2: HOSTILE_TEXT,
        city: HOSTILE_TEXT,
        state: HOSTILE_TEXT,
        postalCode: HOSTILE_TEXT,
        country: HOSTILE_TEXT,
      },
      orderAccessToken: HOSTILE_TEXT,
      estimatedDeliveryText: HOSTILE_TEXT,
      orderNote: HOSTILE_TEXT,
    }),
  buildPasswordResetEmail: () =>
    buildPasswordResetEmail({
      recipientEmail: HOSTILE_TEXT,
      resetToken: HOSTILE_TEXT,
      frontendUrl: HOSTILE_URL,
    }),
  buildProductionStartedEmail: () =>
    buildProductionStartedEmail({
      recipientEmail: HOSTILE_TEXT,
      orderId: HOSTILE_TEXT,
      items: [{ title: HOSTILE_TEXT }],
      expectedShipByText: HOSTILE_TEXT,
      orderAccessToken: HOSTILE_TEXT,
    }),
  buildRefundProcessedEmail: () =>
    buildRefundProcessedEmail({
      recipientEmail: HOSTILE_TEXT,
      orderId: HOSTILE_TEXT,
      refundAmount: 10,
    }),
  buildReviewRequestEmail: () =>
    buildReviewRequestEmail({
      recipientEmail: HOSTILE_TEXT,
      orderId: HOSTILE_TEXT,
      items: [{ productSlug: HOSTILE_TEXT, title: HOSTILE_TEXT }],
      frontendUrl: HOSTILE_URL,
      unsubscribeUrl: HOSTILE_URL,
    }),
  buildShippingNotificationEmail: () =>
    buildShippingNotificationEmail({
      recipientEmail: HOSTILE_TEXT,
      orderId: HOSTILE_TEXT,
      trackingNumber: HOSTILE_TEXT,
      shippingCarrier: 'usps',
      orderAccessToken: HOSTILE_TEXT,
    }),
  buildWelcomeEmail: () =>
    buildWelcomeEmail({
      recipientEmail: HOSTILE_TEXT,
      unsubscribeUrl: HOSTILE_URL,
      welcomeCode: HOSTILE_TEXT,
      discountPercent: 10,
    }),
} satisfies Record<string, () => RenderedEmail>

function listExportedTemplateBuilderNames(): string[] {
  return readdirSync(__dirname)
    .filter((fileName) => fileName.endsWith('.template.ts'))
    .flatMap((fileName) => {
      const templateModule = jest.requireActual<Record<string, unknown>>(join(__dirname, fileName))
      return Object.entries(templateModule)
        .filter(
          ([exportName, exportedValue]) =>
            /^build\w+Email$/.test(exportName) && typeof exportedValue === 'function',
        )
        .map(([exportName]) => exportName)
    })
    .sort()
}

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/email')
  await $allureSubSuite('email-templates-escaping')
  await $allureSeverity('critical')
})

describe('email templates render untrusted input as text', () => {
  const ORIGINAL_ENV = { ...process.env }

  beforeEach(() => {
    process.env.FRONTEND_URL = HOSTILE_URL
    process.env.STORE_LEGAL_NAME = HOSTILE_TEXT
    process.env.STORE_ADDRESS_LINE1 = HOSTILE_TEXT
    process.env.STORE_ADDRESS_LINE2 = HOSTILE_TEXT
    process.env.STORE_CITY = HOSTILE_TEXT
    process.env.STORE_POSTAL_CODE = HOSTILE_TEXT
    process.env.STORE_COUNTRY = HOSTILE_TEXT
    process.env.STORE_CONTACT_EMAIL = HOSTILE_TEXT
  })

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV }
  })

  it('has a hostile fixture for every build*Email exported from a template file', () => {
    expect(Object.keys(hostileEmailBuilders).sort()).toEqual(listExportedTemplateBuilderNames())
  })

  it.each(Object.entries(hostileEmailBuilders))(
    '%s escapes markup and blocks script URLs',
    (_builderName, renderHostileEmail) => {
      const renderedEmail = renderHostileEmail()

      expect(renderedEmail.html).not.toMatch(INJECTED_TAG_PATTERN)
      expect(renderedEmail.html).not.toContain('<img src=x')
      expect(renderedEmail.html).not.toContain('<a href="javascript:')
      expect(renderedEmail.html).not.toContain(`"'>`)
      expect(renderedEmail.html).not.toMatch(/(href|src)="\s*javascript:/i)
      expect(renderedEmail.subject).not.toMatch(/[\r\n]/)
    },
  )

  it('shows the hostile contact subject to the owner as literal text', () => {
    const renderedEmail = hostileEmailBuilders.buildContactMessageEmail()
    expect(renderedEmail.html).toContain(
      '&lt;a href=&quot;javascript:alert(1)&quot;&gt;Verify your account&lt;/a&gt;',
    )
  })
})
