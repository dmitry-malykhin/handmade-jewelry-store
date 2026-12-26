import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import type { User } from '@prisma/client'
import * as bcrypt from 'bcrypt'
import * as crypto from 'crypto'
import { PrismaService } from '../../prisma/prisma.service'
import { buildOtpauthUri, encodeBase32, generateTotpSecret, verifyTotpCode } from './totp'
import { decryptTotpSecret, encryptTotpSecret, resolveTotpEncryptionKey } from './totp-secret-box'

export type MfaChallengePurpose = 'verify' | 'enroll'

interface MfaChallengePayload {
  sub: string
  purpose: MfaChallengePurpose
}

export interface MfaEnrollmentStart {
  otpauthUri: string
  manualEntryKey: string
}

export interface SecondFactorInput {
  code?: string
  recoveryCode?: string
}

// Enrolment needs time to install an app and scan; a sign-in code takes seconds.
const CHALLENGE_LIFETIME_SECONDS: Record<MfaChallengePurpose, number> = {
  verify: 5 * 60,
  enroll: 10 * 60,
}
const RECOVERY_CODE_COUNT = 10
// Recovery codes are 50 random bits; bcrypt cost 10 is plenty behind the login lockout.
const RECOVERY_CODE_HASH_ROUNDS = 10
const DEFAULT_TOTP_ISSUER = 'Senichka'

function normalizeRecoveryCode(recoveryCode: string): string {
  return recoveryCode.toUpperCase().replace(/[\s-]/g, '')
}

function generateRecoveryCode(): string {
  const randomCharacters = encodeBase32(crypto.randomBytes(7)).slice(0, 10)
  return `${randomCharacters.slice(0, 5)}-${randomCharacters.slice(5)}`
}

@Injectable()
export class MfaService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  // A separate key (derived from JWT_SECRET) so a challenge token can never pass as an
  // access token, and an access token can never pass as a challenge.
  private getChallengeSigningSecret(): string {
    return crypto
      .createHmac('sha256', this.configService.getOrThrow<string>('JWT_SECRET'))
      .update('mfa-challenge')
      .digest('hex')
  }

  private getEncryptionKey(): Buffer {
    return resolveTotpEncryptionKey(process.env)
  }

  issueChallengeToken(userId: string, purpose: MfaChallengePurpose): Promise<string> {
    const payload: MfaChallengePayload = { sub: userId, purpose }
    return this.jwtService.signAsync(payload, {
      secret: this.getChallengeSigningSecret(),
      algorithm: 'HS256',
      expiresIn: CHALLENGE_LIFETIME_SECONDS[purpose],
    })
  }

  async verifyChallengeToken(
    mfaToken: string,
    expectedPurpose: MfaChallengePurpose,
  ): Promise<string> {
    try {
      const payload = await this.jwtService.verifyAsync<MfaChallengePayload>(mfaToken, {
        secret: this.getChallengeSigningSecret(),
        algorithms: ['HS256'],
      })
      if (payload.purpose !== expectedPurpose || !payload.sub) throw new Error('wrong purpose')
      return payload.sub
    } catch {
      throw new UnauthorizedException('Sign-in step expired, please sign in again')
    }
  }

  async startEnrollment(user: User): Promise<MfaEnrollmentStart> {
    if (user.totpEnabledAt) {
      throw new BadRequestException('Two-factor authentication is already set up')
    }
    const secretBase32 = generateTotpSecret()
    await this.prismaService.user.update({
      where: { id: user.id },
      data: {
        totpPendingSecretEncrypted: encryptTotpSecret(secretBase32, this.getEncryptionKey()),
      },
    })
    return {
      otpauthUri: buildOtpauthUri({
        issuer: this.configService.get<string>('TOTP_ISSUER') || DEFAULT_TOTP_ISSUER,
        accountName: user.email,
        secretBase32,
      }),
      manualEntryKey: secretBase32,
    }
  }

  // Returns the plain recovery codes (shown once), or null when the code is wrong.
  async confirmEnrollment(user: User, code: string): Promise<string[] | null> {
    if (user.totpEnabledAt) {
      throw new BadRequestException('Two-factor authentication is already set up')
    }
    if (!user.totpPendingSecretEncrypted) {
      throw new BadRequestException('Start the authenticator setup first')
    }
    const secretBase32 = decryptTotpSecret(user.totpPendingSecretEncrypted, this.getEncryptionKey())
    const matchedStep = verifyTotpCode({
      secretBase32,
      code,
      nowMs: Date.now(),
      lastUsedStep: null,
    })
    if (matchedStep === null) return null

    const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, generateRecoveryCode)
    const recoveryCodeHashes = await Promise.all(
      recoveryCodes.map((recoveryCode) =>
        bcrypt.hash(normalizeRecoveryCode(recoveryCode), RECOVERY_CODE_HASH_ROUNDS),
      ),
    )
    await this.prismaService.user.update({
      where: { id: user.id },
      data: {
        totpSecretEncrypted: user.totpPendingSecretEncrypted,
        totpPendingSecretEncrypted: null,
        totpEnabledAt: new Date(),
        totpLastUsedStep: matchedStep,
        totpRecoveryCodeHashes: recoveryCodeHashes,
      },
    })
    return recoveryCodes
  }

  async verifySecondFactor(user: User, secondFactor: SecondFactorInput): Promise<boolean> {
    if (!user.totpEnabledAt || !user.totpSecretEncrypted) return false
    if (secondFactor.code) {
      return this.verifyAuthenticatorCode(user, user.totpSecretEncrypted, secondFactor.code)
    }
    if (secondFactor.recoveryCode) return this.consumeRecoveryCode(user, secondFactor.recoveryCode)
    throw new BadRequestException('Enter the code from your authenticator app or a recovery code')
  }

  private async verifyAuthenticatorCode(
    user: User,
    encryptedSecret: string,
    code: string,
  ): Promise<boolean> {
    const secretBase32 = decryptTotpSecret(encryptedSecret, this.getEncryptionKey())
    const matchedStep = verifyTotpCode({
      secretBase32,
      code,
      nowMs: Date.now(),
      lastUsedStep: user.totpLastUsedStep,
    })
    if (matchedStep === null) return false

    // Conditional write: of two parallel requests with the same code only one advances
    // the step; the other is a replay.
    const { count: advancedCount } = await this.prismaService.user.updateMany({
      where: {
        id: user.id,
        OR: [{ totpLastUsedStep: null }, { totpLastUsedStep: { lt: matchedStep } }],
      },
      data: { totpLastUsedStep: matchedStep },
    })
    return advancedCount === 1
  }

  private async consumeRecoveryCode(user: User, recoveryCode: string): Promise<boolean> {
    const normalizedCode = normalizeRecoveryCode(recoveryCode)
    for (const recoveryCodeHash of user.totpRecoveryCodeHashes) {
      if (!(await bcrypt.compare(normalizedCode, recoveryCodeHash))) continue

      // array_remove in one statement, guarded by "still present": one code cannot sign in
      // twice in parallel, and two different codes used at once do not overwrite each other.
      const consumedCount = await this.prismaService.$executeRaw`
        UPDATE "User"
        SET "totpRecoveryCodeHashes" = array_remove("totpRecoveryCodeHashes", ${recoveryCodeHash})
        WHERE "id" = ${user.id} AND ${recoveryCodeHash} = ANY("totpRecoveryCodeHashes")`
      return consumedCount === 1
    }
    return false
  }
}
