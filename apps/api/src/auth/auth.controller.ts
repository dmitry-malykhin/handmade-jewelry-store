import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import type { User } from '@prisma/client'
import type { Request, Response } from 'express'
import { CurrentUser } from '../common/decorators/current-user.decorator'
import { AuthService } from './auth.service'
import type { MfaEnrollmentStart } from './mfa/mfa.service'
import { ChangePasswordDto } from './dto/change-password.dto'
import { ForgotPasswordDto } from './dto/forgot-password.dto'
import { LoginDto } from './dto/login.dto'
import { ConfirmMfaEnrollmentDto, MfaChallengeDto, VerifyMfaDto } from './dto/mfa.dto'
import { RegisterDto } from './dto/register.dto'
import { ResendVerificationDto } from './dto/resend-verification.dto'
import { ResetPasswordDto } from './dto/reset-password.dto'
import { VerifyEmailDto } from './dto/verify-email.dto'
import { JwtAuthGuard } from './guards/jwt-auth.guard'
import { JwtRefreshGuard } from './guards/jwt-refresh.guard'
import { LocalAuthGuard } from './guards/local-auth.guard'
import { TrustedOriginGuard } from './guards/trusted-origin.guard'
import {
  getRefreshCookieName,
  getRefreshCookieOptions,
  REFRESH_COOKIE_MAX_AGE_MS,
} from './refresh-cookie'
import { readSessionClientInfo } from './sessions/session-client-info'
import { type ActiveSession, SessionsService } from './sessions/sessions.service'
import type { JwtRefreshPayload } from './strategies/jwt-refresh.strategy'

// The refresh token travels only in the HttpOnly cookie (#702): echoing it in
// the JSON body would hand it to any XSS payload that reads the response.
interface AccessTokenResponse {
  accessToken: string
}

interface MfaChallengeResponse {
  mfaRequired: true
  mfaEnrollmentRequired: boolean
  mfaToken: string
}

function setRefreshCookie(response: Response, refreshToken: string): void {
  response.cookie(getRefreshCookieName(), refreshToken, {
    ...getRefreshCookieOptions(),
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
  })
}

function clearRefreshCookie(response: Response): void {
  response.clearCookie(getRefreshCookieName(), getRefreshCookieOptions())
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly sessionsService: SessionsService,
  ) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async register(@Body() registerDto: RegisterDto): Promise<{ email: string }> {
    return this.authService.register(registerDto.email, registerDto.password)
  }

  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async verifyEmail(@Body() verifyEmailDto: VerifyEmailDto): Promise<{ verified: true }> {
    await this.authService.verifyEmail(verifyEmailDto.token)
    return { verified: true }
  }

  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async resendVerification(
    @Body() resendVerificationDto: ResendVerificationDto,
  ): Promise<{ status: 'ok' }> {
    await this.authService.resendVerificationEmail(resendVerificationDto.email)
    return { status: 'ok' }
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  // TrustedOriginGuard on every route that sets or reads the refresh cookie (#711);
  // listed first so a foreign-origin request is rejected before credentials are checked.
  @UseGuards(TrustedOriginGuard, LocalAuthGuard)
  async login(
    @CurrentUser() user: User,
    // LoginDto is declared here for Swagger documentation — actual validation is done by LocalAuthGuard
    @Body() _loginDto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenResponse | MfaChallengeResponse> {
    const loginOutcome = await this.authService.login(user, readSessionClientInfo(request))
    if (loginOutcome.kind === 'mfa') {
      // #709: no cookie and no access token until the second factor is passed
      return {
        mfaRequired: true,
        mfaEnrollmentRequired: loginOutcome.isEnrollmentRequired,
        mfaToken: loginOutcome.mfaToken,
      }
    }
    setRefreshCookie(response, loginOutcome.tokens.refreshToken)
    return { accessToken: loginOutcome.tokens.accessToken }
  }

  @Post('mfa/verify')
  @HttpCode(HttpStatus.OK)
  @UseGuards(TrustedOriginGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async verifyMfa(
    @Body() verifyMfaDto: VerifyMfaDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenResponse> {
    const tokens = await this.authService.completeSecondFactorLogin(
      verifyMfaDto.mfaToken,
      { code: verifyMfaDto.code, recoveryCode: verifyMfaDto.recoveryCode },
      readSessionClientInfo(request),
    )
    setRefreshCookie(response, tokens.refreshToken)
    return { accessToken: tokens.accessToken }
  }

  @Post('mfa/enroll/start')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  startMfaEnrollment(@Body() mfaChallengeDto: MfaChallengeDto): Promise<MfaEnrollmentStart> {
    return this.authService.startMfaEnrollment(mfaChallengeDto.mfaToken)
  }

  @Post('mfa/enroll/confirm')
  @HttpCode(HttpStatus.OK)
  @UseGuards(TrustedOriginGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async confirmMfaEnrollment(
    @Body() confirmMfaEnrollmentDto: ConfirmMfaEnrollmentDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenResponse & { recoveryCodes: string[] }> {
    const { tokens, recoveryCodes } = await this.authService.confirmMfaEnrollment(
      confirmMfaEnrollmentDto.mfaToken,
      confirmMfaEnrollmentDto.code,
      readSessionClientInfo(request),
    )
    setRefreshCookie(response, tokens.refreshToken)
    return { accessToken: tokens.accessToken, recoveryCodes }
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @UseGuards(TrustedOriginGuard, JwtRefreshGuard)
  async refresh(
    @CurrentUser() payload: JwtRefreshPayload,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenResponse> {
    const tokens = await this.authService.refreshTokens(
      payload.sub,
      payload.tokenId,
      payload.refreshToken,
      readSessionClientInfo(request),
    )
    setRefreshCookie(response, tokens.refreshToken)
    return { accessToken: tokens.accessToken }
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(TrustedOriginGuard)
  // No JwtAuthGuard (#704): the access token may already be expired, and the refresh
  // cookie identifies the session on its own.
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const cookies = request.cookies as Record<string, string> | undefined
    try {
      await this.authService.logout(cookies?.[getRefreshCookieName()])
    } finally {
      clearRefreshCookie(response)
    }
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  forgotPassword(@Body() forgotPasswordDto: ForgotPasswordDto) {
    return this.authService.forgotPassword(forgotPasswordDto.email)
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  resetPassword(@Body() resetPasswordDto: ResetPasswordDto) {
    return this.authService.resetPassword(resetPasswordDto.token, resetPasswordDto.newPassword)
  }

  @Patch('change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  changePassword(
    @CurrentUser() user: User & { tokenId: string },
    @Body() changePasswordDto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(
      user.id,
      user.tokenId,
      changePasswordDto.currentPassword,
      changePasswordDto.newPassword,
    )
  }

  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  listSessions(@CurrentUser() user: User & { tokenId: string }): Promise<ActiveSession[]> {
    return this.sessionsService.listActiveSessions(user.id, user.tokenId)
  }

  // Declared before 'sessions/:sessionId' only for readability: DELETE /auth/sessions
  // has no path parameter, so the two routes never collide.
  @Delete('sessions')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  revokeOtherSessions(@CurrentUser() user: User & { tokenId: string }): Promise<void> {
    return this.sessionsService.revokeOtherSessions(user.id, user.tokenId)
  }

  @Delete('sessions/:sessionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  revokeSession(
    @CurrentUser() user: User & { tokenId: string },
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
  ): Promise<void> {
    return this.sessionsService.revokeSession(user.id, sessionId)
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  // Allow-list, not a deny-list: every new User column (token hashes, lookup digests,
  // lockout state from #708) would otherwise reach the browser by default.
  me(@CurrentUser() user: User) {
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      phone: user.phone,
      emailVerifiedAt: user.emailVerifiedAt,
      loyaltyBalance: user.loyaltyBalance,
      createdAt: user.createdAt,
    }
  }
}
