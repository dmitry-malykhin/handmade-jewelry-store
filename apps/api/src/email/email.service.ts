import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Resend } from 'resend'
import {
  buildOrderConfirmationEmail,
  type OrderConfirmationData,
} from './templates/order-confirmation.template'
import {
  buildRefundProcessedEmail,
  type RefundProcessedData,
} from './templates/refund-processed.template'
import {
  buildShippingNotificationEmail,
  type ShippingNotificationData,
} from './templates/shipping-notification.template'
import {
  buildProductionStartedEmail,
  type ProductionStartedData,
} from './templates/production-started.template'
import {
  buildPasswordResetEmail,
  type PasswordResetEmailData,
} from './templates/password-reset.template'
import {
  buildAccountLockedEmail,
  type AccountLockedEmailData,
} from './templates/account-locked.template'
import {
  buildEmailVerificationEmail,
  type EmailVerificationData,
} from './templates/email-verification.template'
import { buildWelcomeEmail, type WelcomeEmailData } from './templates/welcome.template'
import {
  buildNewsletterConfirmationEmail,
  type NewsletterConfirmationData,
} from './templates/newsletter-confirmation.template'
import {
  buildContactMessageEmail,
  type ContactMessageEmailData,
} from './templates/contact-message.template'
import {
  buildBackInStockEmail,
  type BackInStockEmailData,
} from './templates/back-in-stock.template'
import { buildDisputeAlertEmail, type DisputeAlertData } from './templates/dispute-alert.template'
import {
  buildReviewRequestEmail,
  type ReviewRequestData,
} from './templates/review-request.template'
import { resolveDeploymentEnvironment } from '@jewelry/shared'
import { maskEmail } from '../common/utils/mask-email'
import {
  decideEmailDelivery,
  parseRecipientAllowlist,
  readRecipientDomain,
  type EmailDeliveryPolicy,
} from './email-delivery-policy'

// Resend's onboarding domain — accepted for testing, but flagged as spam by
// most receivers. Production MUST set RESEND_FROM_ADDRESS to a verified
// domain address (e.g. `orders@senichka.com`). The startup validator in
// `common/config/required-env.ts` enforces this in NODE_ENV=production.
const DEV_FALLBACK_FROM_ADDRESS = 'onboarding@resend.dev'

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name)
  // null without RESEND_API_KEY: dev and CI run without sending anything.
  private readonly resend: Resend | null
  private readonly fromAddress: string
  private readonly deliveryPolicy: EmailDeliveryPolicy

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('RESEND_API_KEY')?.trim()
    this.resend = apiKey ? new Resend(apiKey) : null
    this.fromAddress =
      this.configService.get<string>('RESEND_FROM_ADDRESS') ?? DEV_FALLBACK_FROM_ADDRESS
    this.deliveryPolicy = {
      deploymentEnvironment: resolveDeploymentEnvironment({
        explicitEnvironment: this.configService.get<string>('APP_ENVIRONMENT'),
        vercelEnvironment: undefined,
        nodeEnvironment: this.configService.get<string>('NODE_ENV'),
      }),
      recipientAllowlist: parseRecipientAllowlist(
        this.configService.get<string>('EMAIL_RECIPIENT_ALLOWLIST'),
      ),
      redirectRecipient: this.configService.get<string>('EMAIL_REDIRECT_TO')?.trim() || undefined,
    }

    if (!this.resend) {
      this.logger.warn({ msg: 'email.delivery_disabled_no_api_key' })
    }
  }

  async sendOrderConfirmation(data: OrderConfirmationData): Promise<void> {
    const { subject, html } = buildOrderConfirmationEmail(data)
    await this.send({ templateName: 'order-confirmation', to: data.recipientEmail, subject, html })
  }

  async sendWelcome(data: WelcomeEmailData): Promise<void> {
    const { subject, html } = buildWelcomeEmail(data)
    await this.send({
      templateName: 'welcome',
      to: data.recipientEmail,
      subject,
      html,
      unsubscribeUrl: data.unsubscribeUrl,
    })
  }

  async sendShippingNotification(data: ShippingNotificationData): Promise<void> {
    const { subject, html } = buildShippingNotificationEmail(data)
    await this.send({
      templateName: 'shipping-notification',
      to: data.recipientEmail,
      subject,
      html,
    })
  }

  async sendProductionStarted(data: ProductionStartedData): Promise<void> {
    const { subject, html } = buildProductionStartedEmail(data)
    await this.send({ templateName: 'production-started', to: data.recipientEmail, subject, html })
  }

  async sendPasswordReset(data: PasswordResetEmailData): Promise<void> {
    const { subject, html } = buildPasswordResetEmail(data)
    await this.send({ templateName: 'password-reset', to: data.recipientEmail, subject, html })
  }

  async sendAccountLockedNotice(data: AccountLockedEmailData): Promise<void> {
    const { subject, html } = buildAccountLockedEmail(data)
    await this.send({
      templateName: 'account-locked-notice',
      to: data.recipientEmail,
      subject,
      html,
    })
  }

  async sendEmailVerification(data: EmailVerificationData): Promise<void> {
    const { subject, html } = buildEmailVerificationEmail(data)
    await this.send({ templateName: 'email-verification', to: data.recipientEmail, subject, html })
  }

  async sendNewsletterConfirmation(data: NewsletterConfirmationData): Promise<void> {
    const { subject, html } = buildNewsletterConfirmationEmail(data)
    await this.send({
      templateName: 'newsletter-confirmation',
      to: data.recipientEmail,
      subject,
      html,
    })
  }

  async sendRefundProcessed(data: RefundProcessedData): Promise<void> {
    const { subject, html } = buildRefundProcessedEmail(data)
    await this.send({ templateName: 'refund-processed', to: data.recipientEmail, subject, html })
  }

  async sendReviewRequest(data: ReviewRequestData): Promise<void> {
    const { subject, html } = buildReviewRequestEmail(data)
    await this.send({
      templateName: 'review-request',
      to: data.recipientEmail,
      subject,
      html,
      unsubscribeUrl: data.unsubscribeUrl,
    })
  }

  async sendBackInStock(data: BackInStockEmailData): Promise<void> {
    const { subject, html } = buildBackInStockEmail(data)
    await this.send({
      templateName: 'back-in-stock',
      to: data.recipientEmail,
      subject,
      html,
      unsubscribeUrl: data.unsubscribeUrl,
    })
  }

  async sendContactMessage(data: ContactMessageEmailData): Promise<void> {
    const { subject, html } = buildContactMessageEmail(data)
    // STORE_OWNER_EMAIL must be set — without it contact-form messages would
    // silently route to the placeholder owner@example.com. The required-env
    // validator enforces it in production; here we throw to surface the
    // misconfig immediately if dev forgot to set it.
    const ownerEmail = this.configService.getOrThrow<string>('STORE_OWNER_EMAIL')
    // Reply-To set to the sender so the store owner can reply directly from their inbox
    await this.send({
      templateName: 'contact-message',
      to: ownerEmail,
      subject,
      html,
      replyTo: data.senderEmail,
    })
  }

  async sendDisputeAlert(data: DisputeAlertData): Promise<void> {
    const { subject, html } = buildDisputeAlertEmail(data)
    const ownerEmail = this.configService.getOrThrow<string>('STORE_OWNER_EMAIL')
    await this.send({ templateName: 'dispute-alert', to: ownerEmail, subject, html })
  }

  private async send(params: {
    templateName: string
    to: string
    subject: string
    html: string
    replyTo?: string
    unsubscribeUrl?: string
  }): Promise<void> {
    if (!this.resend) return

    const deliveryDecision = decideEmailDelivery(
      { to: params.to, subject: params.subject, html: params.html },
      this.deliveryPolicy,
    )
    if (deliveryDecision.action === 'suppress') {
      this.logger.log({
        msg: 'email.suppressed_non_production',
        template: params.templateName,
        recipientDomain: readRecipientDomain(params.to),
        environment: this.deliveryPolicy.deploymentEnvironment,
      })
      return
    }
    const deliveredEmail = deliveryDecision.email

    try {
      // RFC 8058 one-click unsubscribe: mail clients (Gmail, Yahoo) surface a
      // native "Unsubscribe" link when both headers are present, and hit the
      // POST endpoint themselves. Required by Gmail's 2024 bulk-sender rules
      // for anyone sending more than 5,000 marketing emails per day.
      const listUnsubscribeHeaders = params.unsubscribeUrl
        ? {
            'List-Unsubscribe': `<${params.unsubscribeUrl}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          }
        : undefined

      const { error } = await this.resend.emails.send({
        from: this.fromAddress,
        to: deliveredEmail.to,
        subject: deliveredEmail.subject,
        html: deliveredEmail.html,
        ...(params.replyTo ? { reply_to: params.replyTo } : {}),
        ...(listUnsubscribeHeaders ? { headers: listUnsubscribeHeaders } : {}),
      })

      if (error) {
        this.logger.error({
          msg: 'email.send_failed',
          recipient: maskEmail(deliveredEmail.to),
          providerError: error.message,
        })
        return
      }

      // No subject: it often carries the customer's name or order details.
      this.logger.log({
        msg: 'email.sent',
        template: params.templateName,
        recipient: maskEmail(deliveredEmail.to),
        ...(deliveryDecision.isRedirected
          ? { redirectedFromDomain: readRecipientDomain(params.to) }
          : {}),
      })
    } catch (error) {
      // Email failures must never crash the main business flow
      this.logger.error(
        { msg: 'email.send_unexpected_error', recipient: maskEmail(deliveredEmail.to) },
        error instanceof Error ? error.stack : String(error),
      )
    }
  }
}
