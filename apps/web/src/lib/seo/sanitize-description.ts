// #459: product descriptions can contain admin-entered HTML/markdown. Fed
// raw into JSON-LD or an XML feed, that breaks Schema Markup Validator /
// Google Merchant Center parsing. Strip tags, collapse whitespace, then cap
// length so a very long description doesn't bloat SSR HTML. Omit maxLength
// to only strip/collapse — used by truncateForMeta, which needs the clean
// text before it decides where to cut.
export function sanitizeDescriptionForSeo(description: string, maxLength?: number): string {
  const cleaned = description
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return maxLength === undefined ? cleaned : cleaned.slice(0, maxLength)
}

// #460: a plain character slice cuts mid-word ("…crafted with Czech seed
// be") which reads as broken in a SERP snippet. Cuts at the last space
// before maxLength and appends an ellipsis instead.
export function truncateForMeta(text: string, maxLength = 155): string {
  const cleaned = sanitizeDescriptionForSeo(text)
  if (cleaned.length <= maxLength) return cleaned

  const cut = cleaned.slice(0, maxLength)
  const lastSpaceIndex = cut.lastIndexOf(' ')
  const truncated = lastSpaceIndex > 0 ? cut.slice(0, lastSpaceIndex) : cut
  return `${truncated}…`
}
