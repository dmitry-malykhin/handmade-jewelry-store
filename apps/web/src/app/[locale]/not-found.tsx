import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { BrandIllustration } from '@/components/shared/brand-illustration'

// Rendered for notFound() calls in the locale shell and, through the catch-all route,
// for any unknown URL under /[locale] (old links, mistyped addresses, dead Pinterest pins).
// Header and footer still render around it. Returns a real 404 status.
export default async function LocaleNotFound() {
  const t = await getTranslations('notFoundPage')

  return (
    <section
      aria-labelledby="not-found-heading"
      className="container mx-auto flex flex-col items-center justify-center gap-6 px-4 py-24 text-center"
    >
      <BrandIllustration illustrationName="not-found" className="w-72 max-w-full" />
      <p className="text-sm font-medium uppercase tracking-widest text-muted-foreground">404</p>
      <h1 id="not-found-heading" className="text-3xl font-bold text-foreground sm:text-4xl">
        {t('title')}
      </h1>
      <p className="max-w-prose text-base text-muted-foreground">{t('description')}</p>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
        <Button asChild size="lg">
          <Link href="/">{t('browseCatalog')}</Link>
        </Button>
        <Button asChild variant="outline" size="lg">
          <Link href="/search">{t('searchProducts')}</Link>
        </Button>
      </div>
    </section>
  )
}
