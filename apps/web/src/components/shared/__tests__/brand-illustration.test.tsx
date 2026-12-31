import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { BrandIllustration } from '../brand-illustration'
import { PlaceholderProductImage } from '../placeholder-product-image'

describe('BrandIllustration', () => {
  it('renders a light and a dark file and hides both from assistive technology', () => {
    const { container } = render(<BrandIllustration illustrationName="empty-cart" />)

    const sources = Array.from(container.querySelectorAll('img')).map((image) =>
      image.getAttribute('src'),
    )
    expect(sources).toEqual([
      '/illustrations/empty-cart-light.svg',
      '/illustrations/empty-cart-dark.svg',
    ])
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
    container.querySelectorAll('img').forEach((image) => expect(image).toHaveAttribute('alt', ''))
  })

  it('shows exactly one theme at a time through the dark: variant classes', () => {
    const { container } = render(<BrandIllustration illustrationName="not-found" />)

    const [lightImage, darkImage] = Array.from(container.querySelectorAll('img'))
    expect(lightImage).toHaveClass('dark:hidden')
    expect(darkImage).toHaveClass('hidden', 'dark:block')
  })
})

describe('PlaceholderProductImage', () => {
  it('keeps the descriptive alt text on both theme files', () => {
    const { container } = render(
      <figure>
        <PlaceholderProductImage alt="Silver Ring, photo 1" sizes="96px" />
      </figure>,
    )

    const altTexts = Array.from(container.querySelectorAll('img')).map((image) =>
      image.getAttribute('alt'),
    )
    expect(altTexts).toEqual(['Silver Ring, photo 1', 'Silver Ring, photo 1'])
  })
})
