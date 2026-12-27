// RFC 9116. Expires is computed per response, so the file can never go stale in
// production; 90 days stays well inside the RFC's "less than a year" advice.
const SECURITY_TXT_VALIDITY_DAYS = 90

interface SecurityTxtOptions {
  contactEmail: string
  siteUrl: string
  generatedAt: Date
}

export function buildSecurityTxt({
  contactEmail,
  siteUrl,
  generatedAt,
}: SecurityTxtOptions): string {
  const expiresAt = new Date(generatedAt.getTime())
  expiresAt.setUTCDate(expiresAt.getUTCDate() + SECURITY_TXT_VALIDITY_DAYS)
  const siteOrigin = siteUrl.replace(/\/+$/, '')

  return [
    `Contact: mailto:${contactEmail}`,
    `Expires: ${expiresAt.toISOString()}`,
    'Preferred-Languages: en, ru, es',
    `Canonical: ${siteOrigin}/.well-known/security.txt`,
    '',
  ].join('\n')
}
