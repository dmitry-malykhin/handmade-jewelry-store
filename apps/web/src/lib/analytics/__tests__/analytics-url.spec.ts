import { describe, expect, it } from 'vitest'
import {
  buildAnalyticsPagePath,
  buildGtagBootstrapScript,
  hasSecretBearingQuery,
  isSecretBearingPath,
  removeSecretBearingQueryParams,
  sanitizeAnalyticsUrl,
} from '../analytics-url'
import { sanitizePostHogEventUrls } from '../posthog'

describe('sanitizeAnalyticsUrl (#819)', () => {
  it('drops a password reset token and keeps the path', () => {
    expect(sanitizeAnalyticsUrl('https://shop.example/en/reset-password?token=abc123')).toBe(
      'https://shop.example/en/reset-password',
    )
  })

  it('drops the e-mail and token from an unsubscribe link', () => {
    expect(
      sanitizeAnalyticsUrl(
        'https://shop.example/en/newsletter/unsubscribe?token=abc&email=buyer%40example.com',
      ),
    ).toBe('https://shop.example/en/newsletter/unsubscribe')
  })

  it('drops Stripe redirect parameters from the confirmation page', () => {
    expect(
      sanitizeAnalyticsUrl(
        'https://shop.example/en/checkout/confirmation/o1?payment_intent=pi_1&payment_intent_client_secret=pi_1_secret_x&redirect_status=succeeded',
      ),
    ).toBe('https://shop.example/en/checkout/confirmation/o1')
  })

  it('keeps catalog filters and campaign parameters', () => {
    expect(
      sanitizeAnalyticsUrl(
        'https://shop.example/en?categorySlug=rings&utm_source=pinterest&token=x',
      ),
    ).toBe('https://shop.example/en?categorySlug=rings&utm_source=pinterest')
  })

  it('drops the fragment', () => {
    expect(sanitizeAnalyticsUrl('https://shop.example/en/verify-email#token=abc')).toBe(
      'https://shop.example/en/verify-email',
    )
  })

  it('keeps a relative URL relative', () => {
    expect(sanitizeAnalyticsUrl('/en/reset-password?token=abc')).toBe('/en/reset-password')
  })
})

describe('buildAnalyticsPagePath', () => {
  it('filters the query of a page path', () => {
    expect(
      buildAnalyticsPagePath('/en/search', new URLSearchParams('q=moonstone&email=a%40b.c')),
    ).toBe('/en/search?q=moonstone')
  })
})

describe('isSecretBearingPath', () => {
  it.each([
    '/en/reset-password',
    '/ru/verify-email',
    '/es/newsletter/unsubscribe',
    '/newsletter/confirm',
  ])('treats %s as token-bearing', (pathname) => {
    expect(isSecretBearingPath(pathname)).toBe(true)
  })

  it.each(['/en', '/en/products/silver-ring', '/en/checkout', '/en/newsletter'])(
    'treats %s as a normal page',
    (pathname) => {
      expect(isSecretBearingPath(pathname)).toBe(false)
    },
  )
})

describe('hasSecretBearingQuery (#838)', () => {
  it.each([
    'payment_intent=pi_1&payment_intent_client_secret=pi_1_secret_x&redirect_status=succeeded',
    'setup_intent_client_secret=seti_1_secret_x',
    'token=guest-order-token',
  ])('flags %s', (queryString) => {
    expect(hasSecretBearingQuery(new URLSearchParams(queryString))).toBe(true)
  })

  it('ignores ordinary query keys and a missing query', () => {
    expect(hasSecretBearingQuery(new URLSearchParams('redirect_status=succeeded&page=2'))).toBe(
      false,
    )
    expect(hasSecretBearingQuery(null)).toBe(false)
  })
})

describe('removeSecretBearingQueryParams (#838)', () => {
  it('drops the Stripe secret and token but keeps redirect_status', () => {
    const stripeRedirectParams = new URLSearchParams(
      'payment_intent=pi_1&payment_intent_client_secret=pi_1_secret_x&redirect_status=succeeded&token=t1',
    )

    expect(removeSecretBearingQueryParams(stripeRedirectParams)).toBe('?redirect_status=succeeded')
  })

  it('returns an empty string when only secrets were present', () => {
    expect(removeSecretBearingQueryParams(new URLSearchParams('token=t1'))).toBe('')
  })
})

describe('buildGtagBootstrapScript', () => {
  it('configures gtag with a sanitized page_location and page_referrer', () => {
    const dataLayer: unknown[][] = []
    const runBootstrap = new Function(
      'window',
      'dataLayer',
      'location',
      'document',
      buildGtagBootstrapScript('G-TEST'),
    )
    runBootstrap(
      { dataLayer },
      dataLayer,
      { href: 'https://shop.example/en/reset-password?token=abc&utm_source=mail' },
      { referrer: 'https://shop.example/en/verify-email?token=def' },
    )

    const configCall = dataLayer
      .map((entry) => Array.from(entry))
      .find((entry) => entry[0] === 'config')
    expect(configCall).toEqual([
      'config',
      'G-TEST',
      {
        send_page_view: false,
        page_location: 'https://shop.example/en/reset-password?utm_source=mail',
        page_referrer: 'https://shop.example/en/verify-email',
      },
    ])
  })
})

describe('sanitizePostHogEventUrls', () => {
  it('sanitizes URL properties on the event and in person properties', () => {
    const captureResult = {
      uuid: 'event-1',
      event: '$pageleave',
      properties: {
        $current_url: 'https://shop.example/en/reset-password?token=abc',
        $referrer: 'https://mail.example/inbox?id=1',
        $browser: 'Chrome',
      },
      $set_once: { $initial_current_url: 'https://shop.example/en/verify-email?token=def' },
    }

    const sanitizedResult = sanitizePostHogEventUrls(captureResult as never)

    expect(sanitizedResult?.properties).toEqual({
      $current_url: 'https://shop.example/en/reset-password',
      $referrer: 'https://mail.example/inbox',
      $browser: 'Chrome',
    })
    expect(sanitizedResult?.$set_once).toEqual({
      $initial_current_url: 'https://shop.example/en/verify-email',
    })
  })
})
