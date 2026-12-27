// Logs outlive the GDPR retention job and account deletion (#766), so a log line may carry
// at most a masked address: enough to tell two customers apart, not enough to contact one.
export function maskEmail(email: string): string {
  const atIndex = email.lastIndexOf('@')
  if (atIndex <= 0 || atIndex === email.length - 1) return '***'
  return `${email.slice(0, Math.min(2, atIndex))}***@${email.slice(atIndex + 1)}`
}

const EMAIL_IN_TEXT_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g

export function maskEmailsInText(text: string): string {
  return text.replace(EMAIL_IN_TEXT_PATTERN, (emailInText) => maskEmail(emailInText))
}
