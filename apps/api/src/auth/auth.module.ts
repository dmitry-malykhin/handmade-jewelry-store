import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtModule, JwtSecretRequestType } from '@nestjs/jwt'
import { PassportModule } from '@nestjs/passport'
import { EmailModule } from '../email/email.module'
import { PrismaModule } from '../prisma/prisma.module'
import { UsersModule } from '../users/users.module'
import { AuthController } from './auth.controller'
import { AuthService } from './auth.service'
import { buildJwtKeyRing } from './jwt-key-ring'
import { MfaService } from './mfa/mfa.service'
import { SessionsService } from './sessions/sessions.service'
import { JwtAuthGuard } from './guards/jwt-auth.guard'
import { JwtRefreshGuard } from './guards/jwt-refresh.guard'
import { OptionalJwtAuthGuard } from './guards/optional-jwt-auth.guard'
import { RolesGuard } from './guards/roles.guard'
import { JwtRefreshStrategy } from './strategies/jwt-refresh.strategy'
import { JwtStrategy } from './strategies/jwt.strategy'
import { LocalStrategy } from './strategies/local.strategy'
import { PwnedPasswordsChecker } from '../common/security/pwned-passwords/pwned-passwords-checker'

@Module({
  imports: [
    UsersModule,
    EmailModule,
    PrismaModule,
    PassportModule,
    // Access token module — used by JwtStrategy (short-lived, 15m by default)
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const accessKeyRing = buildJwtKeyRing(configService, 'access')
        return {
          // #712: in @nestjs/jwt the provider wins over a per-call `secret`, so an
          // explicit one (refresh token, MFA challenge) is passed through untouched.
          secretOrKeyProvider: (
            requestType: JwtSecretRequestType,
            tokenOrPayload: string | object | Buffer,
            // Typed as jsonwebtoken options, but @nestjs/jwt hands over its own, `secret` included.
            options?: object,
          ) => {
            const explicitSecret = (options as { secret?: string | Buffer } | undefined)?.secret
            if (explicitSecret) return explicitSecret
            if (requestType === JwtSecretRequestType.SIGN) return accessKeyRing.signingKey.secret
            // An unknown kid yields no secret, which jsonwebtoken rejects as an invalid token.
            return accessKeyRing.resolveVerificationSecret(String(tokenOrPayload)) ?? ''
          },
          signOptions: {
            // Pin HS256 — must match strategies' `algorithms` allowlist below.
            algorithm: 'HS256',
            keyid: accessKeyRing.signingKey.keyId,
            expiresIn: configService.get(
              'JWT_EXPIRES_IN',
              '15m',
            ) as `${number}${'s' | 'm' | 'h' | 'd' | 'w'}`,
          },
        }
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    MfaService,
    PwnedPasswordsChecker,
    SessionsService,
    LocalStrategy,
    JwtStrategy,
    JwtAuthGuard,
    OptionalJwtAuthGuard,
    JwtRefreshStrategy,
    JwtRefreshGuard,
    RolesGuard,
  ],
  exports: [JwtAuthGuard, OptionalJwtAuthGuard, RolesGuard, AuthService, JwtModule],
})
export class AuthModule {}
