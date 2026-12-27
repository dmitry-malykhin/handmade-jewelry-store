import { describe, it, expect } from 'vitest'
import { serializeJsonLd } from '../serialize-json-ld'

describe('serializeJsonLd', () => {
  const reviewWithScriptBreakout = {
    '@type': 'Review',
    reviewBody: '</script><h1>Injected</h1> & more',
  }

  it('never emits a raw "<", ">" or "&", so the script element cannot be closed early', () => {
    const serializedJsonLd = serializeJsonLd(reviewWithScriptBreakout)

    expect(serializedJsonLd).not.toMatch(/[<>&]/)
    expect(serializedJsonLd).toContain('\\u003c/script\\u003e')
  })

  it('escapes U+2028 and U+2029 line separators', () => {
    const serializedJsonLd = serializeJsonLd({ description: 'line\u2028next\u2029end' })

    expect(serializedJsonLd).toBe('{"description":"line\\u2028next\\u2029end"}')
  })

  it('round-trips to the same data through JSON.parse', () => {
    const productJsonLd = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'Silver <moonstone> ring & chain',
      review: [reviewWithScriptBreakout],
      offers: { price: '49.99' },
    }

    expect(JSON.parse(serializeJsonLd(productJsonLd))).toEqual(productJsonLd)
  })
})
