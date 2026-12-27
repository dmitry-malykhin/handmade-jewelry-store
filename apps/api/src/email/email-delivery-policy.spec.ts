import {
  decideEmailDelivery,
  isRecipientAllowlisted,
  parseRecipientAllowlist,
  readRecipientDomain,
  type EmailDeliveryPolicy,
} from './email-delivery-policy'

const customerEmail = {
  to: 'Customer@Gmail.com',
  subject: 'Order confirmed',
  html: '<p>Thanks</p>',
}

function buildPolicy(policyOverrides: Partial<EmailDeliveryPolicy>): EmailDeliveryPolicy {
  return {
    deploymentEnvironment: 'staging',
    recipientAllowlist: [],
    redirectRecipient: undefined,
    ...policyOverrides,
  }
}

describe('parseRecipientAllowlist', () => {
  it('splits on commas, trims, lower-cases and drops empty entries', () => {
    expect(parseRecipientAllowlist(' Owner@Shop.dev, @QA.test ,,')).toEqual([
      'owner@shop.dev',
      '@qa.test',
    ])
  })

  it('returns an empty list when the variable is unset', () => {
    expect(parseRecipientAllowlist(undefined)).toEqual([])
  })
})

describe('isRecipientAllowlisted', () => {
  it('matches a full address case-insensitively', () => {
    expect(isRecipientAllowlisted('OWNER@shop.dev', ['owner@shop.dev'])).toBe(true)
  })

  it('matches an @domain suffix but not a look-alike domain', () => {
    expect(isRecipientAllowlisted('qa1@qa.test', ['@qa.test'])).toBe(true)
    expect(isRecipientAllowlisted('qa1@evilqa.test', ['@qa.test'])).toBe(false)
  })
})

describe('readRecipientDomain', () => {
  it('returns only the lower-cased domain', () => {
    expect(readRecipientDomain('Customer@Gmail.com')).toBe('gmail.com')
  })
})

describe('decideEmailDelivery', () => {
  it('delivers unchanged to anyone in production', () => {
    expect(
      decideEmailDelivery(customerEmail, buildPolicy({ deploymentEnvironment: 'production' })),
    ).toEqual({ action: 'deliver', email: customerEmail, isRedirected: false })
  })

  it('suppresses a non-allowlisted recipient outside production when no redirect is set', () => {
    expect(decideEmailDelivery(customerEmail, buildPolicy({}))).toEqual({ action: 'suppress' })
  })

  it('suppresses everything outside production with an empty allowlist', () => {
    const ownerEmail = { ...customerEmail, to: 'owner@shop.dev' }

    expect(decideEmailDelivery(ownerEmail, buildPolicy({ recipientAllowlist: [] }))).toEqual({
      action: 'suppress',
    })
  })

  it('delivers to an allowlisted recipient with the environment in the subject', () => {
    const allowedDecision = decideEmailDelivery(
      customerEmail,
      buildPolicy({ recipientAllowlist: ['@gmail.com'] }),
    )

    expect(allowedDecision).toEqual({
      action: 'deliver',
      email: { ...customerEmail, subject: '[staging] Order confirmed' },
      isRedirected: false,
    })
  })

  it('labels local development runs as [dev]', () => {
    const localDecision = decideEmailDelivery(
      customerEmail,
      buildPolicy({ deploymentEnvironment: 'development', recipientAllowlist: ['@gmail.com'] }),
    )

    expect(localDecision.action === 'deliver' && localDecision.email.subject).toBe(
      '[dev] Order confirmed',
    )
  })

  it('redirects a non-allowlisted recipient and names the escaped original address in the body', () => {
    const redirectedDecision = decideEmailDelivery(
      { ...customerEmail, to: '<script>@x.test' },
      buildPolicy({ redirectRecipient: 'qa@shop.dev' }),
    )

    expect(redirectedDecision.action).toBe('deliver')
    if (redirectedDecision.action !== 'deliver') return
    expect(redirectedDecision.isRedirected).toBe(true)
    expect(redirectedDecision.email.to).toBe('qa@shop.dev')
    expect(redirectedDecision.email.subject).toBe('[staging] Order confirmed')
    expect(redirectedDecision.email.html).toContain('Redirected from &lt;script&gt;@x.test')
    expect(redirectedDecision.email.html).toContain('<p>Thanks</p>')
  })
})
