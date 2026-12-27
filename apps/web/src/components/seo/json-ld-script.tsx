import { serializeJsonLd } from '@/lib/seo/serialize-json-ld'

interface JsonLdScriptProps {
  jsonLd: object
  nonce?: string
}

export function JsonLdScript({ jsonLd, nonce }: JsonLdScriptProps) {
  return (
    <script
      type="application/ld+json"
      nonce={nonce}
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
    />
  )
}
