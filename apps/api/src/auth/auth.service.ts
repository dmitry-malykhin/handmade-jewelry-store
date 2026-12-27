import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import { Role, type User } from '@prisma/client'
import * as Sentry from '@sentry/nestjs'
import * as bcrypt from 'bcrypt'
import * as crypto from 'crypto'
import { PASSWORD_BREACHED_ERROR_CODE } from '@jewelry/shared'
import { WELCOME_DISCOUNT_CODE, WELCOME_DISCOUNT_PERCENT } from '../discounts/welcome-code'
import { EmailService } from '../email/email.service'
import { buildUnsubscribeUrl } from '../newsletter/newsletter.service'
import { PrismaService } from '../prisma/prisma.service'
import { getFrontendUrl } from '../common/config/urls'
import {
  hashPassword,
  needsPasswordRehash,
  PASSWORD_HASH_COST,
} from '../common/security/password-hash'
import { PwnedPasswordsChecker } from '../common/security/pwned-passwords/pwned-passwords-checker'
import { UsersService } from '../users/users.service'
import { buildJwtKeyRing } from './jwt-key-ring'
import { NO_SESSION_CLIENT_INFO, type SessionClientInfo } from './sessions/session-client-info'
import { computeLoginLockDurationMs, LOGIN_LOCKOUT_NOTIFY_AT_FAILURES } from './login-lockout'
import {
  MfaService,
  type MfaChallengePurpose,
  type MfaEnrollmentStart,
  type SecondFactorInput,
} from './mfa/mfa.service'
import type { JwtPayload } from './strategies/jwt.strategy'

interface TokenFamilySession {
  familyId: string
  sessionStartedAt: Date
}

const REFRESH_TOKEN_HASH_ROUNDS = 10
const REFRESH_TOKEN_EXPIRES_IN_SECONDS = 7 * 24 * 60 * 60
// #712: rotation would otherwise keep a session alive forever; after this the user
// signs in again no matter how active they are.
export const SESSION_ABSOLUTE_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000
// Two tabs refreshing at once both present the same token; the second one within
// this window gets a sibling token instead of tripping reuse detection.
const REFRESH_TOKEN_REUSE_GRACE_WINDOW_MS = 20 * 1000
const PASSWORD_RESET_TOKEN_HASH_ROUNDS = 10
const PASSWORD_RESET_TOKEN_EXPIRY_MS = 60 * 60 * 1000
const EMAIL_VERIFICATION_TOKEN_HASH_ROUNDS = 10
const EMAIL_VERIFICATION_TOKEN_EXPIRY_MS = 24 * 60 * 60 * 1000
// One resend per 24h per email — blocks welcome-mail-bombing via /register.
const EMAIL_VERIFICATION_RESEND_COOLDOWN_MS = 24 * 60 * 60 * 1000

// Same cost as real password hashes, otherwise the timing side-channel stays.
let cachedDummyHash: string | null = null
function getDummyPasswordHash(): string {
  if (cachedDummyHash === null) {
    cachedDummyHash = bcrypt.hashSync('never-matches-any-password', PASSWORD_HASH_COST)
  }
  return cachedDummyHash
}

// #539: deterministic digest of the plain token, unique-indexed so
// resetPassword/verifyEmail can look up the candidate row in O(1) instead of
// bcrypt.compare-looping every unexpired token. bcrypt.compare against the
// stored salted hash remains the actual auth check.
function hashTokenForLookup(plainToken: string): string {
  return crypto.createHash('sha256').update(plainToken).digest('hex')
}

export interface AuthTokens {
  accessToken: string
  refreshToken: string
}

export type LoginOutcome =
  | { kind: 'tokens'; tokens: AuthTokens }
  | { kind: 'mfa'; mfaToken: string; isEnrollmentRequired: boolean }

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name)

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly emailService: EmailService,
    private readonly prismaService: PrismaService,
    private readonly mfaService: MfaService,
    private readonly pwnedPasswordsChecker: PwnedPasswordsChecker,
  ) {}

  // #765: register, reset and change all refuse a password from a known breach corpus.
  // errorCode lets the web show a translated message instead of the English one.
  private async assertPasswordNotBreached(plainPassword: string): Promise<void> {
    if (await this.pwnedPasswordsChecker.isPasswordBreached(plainPassword)) {
      throw new BadRequestException({
        message: 'This password has appeared in a data breach. Please choose a different one.',
        errorCode: PASSWORD_BREACHED_ERROR_CODE,
      })
    }
  }

  async validateUserCredentials(email: string, plainPassword: string): Promise<User | null> {
    const normalizedEmail = email.trim().toLowerCase()
    const user = await this.usersService.findByEmail(normalizedEmail)
    if (!user) {
      // Constant-time defense (CWE-208) — timing must not reveal registered emails.
      await bcrypt.compare(plainPassword, getDummyPasswordHash())
      return null
    }

    // Compared even while locked so a locked account answers in the same time as an
    // unlocked one with a wrong password.
    const passwordMatches = await this.usersService.verifyPassword(plainPassword, user.password)

    // #708: same null (same generic 401) as a wrong password, so the lock is not a signal
    // that the email is registered or that the guess was right.
    const isLoginLocked = user.loginLockedUntil !== null && user.loginLockedUntil > new Date()
    if (isLoginLocked) return null

    if (!passwordMatches) {
      // Not awaited: the extra DB write would make a wrong password on a real account
      // measurably slower than one on an unknown email.
      void this.recordFailedLogin(user)
      return null
    }

    await this.clearFailedLogins(user)

    if (needsPasswordRehash(user.password)) {
      await this.upgradePasswordHash(user.id, plainPassword)
    }

    return user
  }

  private async recordFailedLogin(user: User): Promise<void> {
    try {
      // Atomic increment: parallel guesses from a botnet each count.
      const { failedLoginCount } = await this.prismaService.user.update({
        where: { id: user.id },
        data: { failedLoginCount: { increment: 1 } },
        select: { failedLoginCount: true },
      })

      const lockDurationMs = computeLoginLockDurationMs(failedLoginCount)
      if (lockDurationMs === 0) return

      await this.prismaService.user.update({
        where: { id: user.id },
        data: { loginLockedUntil: new Date(Date.now() + lockDurationMs) },
      })
      this.logger.warn({
        msg: 'auth.login_locked',
        userId: user.id,
        failedLoginCount,
        lockDurationMs,
      })

      if (failedLoginCount === LOGIN_LOCKOUT_NOTIFY_AT_FAILURES) {
        await this.emailService.sendAccountLockedNotice({
          recipientEmail: user.email,
          frontendUrl: getFrontendUrl(),
        })
      }
    } catch (error) {
      this.logger.error({
        msg: 'auth.record_failed_login_failed',
        userId: user.id,
        error: String(error),
      })
    }
  }

  // #707: hashes written before the cost was unified (reset/change used cost 10) are
  // upgraded on the next successful login, the only moment the plain password is known.
  // Best effort: a failed upgrade must not block the login.
  private async upgradePasswordHash(userId: string, plainPassword: string): Promise<void> {
    try {
      await this.prismaService.user.update({
        where: { id: userId },
        data: { password: await hashPassword(plainPassword) },
      })
    } catch (error) {
      this.logger.warn({ msg: 'auth.password_rehash_failed', userId, error: String(error) })
    }
  }

  async register(email: string, plainPassword: string): Promise<{ email: string }> {
    const normalizedEmail = email.trim().toLowerCase()

    const existingUser = await this.usersService.findByEmail(normalizedEmail)
    if (existingUser) {
      throw new ConflictException('An account with this email already exists')
    }
    await this.assertPasswordNotBreached(plainPassword)

    const newUser = await this.usersService.createUser(normalizedEmail, plainPassword)
    await this.issueEmailVerificationToken(newUser.id, newUser.email)
    return { email: newUser.email }
  }

  // #709: an ADMIN gets a short-lived challenge instead of tokens and must pass TOTP
  // (or enrol first, if they never have). Everyone else gets tokens straight away.
  async login(
    user: User,
    clientInfo: SessionClientInfo = NO_SESSION_CLIENT_INFO,
  ): Promise<LoginOutcome> {
    if (!user.emailVerifiedAt) {
      throw new UnauthorizedException('Email not verified — check your inbox for the link')
    }
    if (user.role === Role.ADMIN) {
      const isEnrollmentRequired = user.totpEnabledAt === null
      const mfaToken = await this.mfaService.issueChallengeToken(
        user.id,
        isEnrollmentRequired ? 'enroll' : 'verify',
      )
      return { kind: 'mfa', mfaToken, isEnrollmentRequired }
    }
    return { kind: 'tokens', tokens: await this.generateTokens(user, clientInfo) }
  }

  async completeSecondFactorLogin(
    mfaToken: string,
    secondFactor: SecondFactorInput,
    clientInfo: SessionClientInfo = NO_SESSION_CLIENT_INFO,
  ): Promise<AuthTokens> {
    const user = await this.findUserForMfaChallenge(mfaToken, 'verify')
    const isSecondFactorValid = await this.mfaService.verifySecondFactor(user, secondFactor)
    if (!isSecondFactorValid) {
      // Wrong codes feed the same per-account lockout as wrong passwords (#708).
      await this.recordFailedLogin(user)
      throw new UnauthorizedException('Invalid verification code')
    }
    await this.clearFailedLogins(user)
    return this.generateTokens(user, clientInfo)
  }

  async startMfaEnrollment(mfaToken: string): Promise<MfaEnrollmentStart> {
    const user = await this.findUserForMfaChallenge(mfaToken, 'enroll')
    return this.mfaService.startEnrollment(user)
  }

  async confirmMfaEnrollment(
    mfaToken: string,
    code: string,
    clientInfo: SessionClientInfo = NO_SESSION_CLIENT_INFO,
  ): Promise<{ tokens: AuthTokens; recoveryCodes: string[] }> {
    const user = await this.findUserForMfaChallenge(mfaToken, 'enroll')
    const recoveryCodes = await this.mfaService.confirmEnrollment(user, code)
    if (recoveryCodes === null) {
      await this.recordFailedLogin(user)
      throw new UnauthorizedException('Invalid verification code')
    }
    await this.clearFailedLogins(user)
    return { tokens: await this.generateTokens(user, clientInfo), recoveryCodes }
  }

  private async findUserForMfaChallenge(
    mfaToken: string,
    purpose: MfaChallengePurpose,
  ): Promise<User> {
    const userId = await this.mfaService.verifyChallengeToken(mfaToken, purpose)
    const user = await this.usersService.findById(userId)
    const isLoginLocked = !!user?.loginLockedUntil && user.loginLockedUntil > new Date()
    if (!user || user.role !== Role.ADMIN || isLoginLocked) {
      throw new UnauthorizedException('Sign-in step expired, please sign in again')
    }
    return user
  }

  private async clearFailedLogins(user: User): Promise<void> {
    if (user.failedLoginCount === 0 && user.loginLockedUntil === null) return
    await this.prismaService.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, loginLockedUntil: null },
    })
  }

  async verifyEmail(plainToken: string): Promise<void> {
    const expiryThreshold = new Date(Date.now() - EMAIL_VERIFICATION_TOKEN_EXPIRY_MS)

    // #539: O(1) lookup by the token's SHA-256 digest instead of
    // bcrypt.compare-looping every unexpired token in the table.
    const candidate = await this.prismaService.user.findUnique({
      where: { emailVerificationTokenLookup: hashTokenForLookup(plainToken) },
    })

    const isEligible =
      candidate !== null &&
      candidate.emailVerificationToken !== null &&
      candidate.emailVerificationTokenAt !== null &&
      candidate.emailVerificationTokenAt >= expiryThreshold &&
      candidate.emailVerifiedAt === null

    if (!candidate || !isEligible || !candidate.emailVerificationToken) {
      throw new BadRequestException('Invalid or expired email verification token')
    }

    const tokenMatches = await bcrypt.compare(plainToken, candidate.emailVerificationToken)
    if (!tokenMatches) {
      throw new BadRequestException('Invalid or expired email verification token')
    }

    const verifiedUser = await this.prismaService.user.update({
      where: { id: candidate.id },
      data: {
        emailVerifiedAt: new Date(),
        emailVerificationToken: null,
        emailVerificationTokenAt: null,
        emailVerificationTokenLookup: null,
      },
    })

    // #525: welcome email was wired to EmailService but never triggered from
    // any flow — a verified account is the moment to greet the buyer with
    // the first-order discount code. Best-effort — a failed email must not
    // roll back the verification itself.
    try {
      await this.emailService.sendWelcome({
        recipientEmail: verifiedUser.email,
        unsubscribeUrl: buildUnsubscribeUrl(verifiedUser.email),
        welcomeCode: WELCOME_DISCOUNT_CODE,
        discountPercent: WELCOME_DISCOUNT_PERCENT,
      })
    } catch (error) {
      this.logger.error(
        `Welcome email failed for user ${verifiedUser.id} — verification itself succeeded`,
        error instanceof Error ? error.stack : String(error),
      )
    }
  }

  async resendVerificationEmail(email: string): Promise<void> {
    const normalizedEmail = email.trim().toLowerCase()
    const user = await this.usersService.findByEmail(normalizedEmail)
    // Always void — do not reveal whether the email is registered or already verified.
    if (!user || user.emailVerifiedAt) return

    // Per-email cooldown blocks welcome-mail-bombing even when per-IP throttle bypassed.
    if (
      user.emailVerificationTokenAt &&
      Date.now() - user.emailVerificationTokenAt.getTime() < EMAIL_VERIFICATION_RESEND_COOLDOWN_MS
    ) {
      return
    }

    await this.issueEmailVerificationToken(user.id, user.email)
  }

  private async issueEmailVerificationToken(userId: string, recipientEmail: string): Promise<void> {
    const plainToken = crypto.randomUUID()
    const hashedToken = await bcrypt.hash(plainToken, EMAIL_VERIFICATION_TOKEN_HASH_ROUNDS)

    await this.prismaService.user.update({
      where: { id: userId },
      data: {
        emailVerificationToken: hashedToken,
        emailVerificationTokenAt: new Date(),
        emailVerificationTokenLookup: hashTokenForLookup(plainToken),
      },
    })

    const frontendUrl = getFrontendUrl()
    void this.emailService.sendEmailVerification({
      recipientEmail,
      verificationToken: plainToken,
      frontendUrl,
    })
  }

  async refreshTokens(
    userId: string,
    tokenId: string,
    incomingRefreshToken: string,
    clientInfo: SessionClientInfo = NO_SESSION_CLIENT_INFO,
  ): Promise<AuthTokens> {
    const storedToken = await this.prismaService.refreshToken.findUnique({
      where: { id: tokenId },
    })

    if (!storedToken || storedToken.userId !== userId) {
      throw new UnauthorizedException('Refresh token invalid or revoked')
    }

    const now = new Date()
    if (storedToken.expiresAt < now) {
      await this.prismaService.refreshToken.delete({ where: { id: tokenId } })
      throw new UnauthorizedException('Refresh token expired')
    }

    if (now.getTime() - storedToken.sessionStartedAt.getTime() > SESSION_ABSOLUTE_LIFETIME_MS) {
      await this.prismaService.refreshToken.deleteMany({
        where: { familyId: storedToken.familyId, userId },
      })
      throw new UnauthorizedException('Session expired, please log in again')
    }

    const tokenMatches = await bcrypt.compare(incomingRefreshToken, storedToken.tokenHash)
    if (!tokenMatches) {
      // Valid signature but wrong token for this row: only possible with a leaked signing secret.
      await this.revokeRefreshTokenFamily(storedToken.familyId, userId, 'hash_mismatch')
      throw new UnauthorizedException('Refresh token reuse detected, please log in again')
    }

    // Conditional update is the race guard: of two concurrent refreshes only one
    // flips usedAt, the other sees count 0 and falls into the grace-window check.
    const { count: markedAsUsedCount } = await this.prismaService.refreshToken.updateMany({
      where: { id: tokenId, usedAt: null },
      data: { usedAt: now },
    })

    if (markedAsUsedCount === 0) {
      const usedAt = storedToken.usedAt ?? now
      const isWithinGraceWindow =
        now.getTime() - usedAt.getTime() <= REFRESH_TOKEN_REUSE_GRACE_WINDOW_MS
      if (!isWithinGraceWindow) {
        await this.revokeRefreshTokenFamily(storedToken.familyId, userId, 'replay')
        throw new UnauthorizedException('Refresh token reuse detected, please log in again')
      }
    }

    const user = await this.usersService.findById(userId)
    if (!user) throw new UnauthorizedException('User not found')

    return this.generateTokens(user, clientInfo, {
      familyId: storedToken.familyId,
      sessionStartedAt: storedToken.sessionStartedAt,
    })
  }

  async forgotPassword(email: string): Promise<void> {
    const normalizedEmail = email.trim().toLowerCase()
    const user = await this.usersService.findByEmail(normalizedEmail)
    // Always void — never reveal whether an email is registered. The token hash, DB write
    // and e-mail run after the response (#765): awaiting them made a known address
    // measurably slower than an unknown one.
    if (!user) return
    void this.issuePasswordResetToken(user.id, normalizedEmail).catch((error: unknown) => {
      this.logger.error({
        msg: 'auth.password_reset_issue_failed',
        userId: user.id,
        errorName: error instanceof Error ? error.name : 'unknown',
      })
    })
  }

  private async issuePasswordResetToken(userId: string, normalizedEmail: string): Promise<void> {
    const plainToken = crypto.randomUUID()
    const hashedToken = await bcrypt.hash(plainToken, PASSWORD_RESET_TOKEN_HASH_ROUNDS)

    await this.prismaService.user.update({
      where: { id: userId },
      data: {
        passwordResetToken: hashedToken,
        passwordResetTokenAt: new Date(),
        passwordResetTokenLookup: hashTokenForLookup(plainToken),
      },
    })

    const frontendUrl = getFrontendUrl()
    void this.emailService.sendPasswordReset({
      recipientEmail: normalizedEmail,
      resetToken: plainToken,
      frontendUrl,
    })
  }

  async resetPassword(plainToken: string, newPassword: string): Promise<void> {
    const expiryThreshold = new Date(Date.now() - PASSWORD_RESET_TOKEN_EXPIRY_MS)

    // #539: O(1) lookup by the token's SHA-256 digest instead of
    // bcrypt.compare-looping every unexpired token in the table.
    const candidate = await this.prismaService.user.findUnique({
      where: { passwordResetTokenLookup: hashTokenForLookup(plainToken) },
    })

    const isEligible =
      candidate !== null &&
      candidate.passwordResetToken !== null &&
      candidate.passwordResetTokenAt !== null &&
      candidate.passwordResetTokenAt >= expiryThreshold

    if (!candidate || !isEligible || !candidate.passwordResetToken) {
      throw new BadRequestException('Invalid or expired password reset token')
    }

    const tokenMatches = await bcrypt.compare(plainToken, candidate.passwordResetToken)
    if (!tokenMatches) {
      throw new BadRequestException('Invalid or expired password reset token')
    }
    await this.assertPasswordNotBreached(newPassword)

    const hashedPassword = await hashPassword(newPassword)

    await this.prismaService.$transaction([
      this.prismaService.user.update({
        where: { id: candidate.id },
        data: {
          password: hashedPassword,
          passwordResetToken: null,
          passwordResetTokenAt: null,
          passwordResetTokenLookup: null,
          // #708: proving control of the mailbox lifts a brute-force lock
          failedLoginCount: 0,
          loginLockedUntil: null,
        },
      }),
      this.prismaService.refreshToken.deleteMany({ where: { userId: candidate.id } }),
    ])
  }

  async changePassword(
    userId: string,
    currentTokenId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = await this.usersService.findById(userId)
    if (!user) throw new UnauthorizedException('User not found')

    const passwordMatches = await this.usersService.verifyPassword(currentPassword, user.password)
    if (!passwordMatches) {
      throw new UnauthorizedException('Current password is incorrect')
    }
    await this.assertPasswordNotBreached(newPassword)

    const hashedPassword = await hashPassword(newPassword)
    const currentSession = await this.prismaService.refreshToken.findUnique({
      where: { id: currentTokenId },
      select: { userId: true, familyId: true },
    })
    const currentFamilyId = currentSession?.userId === userId ? currentSession.familyId : undefined

    // #743: every other session is revoked; the one that changed the password stays
    // signed in. Since #705 deleting its rows would also kill its access token at once.
    await this.prismaService.$transaction([
      this.prismaService.user.update({
        where: { id: userId },
        data: { password: hashedPassword },
      }),
      this.prismaService.refreshToken.deleteMany({
        where: currentFamilyId ? { userId, NOT: { familyId: currentFamilyId } } : { userId },
      }),
    ])
  }

  // #704: keyed on the refresh cookie, not the access token, so logout still works after
  // the 15-minute access token has expired. Idempotent: a missing, forged or already
  // revoked token is simply nothing to delete.
  async logout(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) return

    const verificationSecret = buildJwtKeyRing(
      this.configService,
      'refresh',
    ).resolveVerificationSecret(rawRefreshToken)
    if (!verificationSecret) return

    let refreshPayload: JwtPayload
    try {
      // ignoreExpiration: the signature already proves we issued the token, and deleting
      // the rows of an expired session is harmless.
      refreshPayload = await this.jwtService.verifyAsync<JwtPayload>(rawRefreshToken, {
        secret: verificationSecret,
        algorithms: ['HS256'],
        ignoreExpiration: true,
      })
    } catch {
      return
    }
    if (!refreshPayload.tokenId) return

    const currentToken = await this.prismaService.refreshToken.findUnique({
      where: { id: refreshPayload.tokenId },
      select: { userId: true, familyId: true },
    })
    if (!currentToken || currentToken.userId !== refreshPayload.sub) return
    const userId = currentToken.userId

    // Whole family, not just the current row: rotated rows of this session must not
    // outlive the logout.
    await this.prismaService.refreshToken.deleteMany({
      where: { familyId: currentToken.familyId, userId },
    })
  }

  private async revokeRefreshTokenFamily(
    familyId: string,
    userId: string,
    reason: 'replay' | 'hash_mismatch',
  ): Promise<void> {
    const { count: revokedTokenCount } = await this.prismaService.refreshToken.deleteMany({
      where: { familyId, userId },
    })

    this.logger.warn({
      msg: 'auth.refresh_token_reuse',
      userId,
      familyId,
      reason,
      revokedTokenCount,
    })
    Sentry.captureMessage('Refresh token reuse detected, session family revoked', {
      level: 'warning',
      tags: { 'auth.event': 'refresh_token_reuse', 'auth.reuse_reason': reason },
      extra: { userId, familyId, revokedTokenCount },
    })
  }

  private async generateTokens(
    user: User,
    clientInfo: SessionClientInfo,
    session: TokenFamilySession = { familyId: crypto.randomUUID(), sessionStartedAt: new Date() },
  ): Promise<AuthTokens> {
    const refreshSigningKey = buildJwtKeyRing(this.configService, 'refresh').signingKey
    // Capped at the absolute session end so the last refresh token cannot outlive it.
    const refreshLifetimeMs = Math.min(
      REFRESH_TOKEN_EXPIRES_IN_SECONDS * 1000,
      session.sessionStartedAt.getTime() + SESSION_ABSOLUTE_LIFETIME_MS - Date.now(),
    )
    const refreshLifetimeSeconds = Math.max(1, Math.floor(refreshLifetimeMs / 1000))
    const expiresAt = new Date(Date.now() + refreshLifetimeSeconds * 1000)

    // Pre-generate so the same ID lives in both tokens AND in RefreshToken.id
    // — enables O(1) session lookup.
    const tokenId = crypto.randomUUID()

    const basePayload: JwtPayload = { sub: user.id, email: user.email, role: user.role, tokenId }

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(basePayload),
      this.jwtService.signAsync(basePayload, {
        secret: refreshSigningKey.secret,
        keyid: refreshSigningKey.keyId,
        expiresIn: refreshLifetimeSeconds,
      }),
    ])

    const tokenHash = await bcrypt.hash(refreshToken, REFRESH_TOKEN_HASH_ROUNDS)

    await this.prismaService.refreshToken.create({
      data: {
        id: tokenId,
        tokenHash,
        userId: user.id,
        expiresAt,
        familyId: session.familyId,
        sessionStartedAt: session.sessionStartedAt,
        userAgent: clientInfo.userAgent,
        ipPrefix: clientInfo.ipPrefix,
      },
    })

    return { accessToken, refreshToken }
  }
}
