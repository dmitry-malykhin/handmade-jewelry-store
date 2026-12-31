import { getTranslations } from 'next-intl/server'
import { Button } from '@/components/ui/button'
import { BrandIllustration } from '@/components/shared/brand-illustration'

// Unknown URLs have no route, so they land here and get a real 404 status. A catch-all page
// under [locale] would stream through its loading.tsx and answer 200 instead (soft 404).
// The locale shell (header, footer, provider) is not available at this level: plain links,
// text from the request locale that the root layout already reads.
export default async function RootNotFound() {
  const t = await getTranslations('notFoundPage')

  return (
    <main id="main-content" className="flex-1">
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
        <Button asChild size="lg">
          <a href="/">{t('browseCatalog')}</a>
        </Button>
      </section>
    </main>
  )
}
