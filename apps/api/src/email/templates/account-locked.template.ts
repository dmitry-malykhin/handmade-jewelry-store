import { emailHtml, safeUrl } from './html'
import { renderEmailFooter } from './email-footer.partial'

export interface AccountLockedEmailData {
  recipientEmail: string
  frontendUrl: string
}

// #708: sent once when repeated failed sign-ins lock the account. Says nothing about
// where the attempts came from: the point is to prompt a password reset if it was not them.
export function buildAccountLockedEmail(data: AccountLockedEmailData): {
  subject: string
  html: string
} {
  const forgotPasswordUrl = `${data.frontendUrl}/en/forgot-password`

  return {
    subject: '✦ Jewelry: Unusual sign-in activity on your account',
    html: emailHtml`
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin: 0; padding: 0; background: #f9f9f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #1a1a1a;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background: #f9f9f9; padding: 32px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background: #ffffff; border-radius: 8px; overflow: hidden; max-width: 600px; width: 100%;">

        <tr><td style="background: #1a1a1a; padding: 28px 40px;">
          <p style="margin: 0; color: #ffffff; font-size: 20px; font-weight: 600; letter-spacing: 0.05em;">✦ Jewelry</p>
        </td></tr>

        <tr><td style="padding: 40px;">
          <h1 style="margin: 0 0 16px; font-size: 24px; font-weight: 700;">Sign-in paused on your account</h1>
          <p style="margin: 0 0 16px; color: #555; font-size: 15px; line-height: 1.7;">
            There have been many unsuccessful attempts to sign in to your account with a wrong password.
            To protect it, we have paused sign-in for a while. Your orders and data are not affected.
          </p>
          <p style="margin: 0 0 24px; color: #555; font-size: 15px; line-height: 1.7;">
            If this was not you, we recommend setting a new password now. Resetting it also lifts the pause.
          </p>
          <a href="${safeUrl(forgotPasswordUrl)}"
             style="display: inline-block; background: #1a1a1a; color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 6px; font-weight: 600; font-size: 15px;">
            Reset password →
          </a>
          <p style="margin: 24px 0 0; color: #888; font-size: 13px; line-height: 1.6;">
            If it was you, just wait a little and try again with the correct password.
          </p>
        </td></tr>

        ${renderEmailFooter({ variant: 'transactional' })}

      </table>
    </td></tr>
  </table>
</body>
</html>`.toString(),
  }
}
