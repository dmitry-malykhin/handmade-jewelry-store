import { describe, expect, it } from 'vitest'
import { sanitizeDescriptionForSeo, truncateForMeta } from '../sanitize-description'

describe('sanitizeDescriptionForSeo()', () => {
  it('strips HTML tags', () => {
    expect(sanitizeDescriptionForSeo('<p>Handmade <b>silver</b> ring</p>', 5000)).toBe(
      'Handmade silver ring',
    )
  })

  it('collapses newlines and repeated whitespace into a single space', () => {
    expect(sanitizeDescriptionForSeo('Line one\n\nLine   two\ttabbed', 5000)).toBe(
      'Line one Line two tabbed',
    )
  })

  it('trims leading and trailing whitespace left behind by stripped tags', () => {
    expect(sanitizeDescriptionForSeo('  <div>padded</div>  ', 5000)).toBe('padded')
  })

  it('caps the result to maxLength', () => {
    const longText = 'a'.repeat(6000)
    expect(sanitizeDescriptionForSeo(longText, 5000)).toHaveLength(5000)
  })

  it('leaves a plain description under the cap unchanged', () => {
    const plain = 'A beautiful handcrafted ring with natural moonstone.'
    expect(sanitizeDescriptionForSeo(plain, 5000)).toBe(plain)
  })

  it('strips a tag that straddles the length cap instead of leaving a dangling bracket', () => {
    const text = `${'a'.repeat(10)}<b>bold</b>`
    expect(sanitizeDescriptionForSeo(text, 13)).toBe('aaaaaaaaaa bo')
  })

  it('leaves the full cleaned text untouched when maxLength is omitted', () => {
    const longText = 'a'.repeat(6000)
    expect(sanitizeDescriptionForSeo(longText)).toHaveLength(6000)
  })
})

// #460: a plain character slice cuts mid-word with no ellipsis — bad SERP snippets.
describe('truncateForMeta()', () => {
  it('leaves text under the limit unchanged', () => {
    const plain = 'A beautiful handcrafted ring with natural moonstone.'
    expect(truncateForMeta(plain, 155)).toBe(plain)
  })

  it('cuts at the last word boundary before maxLength and appends an ellipsis', () => {
    const text =
      'Handmade sterling silver earrings crafted with genuine Czech seed beads and freshwater pearls'
    const result = truncateForMeta(text, 40)

    expect(result.length).toBeLessThanOrEqual(41) // 40 + the ellipsis character
    expect(result.endsWith('…')).toBe(true)
    expect(result.slice(0, -1).endsWith(' ')).toBe(false)
    expect(text.startsWith(result.slice(0, -1))).toBe(true)
  })

  it('strips HTML before measuring and cutting', () => {
    const text = '<p>Handmade</p> <b>sterling silver</b> ring with a moonstone centerpiece'
    const result = truncateForMeta(text, 30)

    expect(result).not.toContain('<')
    expect(result.endsWith('…')).toBe(true)
  })

  it('falls back to a hard cut with no leading space when the first word already exceeds maxLength', () => {
    const text = `${'a'.repeat(50)} short`
    const result = truncateForMeta(text, 10)

    expect(result).toBe(`${'a'.repeat(10)}…`)
  })

  it('defaults maxLength to 155', () => {
    const longText = 'word '.repeat(50).trim()
    const result = truncateForMeta(longText)

    expect(result.length).toBeLessThanOrEqual(156)
  })
})
