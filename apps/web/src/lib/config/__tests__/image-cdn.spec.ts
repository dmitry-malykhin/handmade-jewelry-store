import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'
import {
  getAllowedRemoteImageOrigins,
  getImageCdnOrigin,
  isAllowedRemoteImageUrl,
} from '../image-cdn'

const ORIGINAL = process.env.NEXT_PUBLIC_IMAGE_CDN_ORIGIN

beforeEach(async () => {
  delete process.env.NEXT_PUBLIC_IMAGE_CDN_ORIGIN
  if (!process.env.CI) return
  await $allureSuite('web/lib/config')
  await $allureSubSuite('image-cdn')
  await $allureSeverity('minor')
})

afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.NEXT_PUBLIC_IMAGE_CDN_ORIGIN
  else process.env.NEXT_PUBLIC_IMAGE_CDN_ORIGIN = ORIGINAL
})

describe('getImageCdnOrigin', () => {
  it('returns the env-configured origin, trimmed', () => {
    process.env.NEXT_PUBLIC_IMAGE_CDN_ORIGIN = '  https://cdn.senichka.com  '
    expect(getImageCdnOrigin()).toBe('https://cdn.senichka.com')
  })

  it('returns null when the env var is unset', () => {
    expect(getImageCdnOrigin()).toBeNull()
  })

  it('returns null when the env var is only whitespace', () => {
    process.env.NEXT_PUBLIC_IMAGE_CDN_ORIGIN = '   '
    expect(getImageCdnOrigin()).toBeNull()
  })
})

describe('getAllowedRemoteImageOrigins', () => {
  it('allows only the seed placeholder host when no CDN is configured', () => {
    expect(getAllowedRemoteImageOrigins()).toEqual(['https://placehold.co'])
  })

  it('adds the configured product CDN origin', () => {
    process.env.NEXT_PUBLIC_IMAGE_CDN_ORIGIN = 'https://cdn.senichka.com'
    expect(getAllowedRemoteImageOrigins()).toEqual([
      'https://placehold.co',
      'https://cdn.senichka.com',
    ])
  })
})

describe('isAllowedRemoteImageUrl', () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_IMAGE_CDN_ORIGIN = 'https://cdn.senichka.com'
  })

  it.each([
    'https://cdn.senichka.com/products/ring-front.jpg',
    'https://placehold.co/600x600',
    '/monogram.svg',
  ])('allows %s', (allowedImageUrl) => {
    expect(isAllowedRemoteImageUrl(allowedImageUrl)).toBe(true)
  })

  it.each([
    'https://evil.example/p.png',
    'http://cdn.senichka.com/products/ring-front.jpg',
    'https://cdn.senichka.com.evil.example/p.png',
    '//evil.example/p.png',
    'javascript:alert(1)',
    'not a url',
    '',
    undefined,
    null,
  ])('rejects %p, a legacy client-supplied snapshot image', (rejectedImageUrl) => {
    expect(isAllowedRemoteImageUrl(rejectedImageUrl)).toBe(false)
  })
})
