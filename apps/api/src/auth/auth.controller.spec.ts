import { JwtAuthGuard } from './guards/jwt-auth.guard'
import { GUARDS_METADATA } from '@nestjs/common/constants'
import { TrustedOriginGuard } from './guards/trusted-origin.guard'
import { Test, TestingModule } from '@nestjs/testing'
import { Role } from '@prisma/client'
import { AuthController } from './auth.controller'
import { AuthService } from './auth.service'
import { SessionsService } from './sessions/sessions.service'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

const mockUser = {
  id: 'user_test_1',
  email: 'test@example.com',
  password: 'hashed_password',
  role: Role.USER,
  tokenId: 'mock-token-id',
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

const mockSessionsService = {
  listActiveSessions: jest.fn(),
  revokeSession: jest.fn(),
  revokeOtherSessions: jest.fn(),
}

const mockTokens = { accessToken: 'access_token_abc', refreshToken: 'refresh_token_xyz' }

const mockAuthService = {
  register: jest.fn(),
  login: jest.fn(),
  refreshTokens: jest.fn(),
  logout: jest.fn(),
  verifyEmail: jest.fn(),
  resendVerificationEmail: jest.fn(),
  changePassword: jest.fn(),
  completeSecondFactorLogin: jest.fn(),
  startMfaEnrollment: jest.fn(),
  confirmMfaEnrollment: jest.fn(),
}

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/auth')
  await $allureSubSuite('auth.controller')
  await $allureSeverity('normal')
})

describe('AuthController', () => {
  let authController: AuthController

  beforeEach(async () => {
    jest.clearAllMocks()

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        { provide: SessionsService, useValue: mockSessionsService },
      ],
    }).compile()

    authController = module.get<AuthController>(AuthController)
  })

  function buildMockResponse() {
    return { cookie: jest.fn(), clearCookie: jest.fn() } as unknown as Parameters<
      typeof authController.login
    >[3]
  }

  const SIGN_IN_CLIENT_INFO = { userAgent: 'Mozilla/5.0 Firefox/130.0', ipPrefix: '203.0.113.x' }
  const signInRequest = {
    headers: { 'user-agent': SIGN_IN_CLIENT_INFO.userAgent },
    ip: '203.0.113.57',
  } as unknown as Parameters<typeof authController.login>[2]

  describe('register', () => {
    it('calls authService.register and returns just the email (no session started)', async () => {
      mockAuthService.register.mockResolvedValueOnce({ email: 'new@example.com' })

      const result = await authController.register({
        email: 'new@example.com',
        password: 'password123',
        termsAccepted: true,
      })

      expect(mockAuthService.register).toHaveBeenCalledWith('new@example.com', 'password123')
      expect(result).toEqual({ email: 'new@example.com' })
    })
  })

  describe('verify-email', () => {
    it('delegates to authService.verifyEmail with the token and returns { verified: true }', async () => {
      mockAuthService.verifyEmail.mockResolvedValueOnce(undefined)

      const result = await authController.verifyEmail({ token: 'plain-verify-token' })

      expect(mockAuthService.verifyEmail).toHaveBeenCalledWith('plain-verify-token')
      expect(result).toEqual({ verified: true })
    })
  })

  describe('resend-verification', () => {
    it('delegates to authService.resendVerificationEmail with the email', async () => {
      mockAuthService.resendVerificationEmail.mockResolvedValueOnce(undefined)

      const result = await authController.resendVerification({ email: 'test@example.com' })

      expect(mockAuthService.resendVerificationEmail).toHaveBeenCalledWith('test@example.com')
      expect(result).toEqual({ status: 'ok' })
    })
  })

  describe('login', () => {
    it('calls authService.login and sets refresh cookie', async () => {
      mockAuthService.login.mockResolvedValueOnce({ kind: 'tokens', tokens: mockTokens })
      const response = buildMockResponse()

      const result = await authController.login(
        mockUser,
        { email: mockUser.email, password: 'password123' },
        signInRequest,
        response,
      )

      expect(mockAuthService.login).toHaveBeenCalledWith(mockUser, SIGN_IN_CLIENT_INFO)
      // #702: the refresh token lives only in the HttpOnly cookie, never in the body
      expect(result).toEqual({ accessToken: mockTokens.accessToken })
      expect(result).not.toHaveProperty('refreshToken')
      expect(response.cookie).toHaveBeenCalledWith(
        'refreshToken',
        mockTokens.refreshToken,
        expect.objectContaining({ httpOnly: true }),
      )
    })

    it('returns the MFA challenge without a cookie or access token for an admin (#709)', async () => {
      mockAuthService.login.mockResolvedValueOnce({
        kind: 'mfa',
        mfaToken: 'challenge-token',
        isEnrollmentRequired: true,
      })
      const response = buildMockResponse()

      const result = await authController.login(
        mockUser,
        { email: mockUser.email, password: 'password123' },
        signInRequest,
        response,
      )

      expect(result).toEqual({
        mfaRequired: true,
        mfaEnrollmentRequired: true,
        mfaToken: 'challenge-token',
      })
      expect(response.cookie).not.toHaveBeenCalled()
    })
  })

  describe('MFA endpoints (#709)', () => {
    it('verifyMfa sets the refresh cookie and returns only the access token', async () => {
      mockAuthService.completeSecondFactorLogin.mockResolvedValueOnce(mockTokens)
      const response = buildMockResponse()

      const result = await authController.verifyMfa(
        { mfaToken: 'challenge-token', code: '123456' },
        signInRequest,
        response,
      )

      expect(mockAuthService.completeSecondFactorLogin).toHaveBeenCalledWith(
        'challenge-token',
        { code: '123456', recoveryCode: undefined },
        SIGN_IN_CLIENT_INFO,
      )
      expect(result).toEqual({ accessToken: mockTokens.accessToken })
      expect(response.cookie).toHaveBeenCalledWith(
        'refreshToken',
        mockTokens.refreshToken,
        expect.objectContaining({ httpOnly: true }),
      )
    })

    it('confirmMfaEnrollment returns the recovery codes once with the access token', async () => {
      mockAuthService.confirmMfaEnrollment.mockResolvedValueOnce({
        tokens: mockTokens,
        recoveryCodes: ['AAAAA-BBBBB'],
      })
      const response = buildMockResponse()

      const result = await authController.confirmMfaEnrollment(
        { mfaToken: 'challenge-token', code: '123456' },
        signInRequest,
        response,
      )

      expect(result).toEqual({
        accessToken: mockTokens.accessToken,
        recoveryCodes: ['AAAAA-BBBBB'],
      })
      expect(response.cookie).toHaveBeenCalled()
    })

    it('MFA endpoints are throttled like login', () => {
      for (const handler of [
        AuthController.prototype.verifyMfa,
        AuthController.prototype.startMfaEnrollment,
        AuthController.prototype.confirmMfaEnrollment,
      ]) {
        expect(
          Reflect.getMetadataKeys(handler).some((key) => String(key).includes('THROTTLER')),
        ).toBe(true)
      }
    })
  })

  describe('refresh', () => {
    it('calls authService.refreshTokens and re-sets refresh cookie (rotation)', async () => {
      mockAuthService.refreshTokens.mockResolvedValueOnce(mockTokens)
      const response = buildMockResponse()

      const refreshPayload = {
        sub: mockUser.id,
        email: mockUser.email,
        role: Role.USER,
        tokenId: 'mock-token-id',
        refreshToken: 'old_raw_refresh_token',
      }
      const result = await authController.refresh(refreshPayload, signInRequest, response)

      expect(mockAuthService.refreshTokens).toHaveBeenCalledWith(
        mockUser.id,
        'mock-token-id',
        'old_raw_refresh_token',
        SIGN_IN_CLIENT_INFO,
      )
      // #702: the refresh token lives only in the HttpOnly cookie, never in the body
      expect(result).toEqual({ accessToken: mockTokens.accessToken })
      expect(result).not.toHaveProperty('refreshToken')
      expect(response.cookie).toHaveBeenCalledWith(
        'refreshToken',
        mockTokens.refreshToken,
        expect.objectContaining({ httpOnly: true }),
      )
    })
  })

  describe('logout', () => {
    function buildRequestWithCookies(cookies: Record<string, string>) {
      return { cookies } as unknown as Parameters<typeof authController.logout>[0]
    }

    it('passes the refresh cookie to authService.logout and clears the cookie', async () => {
      mockAuthService.logout.mockResolvedValueOnce(undefined)
      const response = buildMockResponse()

      await authController.logout(
        buildRequestWithCookies({ refreshToken: 'raw.refresh' }),
        response,
      )

      expect(mockAuthService.logout).toHaveBeenCalledWith('raw.refresh')
      // Same attributes as when it was set, otherwise the browser keeps the cookie.
      expect(response.clearCookie).toHaveBeenCalledWith(
        'refreshToken',
        expect.objectContaining({ httpOnly: true, path: '/' }),
      )
    })

    it('clears the cookie even when revoking the session fails', async () => {
      mockAuthService.logout.mockRejectedValueOnce(new Error('database unavailable'))
      const response = buildMockResponse()

      await expect(
        authController.logout(buildRequestWithCookies({ refreshToken: 'raw.refresh' }), response),
      ).rejects.toThrow('database unavailable')

      expect(response.clearCookie).toHaveBeenCalledWith('refreshToken', expect.anything())
    })

    it('is not behind JwtAuthGuard, so an expired access token cannot block logout', () => {
      const logoutGuards = Reflect.getMetadata('__guards__', AuthController.prototype.logout)

      expect(logoutGuards).toEqual([TrustedOriginGuard])
    })
  })

  describe('changePassword', () => {
    it('passes the current session id so the service can keep this session signed in', async () => {
      mockAuthService.changePassword.mockResolvedValueOnce(undefined)

      await authController.changePassword(
        { ...mockUser, tokenId: 'current-session-id' },
        { currentPassword: 'OldPassw0rd', newPassword: 'NewPassw0rd' },
      )

      expect(mockAuthService.changePassword).toHaveBeenCalledWith(
        mockUser.id,
        'current-session-id',
        'OldPassw0rd',
        'NewPassw0rd',
      )
    })
  })

  describe('me', () => {
    it('returns the authenticated user without the password field', () => {
      const result = authController.me(mockUser)

      expect(result).not.toHaveProperty('password')
      expect(result).toMatchObject({ id: mockUser.id, email: mockUser.email, role: mockUser.role })
    })

    it('does not mutate the original user object', () => {
      authController.me(mockUser)

      expect(mockUser.password).toBe('hashed_password')
    })

    it('strips passwordResetToken and passwordResetTokenAt even when populated', () => {
      const userWithReset = {
        ...mockUser,
        passwordResetToken: '$2b$10$hashed_reset_token',
        passwordResetTokenAt: new Date('2026-01-01T00:00:00Z'),
      }

      const result = authController.me(userWithReset)

      expect(result).not.toHaveProperty('passwordResetToken')
      expect(result).not.toHaveProperty('passwordResetTokenAt')
      expect(result).not.toHaveProperty('password')
    })

    it('returns only allow-listed fields, so token digests and lockout state never leak', () => {
      const result = authController.me({
        ...mockUser,
        emailVerificationTokenLookup: 'sha256-digest',
        failedLoginCount: 7,
        loginLockedUntil: new Date(),
      })

      expect(Object.keys(result).sort()).toEqual(
        [
          'createdAt',
          'email',
          'emailVerifiedAt',
          'id',
          'loyaltyBalance',
          'name',
          'phone',
          'role',
        ].sort(),
      )
    })
  })

  describe('sessions (#710)', () => {
    const signedInUser = { ...mockUser, tokenId: 'current-token-id' }

    it('lists the sessions of the signed-in user, marking the current one', async () => {
      const activeSessions = [{ id: 'family-1', isCurrent: true }]
      mockSessionsService.listActiveSessions.mockResolvedValueOnce(activeSessions)

      await expect(authController.listSessions(signedInUser)).resolves.toBe(activeSessions)
      expect(mockSessionsService.listActiveSessions).toHaveBeenCalledWith(
        mockUser.id,
        'current-token-id',
      )
    })

    it('revokes one session of the signed-in user only', async () => {
      await authController.revokeSession(signedInUser, 'family-2')

      expect(mockSessionsService.revokeSession).toHaveBeenCalledWith(mockUser.id, 'family-2')
    })

    it('revokes every other session and keeps the current one', async () => {
      await authController.revokeOtherSessions(signedInUser)

      expect(mockSessionsService.revokeOtherSessions).toHaveBeenCalledWith(
        mockUser.id,
        'current-token-id',
      )
    })

    it.each(['listSessions', 'revokeSession', 'revokeOtherSessions'] as const)(
      'requires an access token on %s',
      (routeName) => {
        const routeGuards = Reflect.getMetadata(
          GUARDS_METADATA,
          AuthController.prototype[routeName],
        ) as unknown[]
        expect(routeGuards).toEqual([JwtAuthGuard])
      },
    )
  })
})

describe('AuthController — origin check on cookie routes (#711)', () => {
  const cookieRouteNames = [
    'login',
    'verifyMfa',
    'confirmMfaEnrollment',
    'refresh',
    'logout',
  ] as const

  it.each(cookieRouteNames)('runs TrustedOriginGuard first on %s', (routeName) => {
    const routeGuards = Reflect.getMetadata(
      GUARDS_METADATA,
      AuthController.prototype[routeName],
    ) as unknown[]
    expect(routeGuards[0]).toBe(TrustedOriginGuard)
  })
})
