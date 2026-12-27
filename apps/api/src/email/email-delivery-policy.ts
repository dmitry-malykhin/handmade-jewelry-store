import { DEVELOPMENT_ENVIRONMENT, PRODUCTION_ENVIRONMENT } from '@jewelry/shared'

export interface EmailDeliveryPolicy {
  deploymentEnvironment: string
  // Lower-cased full addresses or "@domain" suffixes.
  recipientAllowlist: ReadonlyArray<string>
  redirectRecipient: string | undefined
}

export interface OutgoingEmail {
  to: string
  subject: string
  html: string
}

export type EmailDeliveryDecision =
  | { action: 'deliver'; email: OutgoingEmail; isRedirected: boolean }
  | { action: 'suppress' }

export function parseRecipientAllowlist(rawAllowlist: string | undefined): string[] {
  return (rawAllowlist ?? '')
    .split(',')
    .map((allowlistEntry) => allowlistEntry.trim().toLowerCase())
    .filter((allowlistEntry) => allowlistEntry.length > 0)
}

export function isRecipientAllowlisted(
  recipientEmail: string,
  recipientAllowlist: ReadonlyArray<string>,
): boolean {
  const normalizedRecipient = recipientEmail.trim().toLowerCase()
  return recipientAllowlist.some((allowlistEntry) =>
    allowlistEntry.startsWith('@')
      ? normalizedRecipient.endsWith(allowlistEntry)
      : normalizedRecipient === allowlistEntry,
  )
}

export function readRecipientDomain(recipientEmail: string): string {
  return recipientEmail.split('@').at(-1)?.toLowerCase() ?? 'unknown'
}

function buildEnvironmentSubjectPrefix(deploymentEnvironment: string): string {
  const environmentLabel =
    deploymentEnvironment === DEVELOPMENT_ENVIRONMENT ? 'dev' : deploymentEnvironment
  return `[${environmentLabel}] `
}

function escapeHtml(rawText: string): string {
  return rawText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// Outside production a real Resend key would mail real people from smoke tests and seeded
// data (#761): deliver only to the allowlist, optionally redirect the rest to one inbox.
export function decideEmailDelivery(
  outgoingEmail: OutgoingEmail,
  deliveryPolicy: EmailDeliveryPolicy,
): EmailDeliveryDecision {
  if (deliveryPolicy.deploymentEnvironment === PRODUCTION_ENVIRONMENT) {
    return { action: 'deliver', email: outgoingEmail, isRedirected: false }
  }

  const markedSubject = `${buildEnvironmentSubjectPrefix(deliveryPolicy.deploymentEnvironment)}${outgoingEmail.subject}`

  if (isRecipientAllowlisted(outgoingEmail.to, deliveryPolicy.recipientAllowlist)) {
    return {
      action: 'deliver',
      email: { ...outgoingEmail, subject: markedSubject },
      isRedirected: false,
    }
  }

  if (deliveryPolicy.redirectRecipient) {
    const redirectNotice = `<p><strong>Redirected from ${escapeHtml(outgoingEmail.to)} (${escapeHtml(deliveryPolicy.deploymentEnvironment)})</strong></p>`
    return {
      action: 'deliver',
      email: {
        to: deliveryPolicy.redirectRecipient,
        subject: markedSubject,
        html: `${redirectNotice}${outgoingEmail.html}`,
      },
      isRedirected: true,
    }
  }

  return { action: 'suppress' }
}
