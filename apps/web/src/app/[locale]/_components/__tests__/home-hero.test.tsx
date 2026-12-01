import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@/test-utils'
import { HomeHero } from '../home-hero'

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => (key: string) => {
    const copy: Record<string, string> = {
      heroEyebrow: 'Handmade with ethically sourced beads',
      heroTitle: 'Jewelry that tells your story',
      heroSubtitle: 'Every bracelet, necklace, and pair of earrings is crafted by hand.',
      heroCta: 'Shop the collection',
    }
    return copy[key] ?? key
  }),
}))

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))

describe('HomeHero (#490)', () => {
  it('renders brand hero with h1, tagline, and CTA anchored to the catalog', async () => {
    const ui = await HomeHero()
    render(ui)

    expect(
      screen.getByRole('heading', { level: 1, name: /jewelry that tells your story/i }),
    ).toBeInTheDocument()
    expect(screen.getByText(/handmade with ethically sourced beads/i)).toBeInTheDocument()

    const cta = screen.getByRole('link', { name: /shop the collection/i })
    expect(cta).toHaveAttribute('href', '#catalog-heading')
  })

  it('applies the display font utility to the hero h1', async () => {
    const ui = await HomeHero()
    render(ui)

    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading.className).toContain('font-display')
  })
})
