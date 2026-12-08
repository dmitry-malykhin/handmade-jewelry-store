import { describe, expect, it } from 'vitest'
import { sanitizeDescriptionForSeo } from '../sanitize-description'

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
})
