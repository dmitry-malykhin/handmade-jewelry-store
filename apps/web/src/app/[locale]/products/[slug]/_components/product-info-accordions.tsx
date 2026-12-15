import { getTranslations } from 'next-intl/server'
import type { Product } from '@jewelry/shared'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Link } from '@/i18n/navigation'
import { STUDIO_CITY, STUDIO_NAME } from '@/lib/studio'

interface ProductInfoAccordionsProps {
  product: Product
}

// #472: 71% of buyers check the return policy before purchase (Baymard 2024);
// forcing a page nav to find it loses a meaningful share of them. Expanding
// in place also adds real body copy to the product page, which helps SEO.
export async function ProductInfoAccordions({ product }: ProductInfoAccordionsProps) {
  const t = await getTranslations('productDetail')

  return (
    <Accordion type="single" collapsible className="w-full">
      <AccordionItem value="shipping-returns">
        <AccordionTrigger>{t('accordionShippingReturnsTitle')}</AccordionTrigger>
        <AccordionContent className="flex flex-col gap-2 text-muted-foreground">
          <p>{t('accordionShippingBody')}</p>
          <p>{t('accordionReturnsBody')}</p>
          <p className="flex gap-3">
            <Link
              href="/shipping"
              className="underline-offset-4 hover:text-foreground hover:underline"
            >
              {t('accordionShippingLink')}
            </Link>
            <Link
              href="/refund-policy"
              className="underline-offset-4 hover:text-foreground hover:underline"
            >
              {t('accordionReturnsLink')}
            </Link>
          </p>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="care-instructions">
        <AccordionTrigger>{t('accordionCareTitle')}</AccordionTrigger>
        <AccordionContent className="flex flex-col gap-2 text-muted-foreground">
          <p>{t('accordionCareIntro')}</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>{t('accordionCareTip1')}</li>
            <li>{t('accordionCareTip2')}</li>
            <li>{t('accordionCareTip3')}</li>
          </ul>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="the-story">
        <AccordionTrigger>{t('accordionStoryTitle')}</AccordionTrigger>
        <AccordionContent className="flex flex-col gap-2 text-muted-foreground">
          <p>{t('accordionStoryIntro', { studio: STUDIO_NAME, city: STUDIO_CITY })}</p>
          {product.material && <p>{t('accordionStoryMaterial', { material: product.material })}</p>}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  )
}
