// #459: product descriptions can contain admin-entered HTML/markdown. Fed
// raw into JSON-LD or an XML feed, that breaks Schema Markup Validator /
// Google Merchant Center parsing. Strip tags, collapse whitespace, then cap
// length so a very long description doesn't bloat SSR HTML.
export function sanitizeDescriptionForSeo(description: string, maxLength: number): string {
  return description
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
}
