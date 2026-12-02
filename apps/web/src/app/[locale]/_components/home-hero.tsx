import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'

// #490: brand hero above the catalog. Full-bleed section with lifestyle
// gradient background (lifestyle photography lands separately), tagline in
// the display face, and a CTA to the collection. Fallback gradient lives in
// senichka-tokens.css as --gradient-blush-pearl.
export async function HomeHero() {
  const t = await getTranslations('home')

  return (
    <section
      aria-labelledby="home-hero-heading"
      className="relative overflow-hidden"
      style={{ background: 'var(--gradient-blush-pearl)' }}
    >
      <div className="container mx-auto flex min-h-[60vh] flex-col items-center justify-center gap-6 px-4 py-20 text-center lg:min-h-[70vh] lg:py-28">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-foreground/70">
          {t('heroEyebrow')}
        </p>
        <h1
          id="home-hero-heading"
          className="font-display text-4xl font-normal leading-tight text-foreground sm:text-5xl lg:text-6xl"
        >
          {t('heroTitle')}
        </h1>
        <p className="max-w-xl text-base text-foreground/80 sm:text-lg">{t('heroSubtitle')}</p>
        <Button asChild size="lg" variant="cta" className="mt-4">
          <Link href="#catalog-heading">{t('heroCta')}</Link>
        </Button>
      </div>
    </section>
  )
}
