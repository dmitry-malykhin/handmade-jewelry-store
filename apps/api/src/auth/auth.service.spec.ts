import * as crypto from 'crypto'
import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import { Test, TestingModule } from '@nestjs/testing'
import { Role } from '@prisma/client'
import { EmailService } from '../email/email.service'
import { PrismaService } from '../prisma/prisma.service'
import { UsersService } from '../users/users.service'
import { AuthService } from './auth.service'
import { MfaService } from './mfa/mfa.service'
import { PwnedPasswordsChecker } from '../common/security/pwned-passwords/pwned-passwords-checker'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

const mockBcryptHash = jest.fn().mockResolvedValue('hashed_value')
const mockBcryptCompare = jest.fn()
const mockBcryptHashSync = jest.fn().mockReturnValue('$2b$12$dummyhashsyncvalue')
const mockBcryptGetRounds = jest.fn().mockReturnValue(12)
jest.mock('bcrypt', () => ({
  hash: (...args: unknown[]) => mockBcryptHash(...args),
  getRounds: (...args: unknown[]) => mockBcryptGetRounds(...args),
  compare: (...args: unknown[]) => mockBcryptCompare(...args),
  hashSync: (...args: unknown[]) => mockBcryptHashSync(...args),
}))

const mockSentryCaptureMessage = jest.fn()
jest.mock('@sentry/nestjs', () => ({
  captureMessage: (...args: unknown[]) => mockSentryCaptureMessage(...args),
}))

const MOCK_TOKEN_ID = 'mock-token-id-uuid'
const MOCK_FAMILY_ID = 'mock-family-id-uuid'

const mockUser = {
  id: 'user_test_1',
  email: 'test@example.com',
  password: 'hashed_password',
  role: Role.USER,
  passwordResetToken: null,
  passwordResetTokenLookup: null,
  emailVerifiedAt: new Date(),
  emailVerificationToken: null,
  emailVerificationTokenAt: null,
  emailVerificationTokenLookup: null,
  passwordResetTokenAt: null,
  loyaltyBalance: 0,
  failedLoginCount: 0,
  loginLockedUntil: null,
  totpSecretEncrypted: null,
  totpPendingSecretEncrypted: null,
  totpEnabledAt: null,
  totpLastUsedStep: null,
  totpRecoveryCodeHashes: [],
  name: null,
  phone: null,
  createdAt: new Date(),
  updatedAt: new Date(),
}

const mockStoredRefreshToken = {
  id: MOCK_TOKEN_ID,
  tokenHash: 'hashed_refresh_token',
  userId: mockUser.id,
  createdAt: new Date(),
  expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days from now
  familyId: MOCK_FAMILY_ID,
  usedAt: null as Date | null,
  sessionStartedAt: new Date(),
}

const mockUsersService = {
  findByEmail: jest.fn(),
  findById: jest.fn(),
  createUser: jest.fn(),
  verifyPassword: jest.fn(),
}

const mockJwtService = {
  signAsync: jest.fn().mockResolvedValue('mock_jwt_token'),
  verifyAsync: jest.fn(),
}

const mockConfigService = {
  getOrThrow: jest.fn().mockReturnValue('test_secret'),
  get: jest.fn().mockImplementation((key: string, defaultValue?: unknown) => {
    if (key === 'FRONTEND_URL') return 'http://localhost:3001'
    if (key === 'JWT_EXPIRES_IN') return defaultValue ?? '15m'
    return defaultValue ?? 'test_value'
  }),
}

const mockEmailService = {
  sendWelcome: jest.fn().mockResolvedValue(undefined),
  sendPasswordReset: jest.fn().mockResolvedValue(undefined),
  sendEmailVerification: jest.fn().mockResolvedValue(undefined),
  sendAccountLockedNotice: jest.fn().mockResolvedValue(undefined),
}

const mockPwnedPasswordsChecker = {
  isPasswordBreached: jest.fn().mockResolvedValue(false),
}

const mockMfaService = {
  issueChallengeToken: jest.fn().mockResolvedValue('mfa-challenge-token'),
  verifyChallengeToken: jest.fn(),
  verifySecondFactor: jest.fn(),
  startEnrollment: jest.fn(),
  confirmEnrollment: jest.fn(),
}

const mockPrismaService = {
  user: {
    update: jest.fn(),
    findUnique: jest.fn(),
  },
  refreshToken: {
    create: jest.fn().mockResolvedValue(mockStoredRefreshToken),
    findUnique: jest.fn(),
    delete: jest.fn(),
    deleteMany: jest.fn(),
    updateMany: jest.fn(),
  },
  $transaction: jest.fn(),
}

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/auth')
  await $allureSubSuite('auth.service')
  await $allureSeverity('normal')
})

describe('AuthService', () => {
  let authService: AuthService

  beforeEach(async () => {
    jest.clearAllMocks()
    jest
      .spyOn(crypto, 'randomUUID')
      .mockReturnValue(MOCK_TOKEN_ID as ReturnType<typeof crypto.randomUUID>)
    mockJwtService.signAsync.mockResolvedValue('mock_jwt_token')
    mockPrismaService.refreshToken.create.mockResolvedValue(mockStoredRefreshToken)

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: mockUsersService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: EmailService, useValue: mockEmailService },
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: MfaService, useValue: mockMfaService },
        { provide: PwnedPasswordsChecker, useValue: mockPwnedPasswordsChecker },
      ],
    }).compile()

    authService = module.get<AuthService>(AuthService)
  })

  describe('validateUserCredentials', () => {
    it('returns the user when email and password are valid', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(mockUser)
      mockUsersService.verifyPassword.mockResolvedValueOnce(true)

      const result = await authService.validateUserCredentials('test@example.com', 'password123')

      expect(result).toEqual(mockUser)
    })

    it('upgrades a password hash made with a lower cost after a successful login', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(mockUser)
      mockUsersService.verifyPassword.mockResolvedValueOnce(true)
      mockBcryptGetRounds.mockReturnValueOnce(10)

      const result = await authService.validateUserCredentials('test@example.com', 'password123')

      expect(result).toEqual(mockUser)
      expect(mockBcryptHash).toHaveBeenCalledWith('password123', 12)
      expect(mockPrismaService.user.update).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: { password: 'hashed_value' },
      })
    })

    it('does not rehash a password hash that already uses the current cost', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(mockUser)
      mockUsersService.verifyPassword.mockResolvedValueOnce(true)

      await authService.validateUserCredentials('test@example.com', 'password123')

      expect(mockPrismaService.user.update).not.toHaveBeenCalled()
    })

    it('still logs the user in when the hash upgrade fails', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(mockUser)
      mockUsersService.verifyPassword.mockResolvedValueOnce(true)
      mockBcryptGetRounds.mockReturnValueOnce(10)
      mockPrismaService.user.update.mockRejectedValueOnce(new Error('database unavailable'))

      await expect(
        authService.validateUserCredentials('test@example.com', 'password123'),
      ).resolves.toEqual(mockUser)
    })

    describe('per-account lockout (#708)', () => {
      const flushFailedLoginRecording = () => new Promise((resolve) => setImmediate(resolve))

      it('counts a wrong password without delaying the response on a DB write', async () => {
        mockUsersService.findByEmail.mockResolvedValueOnce(mockUser)
        mockUsersService.verifyPassword.mockResolvedValueOnce(false)
        mockPrismaService.user.update.mockResolvedValueOnce({ failedLoginCount: 1 })

        const result = await authService.validateUserCredentials('test@example.com', 'wrong')
        await flushFailedLoginRecording()

        expect(result).toBeNull()
        expect(mockPrismaService.user.update).toHaveBeenCalledTimes(1)
        expect(mockPrismaService.user.update).toHaveBeenCalledWith({
          where: { id: mockUser.id },
          data: { failedLoginCount: { increment: 1 } },
          select: { failedLoginCount: true },
        })
      })

      it('locks the account for one minute on the 5th consecutive failure', async () => {
        mockUsersService.findByEmail.mockResolvedValueOnce({ ...mockUser, failedLoginCount: 4 })
        mockUsersService.verifyPassword.mockResolvedValueOnce(false)
        mockPrismaService.user.update.mockResolvedValueOnce({ failedLoginCount: 5 })
        const beforeAttemptMs = Date.now()

        await authService.validateUserCredentials('test@example.com', 'wrong')
        await flushFailedLoginRecording()

        const lockUpdate = mockPrismaService.user.update.mock.calls[1][0]
        const lockedUntilMs = lockUpdate.data.loginLockedUntil.getTime()
        expect(lockedUntilMs - beforeAttemptMs).toBeGreaterThanOrEqual(60_000)
        expect(lockedUntilMs - beforeAttemptMs).toBeLessThan(61_000)
        expect(mockEmailService.sendAccountLockedNotice).not.toHaveBeenCalled()
      })

      it('emails the owner once, on the 10th consecutive failure', async () => {
        mockUsersService.findByEmail.mockResolvedValueOnce({ ...mockUser, failedLoginCount: 9 })
        mockUsersService.verifyPassword.mockResolvedValueOnce(false)
        mockPrismaService.user.update.mockResolvedValueOnce({ failedLoginCount: 10 })

        await authService.validateUserCredentials('test@example.com', 'wrong')
        await flushFailedLoginRecording()

        expect(mockEmailService.sendAccountLockedNotice).toHaveBeenCalledWith(
          expect.objectContaining({ recipientEmail: mockUser.email }),
        )
      })

      it('refuses the correct password while locked, with the same null as a wrong one', async () => {
        const lockedUser = {
          ...mockUser,
          failedLoginCount: 5,
          loginLockedUntil: new Date(Date.now() + 60_000),
        }
        mockUsersService.findByEmail.mockResolvedValueOnce(lockedUser)
        mockUsersService.verifyPassword.mockResolvedValueOnce(true)

        const result = await authService.validateUserCredentials('test@example.com', 'password123')
        await flushFailedLoginRecording()

        expect(result).toBeNull()
        // Password still compared, so a locked account is not faster to answer
        expect(mockUsersService.verifyPassword).toHaveBeenCalled()
        // Attempts during a lock do not extend it
        expect(mockPrismaService.user.update).not.toHaveBeenCalled()
      })

      it('lets the user in after the lock expires and resets the counter', async () => {
        const userWithExpiredLock = {
          ...mockUser,
          failedLoginCount: 5,
          loginLockedUntil: new Date(Date.now() - 1000),
        }
        mockUsersService.findByEmail.mockResolvedValueOnce(userWithExpiredLock)
        mockUsersService.verifyPassword.mockResolvedValueOnce(true)

        const result = await authService.validateUserCredentials('test@example.com', 'password123')

        expect(result).toEqual(userWithExpiredLock)
        expect(mockPrismaService.user.update).toHaveBeenCalledWith({
          where: { id: mockUser.id },
          data: { failedLoginCount: 0, loginLockedUntil: null },
        })
      })

      it('still answers null when recording the failure fails', async () => {
        mockUsersService.findByEmail.mockResolvedValueOnce(mockUser)
        mockUsersService.verifyPassword.mockResolvedValueOnce(false)
        mockPrismaService.user.update.mockRejectedValueOnce(new Error('database unavailable'))

        await expect(
          authService.validateUserCredentials('test@example.com', 'wrong'),
        ).resolves.toBeNull()
        await flushFailedLoginRecording()
      })
    })

    it('returns null when user is not found', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(null)

      const result = await authService.validateUserCredentials('unknown@example.com', 'password123')

      expect(result).toBeNull()
    })

    it('runs a dummy bcrypt.compare when user is not found so timing does not leak enumeration', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(null)
      mockBcryptCompare.mockClear()
      mockBcryptCompare.mockResolvedValueOnce(false)

      await authService.validateUserCredentials('unknown@example.com', 'password123')

      expect(mockBcryptCompare).toHaveBeenCalledTimes(1)
      const [pw, hashArg] = mockBcryptCompare.mock.calls[0]
      expect(pw).toBe('password123')
      // Dummy must be a valid bcrypt hash at cost 12 — otherwise timing still leaks
      expect(hashArg).toMatch(/^\$2[aby]\$12\$/)
    })

    it('returns null when password does not match', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(mockUser)
      mockUsersService.verifyPassword.mockResolvedValueOnce(false)

      const result = await authService.validateUserCredentials('test@example.com', 'wrong_password')

      expect(result).toBeNull()
    })
  })

  describe('register', () => {
    it('creates user and returns only the email (no tokens — must verify first)', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(null)
      mockUsersService.createUser.mockResolvedValueOnce(mockUser)

      const result = await authService.register('new@example.com', 'password123')

      expect(mockUsersService.createUser).toHaveBeenCalledWith('new@example.com', 'password123')
      // No RefreshToken row — session is not started until email is verified
      expect(mockPrismaService.refreshToken.create).not.toHaveBeenCalled()
      expect(result).toEqual({ email: mockUser.email })
    })

    it('sends email verification (not welcome) after creating a new user', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(null)
      mockUsersService.createUser.mockResolvedValueOnce(mockUser)

      await authService.register('new@example.com', 'password123')

      await new Promise((resolve) => setImmediate(resolve))
      expect(mockEmailService.sendWelcome).not.toHaveBeenCalled()
      expect(mockEmailService.sendEmailVerification).toHaveBeenCalledWith(
        expect.objectContaining({ recipientEmail: mockUser.email }),
      )
    })

    it('throws ConflictException when email is already registered', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(mockUser)

      await expect(authService.register('test@example.com', 'password123')).rejects.toThrow(
        ConflictException,
      )
    })
  })

  describe('login (email verification guard)', () => {
    it('throws UnauthorizedException when emailVerifiedAt is null', async () => {
      const unverifiedUser = { ...mockUser, emailVerifiedAt: null }
      await expect(authService.login(unverifiedUser)).rejects.toThrow(UnauthorizedException)
    })

    it('returns tokens when emailVerifiedAt is set', async () => {
      const result = await authService.login(mockUser)

      expect(result.kind).toBe('tokens')
      expect(result).toHaveProperty('tokens.accessToken')
      expect(result).toHaveProperty('tokens.refreshToken')
    })
  })

  describe('admin second factor (#709)', () => {
    const adminUser = { ...mockUser, role: Role.ADMIN }
    const enrolledAdmin = { ...adminUser, totpEnabledAt: new Date() }

    it('gives an admin without TOTP an enrolment challenge and no tokens', async () => {
      const result = await authService.login(adminUser)

      expect(result).toEqual({
        kind: 'mfa',
        mfaToken: 'mfa-challenge-token',
        isEnrollmentRequired: true,
      })
      expect(mockMfaService.issueChallengeToken).toHaveBeenCalledWith(adminUser.id, 'enroll')
      expect(mockPrismaService.refreshToken.create).not.toHaveBeenCalled()
    })

    it('gives an enrolled admin a verify challenge and no tokens', async () => {
      const result = await authService.login(enrolledAdmin)

      expect(result).toMatchObject({ kind: 'mfa', isEnrollmentRequired: false })
      expect(mockMfaService.issueChallengeToken).toHaveBeenCalledWith(adminUser.id, 'verify')
    })

    it('issues tokens after a valid second factor', async () => {
      mockMfaService.verifyChallengeToken.mockResolvedValueOnce(adminUser.id)
      mockUsersService.findById.mockResolvedValueOnce(enrolledAdmin)
      mockMfaService.verifySecondFactor.mockResolvedValueOnce(true)

      const tokens = await authService.completeSecondFactorLogin('mfa-token', { code: '123456' })

      expect(mockMfaService.verifyChallengeToken).toHaveBeenCalledWith('mfa-token', 'verify')
      expect(tokens).toHaveProperty('accessToken')
    })

    it('counts a wrong code towards the login lockout and refuses tokens', async () => {
      mockMfaService.verifyChallengeToken.mockResolvedValueOnce(adminUser.id)
      mockUsersService.findById.mockResolvedValueOnce(enrolledAdmin)
      mockMfaService.verifySecondFactor.mockResolvedValueOnce(false)
      mockPrismaService.user.update.mockResolvedValueOnce({ failedLoginCount: 1 })

      await expect(
        authService.completeSecondFactorLogin('mfa-token', { code: '000000' }),
      ).rejects.toThrow(UnauthorizedException)
      expect(mockPrismaService.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { failedLoginCount: { increment: 1 } } }),
      )
      expect(mockPrismaService.refreshToken.create).not.toHaveBeenCalled()
    })

    it('refuses the second factor while the account is locked, without checking the code', async () => {
      mockMfaService.verifyChallengeToken.mockResolvedValueOnce(adminUser.id)
      mockUsersService.findById.mockResolvedValueOnce({
        ...enrolledAdmin,
        loginLockedUntil: new Date(Date.now() + 60_000),
      })

      await expect(
        authService.completeSecondFactorLogin('mfa-token', { code: '123456' }),
      ).rejects.toThrow(UnauthorizedException)
      expect(mockMfaService.verifySecondFactor).not.toHaveBeenCalled()
    })

    it('refuses a challenge that resolves to a non-admin user', async () => {
      mockMfaService.verifyChallengeToken.mockResolvedValueOnce(mockUser.id)
      mockUsersService.findById.mockResolvedValueOnce(mockUser)

      await expect(
        authService.completeSecondFactorLogin('mfa-token', { code: '123456' }),
      ).rejects.toThrow(UnauthorizedException)
    })

    it('returns tokens and recovery codes when enrolment is confirmed', async () => {
      mockMfaService.verifyChallengeToken.mockResolvedValueOnce(adminUser.id)
      mockUsersService.findById.mockResolvedValueOnce(adminUser)
      mockMfaService.confirmEnrollment.mockResolvedValueOnce(['AAAAA-BBBBB'])

      const result = await authService.confirmMfaEnrollment('mfa-token', '123456')

      expect(mockMfaService.verifyChallengeToken).toHaveBeenCalledWith('mfa-token', 'enroll')
      expect(result.recoveryCodes).toEqual(['AAAAA-BBBBB'])
      expect(result.tokens).toHaveProperty('accessToken')
    })

    it('refuses enrolment with a wrong code and counts the failure', async () => {
      mockMfaService.verifyChallengeToken.mockResolvedValueOnce(adminUser.id)
      mockUsersService.findById.mockResolvedValueOnce(adminUser)
      mockMfaService.confirmEnrollment.mockResolvedValueOnce(null)
      mockPrismaService.user.update.mockResolvedValueOnce({ failedLoginCount: 1 })

      await expect(authService.confirmMfaEnrollment('mfa-token', '000000')).rejects.toThrow(
        UnauthorizedException,
      )
      expect(mockPrismaService.user.update).toHaveBeenCalled()
    })
  })

  describe('verifyEmail', () => {
    it('sets emailVerifiedAt and clears the token on a valid match', async () => {
      const unverifiedCandidate = {
        ...mockUser,
        emailVerificationToken: '$2b$10$hashedToken',
        emailVerificationTokenAt: new Date(),
        emailVerifiedAt: null,
      }
      mockPrismaService.user.findUnique.mockResolvedValueOnce(unverifiedCandidate)
      mockPrismaService.user.update.mockResolvedValueOnce({
        ...unverifiedCandidate,
        emailVerifiedAt: new Date(),
      })
      mockBcryptCompare.mockResolvedValueOnce(true)

      await authService.verifyEmail('plain-verification-token')

      expect(mockPrismaService.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            emailVerifiedAt: expect.any(Date),
            emailVerificationToken: null,
            emailVerificationTokenAt: null,
          }),
        }),
      )
    })

    it('throws BadRequestException when no candidate matches', async () => {
      mockPrismaService.user.findUnique.mockResolvedValueOnce(null)

      await expect(authService.verifyEmail('bad-token')).rejects.toThrow(BadRequestException)
    })

    // #539: looks up by SHA-256 digest (O(1)) instead of bcrypt-looping every
    // unexpired token row — assert the lookup is keyed, not a table scan.
    it('looks up the candidate by the token SHA-256 digest instead of scanning all users', async () => {
      const unverifiedCandidate = {
        ...mockUser,
        emailVerificationToken: '$2b$10$hashedToken',
        emailVerificationTokenAt: new Date(),
        emailVerifiedAt: null,
      }
      mockPrismaService.user.findUnique.mockResolvedValueOnce(unverifiedCandidate)
      mockPrismaService.user.update.mockResolvedValueOnce(unverifiedCandidate)
      mockBcryptCompare.mockResolvedValueOnce(true)

      const expectedDigest = crypto
        .createHash('sha256')
        .update('plain-verification-token')
        .digest('hex')

      await authService.verifyEmail('plain-verification-token')

      expect(mockPrismaService.user.findUnique).toHaveBeenCalledWith({
        where: { emailVerificationTokenLookup: expectedDigest },
      })
    })

    it('throws BadRequestException and does not update when the stored token is expired', async () => {
      const expiredCandidate = {
        ...mockUser,
        emailVerificationToken: '$2b$10$hashedToken',
        emailVerificationTokenAt: new Date(Date.now() - 25 * 60 * 60 * 1000), // 25h ago, window is 24h
        emailVerifiedAt: null,
      }
      mockPrismaService.user.findUnique.mockResolvedValueOnce(expiredCandidate)

      await expect(authService.verifyEmail('plain-verification-token')).rejects.toThrow(
        BadRequestException,
      )
      expect(mockPrismaService.user.update).not.toHaveBeenCalled()
    })

    // #525: verified-email is the first moment we ask for a purchase — hand
    // over the first-order discount code the same way every DTC playbook does.
    it('sends the welcome email with the shared first-order discount code', async () => {
      const unverifiedCandidate = {
        ...mockUser,
        emailVerificationToken: '$2b$10$hashedToken',
        emailVerificationTokenAt: new Date(),
        emailVerifiedAt: null,
      }
      mockPrismaService.user.findUnique.mockResolvedValueOnce(unverifiedCandidate)
      mockPrismaService.user.update.mockResolvedValueOnce({
        ...unverifiedCandidate,
        emailVerifiedAt: new Date(),
      })
      mockBcryptCompare.mockResolvedValueOnce(true)

      await authService.verifyEmail('plain-verification-token')

      expect(mockEmailService.sendWelcome).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientEmail: mockUser.email,
          welcomeCode: 'WELCOME15',
          discountPercent: 15,
        }),
      )
    })

    it('does not roll back verification when the welcome email fails', async () => {
      const unverifiedCandidate = {
        ...mockUser,
        emailVerificationToken: '$2b$10$hashedToken',
        emailVerificationTokenAt: new Date(),
        emailVerifiedAt: null,
      }
      mockPrismaService.user.findUnique.mockResolvedValueOnce(unverifiedCandidate)
      mockPrismaService.user.update.mockResolvedValueOnce({
        ...unverifiedCandidate,
        emailVerifiedAt: new Date(),
      })
      mockBcryptCompare.mockResolvedValueOnce(true)
      mockEmailService.sendWelcome.mockRejectedValueOnce(new Error('Resend down'))

      await expect(authService.verifyEmail('plain-verification-token')).resolves.toBeUndefined()

      expect(mockPrismaService.user.update).toHaveBeenCalled()
    })
  })

  describe('resendVerificationEmail', () => {
    it('does nothing when user is already verified', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(mockUser)

      await authService.resendVerificationEmail('test@example.com')

      expect(mockEmailService.sendEmailVerification).not.toHaveBeenCalled()
    })

    it('does nothing when user is unknown (no enumeration)', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(null)

      await authService.resendVerificationEmail('unknown@example.com')

      expect(mockEmailService.sendEmailVerification).not.toHaveBeenCalled()
    })

    it('sends verification email when unverified and last-send > 24h ago (or absent)', async () => {
      const unverifiedUser = {
        ...mockUser,
        emailVerifiedAt: null,
        emailVerificationToken: null,
        emailVerificationTokenAt: null,
      }
      mockUsersService.findByEmail.mockResolvedValueOnce(unverifiedUser)

      await authService.resendVerificationEmail(unverifiedUser.email)

      await new Promise((resolve) => setImmediate(resolve))
      expect(mockEmailService.sendEmailVerification).toHaveBeenCalled()
    })

    it('respects 24h cooldown — does NOT resend when last-sent was recent', async () => {
      const recentlyResent = {
        ...mockUser,
        emailVerifiedAt: null,
        emailVerificationTokenAt: new Date(Date.now() - 60 * 60 * 1000), // 1h ago
      }
      mockUsersService.findByEmail.mockResolvedValueOnce(recentlyResent)

      await authService.resendVerificationEmail(recentlyResent.email)

      expect(mockEmailService.sendEmailVerification).not.toHaveBeenCalled()
    })
  })

  describe('login', () => {
    it('returns token pair and creates a RefreshToken record', async () => {
      const result = await authService.login(mockUser)

      expect(mockPrismaService.refreshToken.create).toHaveBeenCalled()
      expect(result).toHaveProperty('tokens.accessToken')
      expect(result).toHaveProperty('tokens.refreshToken')
    })
  })

  describe('refreshTokens', () => {
    describe('absolute session lifetime (#712)', () => {
      const DAY_MS = 24 * 60 * 60 * 1000

      it('refuses to refresh a session older than 30 days and revokes the whole family', async () => {
        mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce({
          ...mockStoredRefreshToken,
          sessionStartedAt: new Date(Date.now() - 31 * DAY_MS),
        })

        await expect(
          authService.refreshTokens(mockUser.id, MOCK_TOKEN_ID, 'valid_raw_token'),
        ).rejects.toThrow('Session expired, please log in again')

        expect(mockPrismaService.refreshToken.deleteMany).toHaveBeenCalledWith({
          where: { familyId: MOCK_FAMILY_ID, userId: mockUser.id },
        })
        expect(mockPrismaService.refreshToken.create).not.toHaveBeenCalled()
      })

      it('carries the original session start into the rotated token', async () => {
        const sessionStartedAt = new Date(Date.now() - 10 * DAY_MS)
        mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce({
          ...mockStoredRefreshToken,
          sessionStartedAt,
        })
        mockBcryptCompare.mockResolvedValueOnce(true)
        mockPrismaService.refreshToken.updateMany.mockResolvedValueOnce({ count: 1 })
        mockUsersService.findById.mockResolvedValueOnce(mockUser)

        await authService.refreshTokens(mockUser.id, MOCK_TOKEN_ID, 'valid_raw_token')

        expect(mockPrismaService.refreshToken.create).toHaveBeenCalledWith({
          data: expect.objectContaining({ familyId: MOCK_FAMILY_ID, sessionStartedAt }),
        })
      })

      it('caps the new refresh token so it expires together with the session', async () => {
        const sessionStartedAt = new Date(Date.now() - 28 * DAY_MS)
        mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce({
          ...mockStoredRefreshToken,
          sessionStartedAt,
        })
        mockBcryptCompare.mockResolvedValueOnce(true)
        mockPrismaService.refreshToken.updateMany.mockResolvedValueOnce({ count: 1 })
        mockUsersService.findById.mockResolvedValueOnce(mockUser)

        await authService.refreshTokens(mockUser.id, MOCK_TOKEN_ID, 'valid_raw_token')

        const createdRow = mockPrismaService.refreshToken.create.mock.calls[0]?.[0] as {
          data: { expiresAt: Date }
        }
        const sessionEndsAtMs = sessionStartedAt.getTime() + 30 * DAY_MS
        expect(Math.abs(createdRow.data.expiresAt.getTime() - sessionEndsAtMs)).toBeLessThan(2000)
        expect(mockJwtService.signAsync).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({ expiresIn: expect.any(Number) }),
        )
        const refreshSignOptions = mockJwtService.signAsync.mock.calls.find(
          (signCall: unknown[]) => signCall[1] !== undefined,
        )?.[1] as { expiresIn: number }
        expect(refreshSignOptions.expiresIn).toBeLessThanOrEqual(2 * 24 * 60 * 60)
      })

      it('signs the refresh token with a kid so the secret can be rotated (#712)', async () => {
        mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce(mockStoredRefreshToken)
        mockBcryptCompare.mockResolvedValueOnce(true)
        mockPrismaService.refreshToken.updateMany.mockResolvedValueOnce({ count: 1 })
        mockUsersService.findById.mockResolvedValueOnce(mockUser)

        await authService.refreshTokens(mockUser.id, MOCK_TOKEN_ID, 'valid_raw_token')

        expect(mockJwtService.signAsync).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({ keyid: expect.stringMatching(/^[0-9a-f]{16}$/) }),
        )
      })
    })

    it('marks the presented token as used (not deleted) and issues the next token in the same family', async () => {
      mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce(mockStoredRefreshToken)
      mockBcryptCompare.mockResolvedValueOnce(true)
      mockPrismaService.refreshToken.updateMany.mockResolvedValueOnce({ count: 1 })
      mockUsersService.findById.mockResolvedValueOnce(mockUser)

      const result = await authService.refreshTokens(mockUser.id, MOCK_TOKEN_ID, 'valid_raw_token')

      expect(mockPrismaService.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: MOCK_TOKEN_ID, usedAt: null },
        data: { usedAt: expect.any(Date) },
      })
      expect(mockPrismaService.refreshToken.delete).not.toHaveBeenCalled()
      expect(mockPrismaService.refreshToken.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ familyId: MOCK_FAMILY_ID }),
      })
      expect(result).toHaveProperty('accessToken')
      expect(result).toHaveProperty('refreshToken')
    })

    it('revokes the whole family and reports to Sentry when a rotated token is replayed after the grace window', async () => {
      mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce({
        ...mockStoredRefreshToken,
        usedAt: new Date(Date.now() - 5 * 60 * 1000),
      })
      mockBcryptCompare.mockResolvedValueOnce(true)
      mockPrismaService.refreshToken.updateMany.mockResolvedValueOnce({ count: 0 })
      mockPrismaService.refreshToken.deleteMany.mockResolvedValueOnce({ count: 3 })

      await expect(
        authService.refreshTokens(mockUser.id, MOCK_TOKEN_ID, 'replayed_old_token'),
      ).rejects.toThrow(UnauthorizedException)

      expect(mockPrismaService.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: { familyId: MOCK_FAMILY_ID, userId: mockUser.id },
      })
      expect(mockSentryCaptureMessage).toHaveBeenCalledWith(
        expect.stringContaining('reuse'),
        expect.objectContaining({
          tags: expect.objectContaining({ 'auth.reuse_reason': 'replay' }),
        }),
      )
      expect(mockPrismaService.refreshToken.create).not.toHaveBeenCalled()
    })

    it('issues a sibling token without revoking when the same token is reused within the grace window (concurrent tabs)', async () => {
      mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce({
        ...mockStoredRefreshToken,
        usedAt: new Date(Date.now() - 2 * 1000),
      })
      mockBcryptCompare.mockResolvedValueOnce(true)
      mockPrismaService.refreshToken.updateMany.mockResolvedValueOnce({ count: 0 })
      mockUsersService.findById.mockResolvedValueOnce(mockUser)

      const result = await authService.refreshTokens(mockUser.id, MOCK_TOKEN_ID, 'valid_raw_token')

      expect(result).toHaveProperty('refreshToken')
      expect(mockPrismaService.refreshToken.deleteMany).not.toHaveBeenCalled()
      expect(mockSentryCaptureMessage).not.toHaveBeenCalled()
    })

    it('treats losing the usedAt race to a concurrent refresh as within the grace window', async () => {
      // Row read before the other request flipped usedAt, so usedAt is still null here.
      mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce(mockStoredRefreshToken)
      mockBcryptCompare.mockResolvedValueOnce(true)
      mockPrismaService.refreshToken.updateMany.mockResolvedValueOnce({ count: 0 })
      mockUsersService.findById.mockResolvedValueOnce(mockUser)

      await expect(
        authService.refreshTokens(mockUser.id, MOCK_TOKEN_ID, 'valid_raw_token'),
      ).resolves.toHaveProperty('accessToken')
      expect(mockPrismaService.refreshToken.deleteMany).not.toHaveBeenCalled()
    })

    it('throws UnauthorizedException when the token record does not exist', async () => {
      mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce(null)

      await expect(
        authService.refreshTokens(mockUser.id, 'nonexistent-id', 'any_token'),
      ).rejects.toThrow(UnauthorizedException)
    })

    it('throws UnauthorizedException when the token belongs to a different user', async () => {
      mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce({
        ...mockStoredRefreshToken,
        userId: 'different-user-id',
      })

      await expect(
        authService.refreshTokens(mockUser.id, MOCK_TOKEN_ID, 'any_token'),
      ).rejects.toThrow(UnauthorizedException)
    })

    it('deletes the expired token and throws UnauthorizedException when token is expired', async () => {
      mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce({
        ...mockStoredRefreshToken,
        expiresAt: new Date(Date.now() - 1000), // expired 1 second ago
      })

      await expect(
        authService.refreshTokens(mockUser.id, MOCK_TOKEN_ID, 'any_token'),
      ).rejects.toThrow(UnauthorizedException)
      expect(mockPrismaService.refreshToken.delete).toHaveBeenCalledWith({
        where: { id: MOCK_TOKEN_ID },
      })
    })

    it('revokes the family when the token hash does not match the stored row', async () => {
      mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce(mockStoredRefreshToken)
      mockBcryptCompare.mockResolvedValueOnce(false)
      mockPrismaService.refreshToken.deleteMany.mockResolvedValueOnce({ count: 1 })

      await expect(
        authService.refreshTokens(mockUser.id, MOCK_TOKEN_ID, 'forged_token'),
      ).rejects.toThrow(UnauthorizedException)
      expect(mockPrismaService.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: { familyId: MOCK_FAMILY_ID, userId: mockUser.id },
      })
      expect(mockPrismaService.refreshToken.updateMany).not.toHaveBeenCalled()
    })
  })

  describe('logout', () => {
    const rawRefreshToken = 'raw.refresh.jwt'

    it('deletes every token of the current session family, leaving other sessions intact', async () => {
      mockJwtService.verifyAsync.mockResolvedValueOnce({
        sub: mockUser.id,
        tokenId: MOCK_TOKEN_ID,
      })
      mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce({
        userId: mockUser.id,
        familyId: MOCK_FAMILY_ID,
      })

      await authService.logout(rawRefreshToken)

      expect(mockPrismaService.refreshToken.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: MOCK_TOKEN_ID } }),
      )
      expect(mockPrismaService.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: { familyId: MOCK_FAMILY_ID, userId: mockUser.id },
      })
    })

    it('verifies the refresh token with the refresh secret, HS256 only, accepting an expired one', async () => {
      mockJwtService.verifyAsync.mockResolvedValueOnce({ sub: mockUser.id, tokenId: MOCK_TOKEN_ID })
      mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce(null)

      await authService.logout(rawRefreshToken)

      expect(mockJwtService.verifyAsync).toHaveBeenCalledWith(rawRefreshToken, {
        secret: 'test_secret',
        algorithms: ['HS256'],
        ignoreExpiration: true,
      })
    })

    it('does nothing without a refresh cookie', async () => {
      await authService.logout(undefined)

      expect(mockJwtService.verifyAsync).not.toHaveBeenCalled()
      expect(mockPrismaService.refreshToken.deleteMany).not.toHaveBeenCalled()
    })

    it('does nothing when the refresh token signature is invalid', async () => {
      mockJwtService.verifyAsync.mockRejectedValueOnce(new Error('invalid signature'))

      await expect(authService.logout(rawRefreshToken)).resolves.toBeUndefined()

      expect(mockPrismaService.refreshToken.findUnique).not.toHaveBeenCalled()
      expect(mockPrismaService.refreshToken.deleteMany).not.toHaveBeenCalled()
    })

    it('does nothing when the session token is already gone or belongs to another user', async () => {
      mockJwtService.verifyAsync.mockResolvedValueOnce({ sub: mockUser.id, tokenId: MOCK_TOKEN_ID })
      mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce({
        userId: 'different-user-id',
        familyId: MOCK_FAMILY_ID,
      })

      await authService.logout(rawRefreshToken)

      expect(mockPrismaService.refreshToken.deleteMany).not.toHaveBeenCalled()
    })
  })

  describe('forgotPassword', () => {
    it('saves hashed reset token and sends email when user exists', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(mockUser)
      mockPrismaService.user.update.mockResolvedValueOnce(mockUser)

      await authService.forgotPassword('test@example.com')
      await new Promise((resolve) => setImmediate(resolve))

      expect(mockPrismaService.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: mockUser.id },
          data: expect.objectContaining({
            passwordResetToken: 'hashed_value',
            passwordResetTokenAt: expect.any(Date),
          }),
        }),
      )
      await new Promise((resolve) => setImmediate(resolve))
      expect(mockEmailService.sendPasswordReset).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientEmail: 'test@example.com',
          resetToken: MOCK_TOKEN_ID,
        }),
      )
    })

    it('returns void without error when email is not registered', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(null)

      await expect(authService.forgotPassword('unknown@example.com')).resolves.toBeUndefined()
      expect(mockPrismaService.user.update).not.toHaveBeenCalled()
    })

    it('answers before the token is hashed, so a known e-mail is not slower than an unknown one (#765)', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(mockUser)
      // A hash that never finishes: if forgotPassword awaited it, this test would time out.
      mockBcryptHash.mockReturnValueOnce(new Promise(() => undefined))

      await expect(authService.forgotPassword('test@example.com')).resolves.toBeUndefined()
      expect(mockBcryptHash).toHaveBeenCalledTimes(1)
      expect(mockPrismaService.user.update).not.toHaveBeenCalled()
    })

    it('logs, without throwing, when issuing the token fails after the response', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(mockUser)
      mockPrismaService.user.update.mockRejectedValueOnce(new Error('database unavailable'))

      await expect(authService.forgotPassword('test@example.com')).resolves.toBeUndefined()
      await new Promise((resolve) => setImmediate(resolve))
      expect(mockEmailService.sendPasswordReset).not.toHaveBeenCalled()
    })
  })

  describe('breached-password check (#765)', () => {
    async function expectPasswordBreachedRejection(passwordChangeAttempt: Promise<unknown>) {
      await expect(passwordChangeAttempt).rejects.toMatchObject({
        response: { errorCode: 'PASSWORD_BREACHED' },
      })
    }

    beforeEach(() => {
      mockPwnedPasswordsChecker.isPasswordBreached.mockResolvedValueOnce(true)
    })

    it('register refuses a breached password before creating the user', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(null)
      await expectPasswordBreachedRejection(authService.register('new@example.com', 'Password123'))
      expect(mockUsersService.createUser).not.toHaveBeenCalled()
    })

    it('resetPassword refuses a breached password and keeps the old one', async () => {
      mockPrismaService.user.findUnique.mockResolvedValueOnce({
        ...mockUser,
        passwordResetToken: 'hashed_reset_token',
        passwordResetTokenAt: new Date(),
      })
      mockBcryptCompare.mockResolvedValueOnce(true)
      await expectPasswordBreachedRejection(
        authService.resetPassword('plain-uuid-token', 'Password123'),
      )
      expect(mockPrismaService.$transaction).not.toHaveBeenCalled()
    })

    it('changePassword refuses a breached password and keeps the old one', async () => {
      mockUsersService.findById.mockResolvedValueOnce(mockUser)
      mockUsersService.verifyPassword.mockResolvedValueOnce(true)
      await expectPasswordBreachedRejection(
        authService.changePassword(mockUser.id, MOCK_TOKEN_ID, 'current_password', 'Password123'),
      )
      expect(mockPrismaService.$transaction).not.toHaveBeenCalled()
    })
  })

  describe('resetPassword', () => {
    it('updates password, clears reset token, and revokes all sessions', async () => {
      const userWithResetToken = {
        ...mockUser,
        passwordResetToken: 'hashed_reset_token',
        passwordResetTokenAt: new Date(),
      }
      mockPrismaService.user.findUnique.mockResolvedValueOnce(userWithResetToken)
      mockBcryptCompare.mockResolvedValueOnce(true)
      mockPrismaService.$transaction.mockResolvedValueOnce(undefined)

      await authService.resetPassword('plain-uuid-token', 'new_secure_password')

      expect(mockPrismaService.$transaction).toHaveBeenCalledTimes(1)
      // Verify both operations were issued (password update + all-sessions revocation)
      expect(mockPrismaService.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: mockUser.id },
          data: expect.objectContaining({
            passwordResetToken: null,
            failedLoginCount: 0,
            loginLockedUntil: null,
          }),
        }),
      )
      expect(mockPrismaService.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: mockUser.id },
      })
      // #707: same cost as registration, not the cost-10 used for the reset token itself
      expect(mockBcryptHash).toHaveBeenCalledWith('new_secure_password', 12)
    })

    it('throws BadRequestException when no candidate matches the token', async () => {
      mockPrismaService.user.findUnique.mockResolvedValueOnce({
        ...mockUser,
        passwordResetToken: 'hashed_other_token',
        passwordResetTokenAt: new Date(),
      })
      mockBcryptCompare.mockResolvedValueOnce(false)

      await expect(authService.resetPassword('wrong_token', 'new_password')).rejects.toThrow(
        BadRequestException,
      )
    })

    it('throws BadRequestException when no candidates with valid reset tokens exist', async () => {
      mockPrismaService.user.findUnique.mockResolvedValueOnce(null)

      await expect(authService.resetPassword('any_token', 'new_password')).rejects.toThrow(
        BadRequestException,
      )
    })

    // #539: looks up by SHA-256 digest (O(1)) instead of bcrypt-looping every
    // unexpired token row — assert the lookup is keyed, not a table scan.
    it('looks up the candidate by the token SHA-256 digest instead of scanning all users', async () => {
      const userWithResetToken = {
        ...mockUser,
        passwordResetToken: 'hashed_reset_token',
        passwordResetTokenAt: new Date(),
      }
      mockPrismaService.user.findUnique.mockResolvedValueOnce(userWithResetToken)
      mockBcryptCompare.mockResolvedValueOnce(true)
      mockPrismaService.$transaction.mockResolvedValueOnce(undefined)

      const expectedDigest = crypto.createHash('sha256').update('plain-uuid-token').digest('hex')

      await authService.resetPassword('plain-uuid-token', 'new_secure_password')

      expect(mockPrismaService.user.findUnique).toHaveBeenCalledWith({
        where: { passwordResetTokenLookup: expectedDigest },
      })
    })

    it('throws BadRequestException and does not run the transaction when the stored token is expired', async () => {
      const expiredCandidate = {
        ...mockUser,
        passwordResetToken: 'hashed_reset_token',
        passwordResetTokenAt: new Date(Date.now() - 2 * 60 * 60 * 1000), // 2h ago, window is 1h
      }
      mockPrismaService.user.findUnique.mockResolvedValueOnce(expiredCandidate)

      await expect(authService.resetPassword('plain-uuid-token', 'new_password')).rejects.toThrow(
        BadRequestException,
      )
      expect(mockPrismaService.$transaction).not.toHaveBeenCalled()
    })
  })

  describe('changePassword', () => {
    it('updates the password and revokes every session except the current one', async () => {
      mockUsersService.findById.mockResolvedValueOnce(mockUser)
      mockUsersService.verifyPassword.mockResolvedValueOnce(true)
      mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce({
        userId: mockUser.id,
        familyId: MOCK_FAMILY_ID,
      })
      mockPrismaService.$transaction.mockResolvedValueOnce(undefined)

      await authService.changePassword(
        mockUser.id,
        MOCK_TOKEN_ID,
        'current_password',
        'NewStrong123',
      )

      expect(mockUsersService.verifyPassword).toHaveBeenCalledWith(
        'current_password',
        mockUser.password,
      )
      expect(mockPrismaService.$transaction).toHaveBeenCalledTimes(1)
      expect(mockPrismaService.user.update).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: { password: 'hashed_value' },
      })
      expect(mockPrismaService.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: mockUser.id, NOT: { familyId: MOCK_FAMILY_ID } },
      })
      expect(mockBcryptHash).toHaveBeenCalledWith('NewStrong123', 12)
    })

    it('revokes all sessions when the current session cannot be found', async () => {
      mockUsersService.findById.mockResolvedValueOnce(mockUser)
      mockUsersService.verifyPassword.mockResolvedValueOnce(true)
      mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce(null)
      mockPrismaService.$transaction.mockResolvedValueOnce(undefined)

      await authService.changePassword(
        mockUser.id,
        MOCK_TOKEN_ID,
        'current_password',
        'NewStrong123',
      )

      expect(mockPrismaService.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: mockUser.id },
      })
    })

    it('does not spare a session family that belongs to another user', async () => {
      mockUsersService.findById.mockResolvedValueOnce(mockUser)
      mockUsersService.verifyPassword.mockResolvedValueOnce(true)
      mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce({
        userId: 'different-user-id',
        familyId: MOCK_FAMILY_ID,
      })
      mockPrismaService.$transaction.mockResolvedValueOnce(undefined)

      await authService.changePassword(
        mockUser.id,
        MOCK_TOKEN_ID,
        'current_password',
        'NewStrong123',
      )

      expect(mockPrismaService.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: mockUser.id },
      })
    })

    it('throws UnauthorizedException when current password is incorrect', async () => {
      mockUsersService.findById.mockResolvedValueOnce(mockUser)
      mockUsersService.verifyPassword.mockResolvedValueOnce(false)

      await expect(
        authService.changePassword(mockUser.id, MOCK_TOKEN_ID, 'wrong_password', 'NewStrong123'),
      ).rejects.toThrow(UnauthorizedException)
      expect(mockPrismaService.$transaction).not.toHaveBeenCalled()
    })

    it('throws UnauthorizedException when user is not found', async () => {
      mockUsersService.findById.mockResolvedValueOnce(null)

      await expect(
        authService.changePassword('non-existent-id', MOCK_TOKEN_ID, 'pwd', 'NewStrong123'),
      ).rejects.toThrow(UnauthorizedException)
    })
  })
})
