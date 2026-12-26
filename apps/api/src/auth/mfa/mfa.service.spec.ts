import { BadRequestException, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import { Role, type User } from '@prisma/client'
import * as bcrypt from 'bcrypt'
import { PrismaService } from '../../prisma/prisma.service'
import { MfaService } from './mfa.service'
import { computeTotpCode, decodeBase32, getTotpTimeStep } from './totp'
import { encryptTotpSecret, resolveTotpEncryptionKey } from './totp-secret-box'

const JWT_SECRET = 'mfa-spec-jwt-secret'

const mockPrismaService = {
  user: { update: jest.fn(), updateMany: jest.fn() },
  $executeRaw: jest.fn(),
}

const configService = {
  getOrThrow: (key: string) => (key === 'JWT_SECRET' ? JWT_SECRET : ''),
  get: () => undefined,
} as unknown as ConfigService

const adminUser: User = {
  id: 'admin-1',
  email: 'admin@example.com',
  password: 'hash',
  role: Role.ADMIN,
  name: null,
  phone: null,
  passwordResetToken: null,
  passwordResetTokenAt: null,
  passwordResetTokenLookup: null,
  emailVerifiedAt: new Date(),
  emailVerificationToken: null,
  emailVerificationTokenAt: null,
  emailVerificationTokenLookup: null,
  loyaltyBalance: 0,
  failedLoginCount: 0,
  loginLockedUntil: null,
  totpSecretEncrypted: null,
  totpPendingSecretEncrypted: null,
  totpEnabledAt: null,
  totpLastUsedStep: null,
  totpRecoveryCodeHashes: [],
  createdAt: new Date(),
  updatedAt: new Date(),
}

const SECRET_BASE32 = 'JBSWY3DPEHPK3PXP'
const currentCode = () => computeTotpCode(decodeBase32(SECRET_BASE32), getTotpTimeStep(Date.now()))

describe('MfaService', () => {
  let mfaService: MfaService
  let encryptionKey: Buffer
  const originalJwtSecret = process.env.JWT_SECRET

  beforeAll(() => {
    process.env.JWT_SECRET = JWT_SECRET
    encryptionKey = resolveTotpEncryptionKey(process.env)
  })

  afterAll(() => {
    process.env.JWT_SECRET = originalJwtSecret
  })

  beforeEach(() => {
    jest.clearAllMocks()
    mfaService = new MfaService(
      mockPrismaService as unknown as PrismaService,
      new JwtService({}),
      configService,
    )
  })

  describe('challenge tokens', () => {
    it('round-trips the user id for the same purpose', async () => {
      const mfaToken = await mfaService.issueChallengeToken('admin-1', 'verify')

      await expect(mfaService.verifyChallengeToken(mfaToken, 'verify')).resolves.toBe('admin-1')
    })

    it('rejects an enrolment challenge used as a verify challenge', async () => {
      const mfaToken = await mfaService.issueChallengeToken('admin-1', 'enroll')

      await expect(mfaService.verifyChallengeToken(mfaToken, 'verify')).rejects.toThrow(
        UnauthorizedException,
      )
    })

    it('rejects an access token signed with JWT_SECRET (different signing key)', async () => {
      const accessToken = await new JwtService({ secret: JWT_SECRET }).signAsync({
        sub: 'admin-1',
        purpose: 'verify',
      })

      await expect(mfaService.verifyChallengeToken(accessToken, 'verify')).rejects.toThrow(
        UnauthorizedException,
      )
    })
  })

  describe('enrolment', () => {
    it('stores the new secret encrypted as pending and returns the otpauth URI', async () => {
      const enrollment = await mfaService.startEnrollment(adminUser)

      expect(enrollment.otpauthUri).toContain(`secret=${enrollment.manualEntryKey}`)
      expect(enrollment.otpauthUri).toContain('admin%40example.com')
      const storedPending = mockPrismaService.user.update.mock.calls[0][0].data
        .totpPendingSecretEncrypted as string
      expect(storedPending).toMatch(/^v1:/)
      expect(storedPending).not.toContain(enrollment.manualEntryKey)
    })

    it('refuses to start again once two-factor is enabled', async () => {
      await expect(
        mfaService.startEnrollment({ ...adminUser, totpEnabledAt: new Date() }),
      ).rejects.toThrow(BadRequestException)
    })

    it('returns null for a wrong code and enables nothing', async () => {
      const pendingAdmin = {
        ...adminUser,
        totpPendingSecretEncrypted: encryptTotpSecret(SECRET_BASE32, encryptionKey),
      }

      await expect(mfaService.confirmEnrollment(pendingAdmin, '000000')).resolves.toBeNull()
      expect(mockPrismaService.user.update).not.toHaveBeenCalled()
    })

    it('enables two-factor and returns ten recovery codes, stored only as hashes', async () => {
      const pendingSecret = encryptTotpSecret(SECRET_BASE32, encryptionKey)
      const pendingAdmin = { ...adminUser, totpPendingSecretEncrypted: pendingSecret }

      const recoveryCodes = await mfaService.confirmEnrollment(pendingAdmin, currentCode())

      expect(recoveryCodes).toHaveLength(10)
      for (const recoveryCode of recoveryCodes!) {
        expect(recoveryCode).toMatch(/^[A-Z2-7]{5}-[A-Z2-7]{5}$/)
      }
      const savedData = mockPrismaService.user.update.mock.calls[0][0].data
      expect(savedData.totpSecretEncrypted).toBe(pendingSecret)
      expect(savedData.totpPendingSecretEncrypted).toBeNull()
      expect(savedData.totpEnabledAt).toBeInstanceOf(Date)
      expect(savedData.totpRecoveryCodeHashes).toHaveLength(10)
      expect(savedData.totpRecoveryCodeHashes.join()).not.toContain(recoveryCodes![0])
    }, 20_000)
  })

  describe('verifySecondFactor', () => {
    const enrolledAdmin = () => ({
      ...adminUser,
      totpEnabledAt: new Date(),
      totpSecretEncrypted: encryptTotpSecret(SECRET_BASE32, encryptionKey),
    })

    it('accepts the current authenticator code and records its step', async () => {
      mockPrismaService.user.updateMany.mockResolvedValueOnce({ count: 1 })

      await expect(
        mfaService.verifySecondFactor(enrolledAdmin(), { code: currentCode() }),
      ).resolves.toBe(true)
      expect(mockPrismaService.user.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { totpLastUsedStep: expect.any(Number) },
        }),
      )
    })

    it('treats a code whose step another request already consumed as a replay', async () => {
      mockPrismaService.user.updateMany.mockResolvedValueOnce({ count: 0 })

      await expect(
        mfaService.verifySecondFactor(enrolledAdmin(), { code: currentCode() }),
      ).resolves.toBe(false)
    })

    it('rejects a wrong authenticator code', async () => {
      await expect(
        mfaService.verifySecondFactor(enrolledAdmin(), { code: '000000' }),
      ).resolves.toBe(false)
    })

    it('consumes a matching recovery code, typed in lower case without the dash', async () => {
      const recoveryCodeHash = await bcrypt.hash('ABCDE23456', 4)
      mockPrismaService.$executeRaw.mockResolvedValueOnce(1)

      await expect(
        mfaService.verifySecondFactor(
          { ...enrolledAdmin(), totpRecoveryCodeHashes: [recoveryCodeHash] },
          { recoveryCode: 'abcde 23456' },
        ),
      ).resolves.toBe(true)
      expect(mockPrismaService.$executeRaw).toHaveBeenCalledTimes(1)
    })

    it('refuses a recovery code that was consumed in parallel', async () => {
      const recoveryCodeHash = await bcrypt.hash('ABCDE23456', 4)
      mockPrismaService.$executeRaw.mockResolvedValueOnce(0)

      await expect(
        mfaService.verifySecondFactor(
          { ...enrolledAdmin(), totpRecoveryCodeHashes: [recoveryCodeHash] },
          { recoveryCode: 'ABCDE-23456' },
        ),
      ).resolves.toBe(false)
    })

    it('rejects an unknown recovery code', async () => {
      const recoveryCodeHash = await bcrypt.hash('ABCDE23456', 4)

      await expect(
        mfaService.verifySecondFactor(
          { ...enrolledAdmin(), totpRecoveryCodeHashes: [recoveryCodeHash] },
          { recoveryCode: 'ZZZZZ-77777' },
        ),
      ).resolves.toBe(false)
      expect(mockPrismaService.$executeRaw).not.toHaveBeenCalled()
    })

    it('refuses everything for an admin who never enabled two-factor', async () => {
      await expect(mfaService.verifySecondFactor(adminUser, { code: currentCode() })).resolves.toBe(
        false,
      )
    })

    it('asks for a code when neither field is given', async () => {
      await expect(mfaService.verifySecondFactor(enrolledAdmin(), {})).rejects.toThrow(
        BadRequestException,
      )
    })
  })
})
