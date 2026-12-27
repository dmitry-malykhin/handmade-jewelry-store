import { Logger } from '@nestjs/common'
import { Test, TestingModule } from '@nestjs/testing'
import { ConfigService } from '@nestjs/config'
import { EmailService } from './email.service'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

const mockResendEmailsSend = jest.fn()

jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({
    emails: { send: mockResendEmailsSend },
  })),
}))

// Defaults to a production run so the existing behaviour tests see unfiltered delivery.
const productionConfigValues: Record<string, string | undefined> = {
  APP_ENVIRONMENT: 'production',
  EMAIL_RECIPIENT_ALLOWLIST: undefined,
  EMAIL_REDIRECT_TO: undefined,
}

function readTestConfigValue(configKey: string): string | undefined {
  return configKey in productionConfigValues ? productionConfigValues[configKey] : 're_test_key'
}

const buildMockConfigService = (configOverrides: Record<string, string | undefined> = {}) => ({
  getOrThrow: jest.fn().mockReturnValue('re_test_key'),
  get: jest
    .fn()
    .mockImplementation((configKey: string) =>
      configKey in configOverrides ? configOverrides[configKey] : readTestConfigValue(configKey),
    ),
})

const mockOrderConfirmationData = {
  recipientEmail: 'guest@example.com',
  orderId: 'order-abc-123',
  orderAccessToken: 'test-token',
  items: [{ title: 'Silver Ring', quantity: 1, price: 49.99 }],
  subtotal: 49.99,
  shippingCost: 0,
  total: 49.99,
  shippingAddress: {
    fullName: 'Jane Doe',
    addressLine1: '123 Main St',
    city: 'New York',
    postalCode: '10001',
    country: 'US',
  },
}

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/email')
  await $allureSubSuite('email.service')
  await $allureSeverity('normal')
})

describe('EmailService', () => {
  let emailService: EmailService

  beforeEach(async () => {
    mockResendEmailsSend.mockReset()

    const module: TestingModule = await Test.createTestingModule({
      providers: [EmailService, { provide: ConfigService, useValue: buildMockConfigService() }],
    }).compile()

    emailService = module.get<EmailService>(EmailService)
  })

  describe('sendOrderConfirmation()', () => {
    it('calls Resend with correct recipient and subject', async () => {
      mockResendEmailsSend.mockResolvedValueOnce({ error: null })

      await emailService.sendOrderConfirmation(mockOrderConfirmationData)

      expect(mockResendEmailsSend).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'guest@example.com',
          subject: expect.stringContaining('Order confirmed'),
        }),
      )
    })

    it('does not throw when Resend returns an error', async () => {
      mockResendEmailsSend.mockResolvedValueOnce({ error: { message: 'rate limit' } })

      await expect(
        emailService.sendOrderConfirmation(mockOrderConfirmationData),
      ).resolves.not.toThrow()
    })

    it('does not throw when Resend SDK throws unexpectedly', async () => {
      mockResendEmailsSend.mockRejectedValueOnce(new Error('network failure'))

      await expect(
        emailService.sendOrderConfirmation(mockOrderConfirmationData),
      ).resolves.not.toThrow()
    })
  })

  describe('sendWelcome()', () => {
    it('calls Resend with correct recipient and welcome subject', async () => {
      mockResendEmailsSend.mockResolvedValueOnce({ error: null })

      await emailService.sendWelcome({
        recipientEmail: 'new@example.com',
        unsubscribeUrl: 'http://localhost/unsub',
      })

      expect(mockResendEmailsSend).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'new@example.com',
          subject: expect.stringContaining('Welcome'),
        }),
      )
    })
  })

  describe('sendShippingNotification()', () => {
    it('calls Resend with correct recipient and shipping subject', async () => {
      mockResendEmailsSend.mockResolvedValueOnce({ error: null })

      await emailService.sendShippingNotification({
        recipientEmail: 'guest@example.com',
        orderId: 'order-abc-123',
        orderAccessToken: 'test-token',
        trackingNumber: 'TRK999',
      })

      expect(mockResendEmailsSend).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'guest@example.com',
          subject: expect.stringContaining('on its way'),
        }),
      )
    })
  })

  describe('sendRefundProcessed()', () => {
    it('calls Resend with correct recipient and refund subject', async () => {
      mockResendEmailsSend.mockResolvedValueOnce({ error: null })

      await emailService.sendRefundProcessed({
        recipientEmail: 'guest@example.com',
        orderId: 'order-abc-123',
        refundAmount: 49.99,
      })

      expect(mockResendEmailsSend).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'guest@example.com',
          subject: expect.stringContaining('Refund processed'),
        }),
      )
    })
  })

  describe('sendAccountLockedNotice()', () => {
    it('emails the account owner with a link to reset the password', async () => {
      mockResendEmailsSend.mockResolvedValueOnce({ error: null })

      await emailService.sendAccountLockedNotice({
        recipientEmail: 'owner@example.com',
        frontendUrl: 'https://shop.example.com',
      })

      expect(mockResendEmailsSend).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'owner@example.com',
          subject: expect.stringContaining('Unusual sign-in activity'),
          html: expect.stringContaining('https://shop.example.com/en/forgot-password'),
        }),
      )
    })
  })

  describe('sendContactMessage()', () => {
    it('routes the message to STORE_OWNER_EMAIL from ConfigService.getOrThrow', async () => {
      mockResendEmailsSend.mockResolvedValueOnce({ error: null })

      await emailService.sendContactMessage({
        senderName: 'Buyer',
        senderEmail: 'buyer@example.com',
        subject: 'Question',
        message: 'Hi!',
      })

      expect(mockResendEmailsSend).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 're_test_key', // mock returns this for any getOrThrow key
          reply_to: 'buyer@example.com',
        }),
      )
    })

    it('throws when STORE_OWNER_EMAIL is missing (no silent fallback)', async () => {
      const configService = {
        get: jest.fn().mockImplementation(readTestConfigValue),
        getOrThrow: jest.fn().mockImplementation((key: string) => {
          if (key === 'STORE_OWNER_EMAIL') {
            throw new Error(`Configuration key "${key}" does not exist`)
          }
          return 're_test_key'
        }),
      }
      const module = await Test.createTestingModule({
        providers: [EmailService, { provide: ConfigService, useValue: configService }],
      }).compile()
      const service = module.get<EmailService>(EmailService)

      await expect(
        service.sendContactMessage({
          senderName: 'Buyer',
          senderEmail: 'buyer@example.com',
          subject: 'Question',
          message: 'Hi!',
        }),
      ).rejects.toThrow(/STORE_OWNER_EMAIL/)

      expect(mockResendEmailsSend).not.toHaveBeenCalled()
    })
  })

  describe('FROM address', () => {
    it('uses RESEND_FROM_ADDRESS when configured', async () => {
      const configService = {
        get: jest.fn().mockImplementation((key: string) => {
          if (key === 'RESEND_FROM_ADDRESS') return 'orders@senichka.com'
          return readTestConfigValue(key)
        }),
        getOrThrow: jest.fn().mockReturnValue('owner@senichka.com'),
      }
      const module = await Test.createTestingModule({
        providers: [EmailService, { provide: ConfigService, useValue: configService }],
      }).compile()
      const service = module.get<EmailService>(EmailService)
      mockResendEmailsSend.mockResolvedValueOnce({ error: null })

      await service.sendOrderConfirmation(mockOrderConfirmationData)

      expect(mockResendEmailsSend).toHaveBeenCalledWith(
        expect.objectContaining({ from: 'orders@senichka.com' }),
      )
    })

    it('falls back to onboarding@resend.dev when RESEND_FROM_ADDRESS is unset', async () => {
      const configService = {
        get: jest.fn().mockImplementation((key: string) => {
          if (key === 'RESEND_FROM_ADDRESS') return undefined
          return readTestConfigValue(key)
        }),
        getOrThrow: jest.fn().mockReturnValue('owner@senichka.com'),
      }
      const module = await Test.createTestingModule({
        providers: [EmailService, { provide: ConfigService, useValue: configService }],
      }).compile()
      const service = module.get<EmailService>(EmailService)
      mockResendEmailsSend.mockResolvedValueOnce({ error: null })

      await service.sendOrderConfirmation(mockOrderConfirmationData)

      expect(mockResendEmailsSend).toHaveBeenCalledWith(
        expect.objectContaining({ from: 'onboarding@resend.dev' }),
      )
    })
  })

  describe('logging (#766)', () => {
    it('logs a masked recipient and no subject when an email is sent', async () => {
      const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined)
      mockResendEmailsSend.mockResolvedValue({ error: null })

      await emailService.sendOrderConfirmation(mockOrderConfirmationData)

      expect(logSpy).toHaveBeenCalledWith({
        msg: 'email.sent',
        template: 'order-confirmation',
        recipient: 'gu***@example.com',
      })
      expect(JSON.stringify(logSpy.mock.calls)).not.toContain('guest@example.com')
      logSpy.mockRestore()
    })

    it('logs a masked recipient when the provider rejects the email', async () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)
      mockResendEmailsSend.mockResolvedValue({ error: { message: 'rate limited' } })

      await emailService.sendOrderConfirmation(mockOrderConfirmationData)

      expect(errorSpy).toHaveBeenCalledWith({
        msg: 'email.send_failed',
        recipient: 'gu***@example.com',
        providerError: 'rate limited',
      })
      errorSpy.mockRestore()
    })

    it('logs a masked recipient when sending throws', async () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)
      mockResendEmailsSend.mockRejectedValue(new Error('network down'))

      await emailService.sendOrderConfirmation(mockOrderConfirmationData)

      expect(errorSpy).toHaveBeenCalledWith(
        { msg: 'email.send_unexpected_error', recipient: 'gu***@example.com' },
        expect.stringContaining('network down'),
      )
      errorSpy.mockRestore()
    })
  })

  describe('non-production delivery policy (#761)', () => {
    async function buildEmailServiceWithConfig(
      configOverrides: Record<string, string | undefined>,
    ) {
      const module = await Test.createTestingModule({
        providers: [
          EmailService,
          { provide: ConfigService, useValue: buildMockConfigService(configOverrides) },
        ],
      }).compile()
      return module.get<EmailService>(EmailService)
    }

    it('suppresses mail to a recipient outside the allowlist and logs only the domain', async () => {
      const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined)
      const stagingEmailService = await buildEmailServiceWithConfig({
        APP_ENVIRONMENT: 'staging',
        EMAIL_RECIPIENT_ALLOWLIST: 'owner@senichka.com',
      })

      await stagingEmailService.sendOrderConfirmation(mockOrderConfirmationData)

      expect(mockResendEmailsSend).not.toHaveBeenCalled()
      expect(logSpy).toHaveBeenCalledWith({
        msg: 'email.suppressed_non_production',
        template: 'order-confirmation',
        recipientDomain: 'example.com',
        environment: 'staging',
      })
      expect(JSON.stringify(logSpy.mock.calls)).not.toContain('guest@example.com')
      logSpy.mockRestore()
    })

    it('delivers to an allowlisted domain with a [dev] subject prefix on a local run', async () => {
      mockResendEmailsSend.mockResolvedValueOnce({ error: null })
      const localEmailService = await buildEmailServiceWithConfig({
        APP_ENVIRONMENT: undefined,
        NODE_ENV: 'development',
        EMAIL_RECIPIENT_ALLOWLIST: '@example.com',
      })

      await localEmailService.sendOrderConfirmation(mockOrderConfirmationData)

      expect(mockResendEmailsSend).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'guest@example.com',
          subject: expect.stringMatching(/^\[dev\] Order confirmed/),
        }),
      )
    })

    it('redirects a non-allowlisted recipient to EMAIL_REDIRECT_TO', async () => {
      mockResendEmailsSend.mockResolvedValueOnce({ error: null })
      const stagingEmailService = await buildEmailServiceWithConfig({
        APP_ENVIRONMENT: 'staging',
        EMAIL_REDIRECT_TO: 'qa-inbox@senichka.com',
      })

      await stagingEmailService.sendOrderConfirmation(mockOrderConfirmationData)

      expect(mockResendEmailsSend).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'qa-inbox@senichka.com',
          subject: expect.stringMatching(/^\[staging\] /),
          html: expect.stringContaining('Redirected from guest@example.com'),
        }),
      )
    })

    it('sends nothing and never builds a Resend client without RESEND_API_KEY', async () => {
      const keylessEmailService = await buildEmailServiceWithConfig({ RESEND_API_KEY: undefined })

      await keylessEmailService.sendOrderConfirmation(mockOrderConfirmationData)

      expect(mockResendEmailsSend).not.toHaveBeenCalled()
    })
  })
})
