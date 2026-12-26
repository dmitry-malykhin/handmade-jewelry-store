import { Injectable, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PassportStrategy } from '@nestjs/passport'
import { Role } from '@prisma/client'
import { ExtractJwt, Strategy } from 'passport-jwt'
import { PrismaService } from '../../prisma/prisma.service'
import { UsersService } from '../../users/users.service'
import { buildJwtKeyRing, buildPassportSecretProvider } from '../jwt-key-ring'

export interface JwtPayload {
  sub: string
  email: string
  role: Role
  // Session identifier — matches RefreshToken.id in DB.
  // Embedded in both access and refresh JWTs so logout can target a specific session.
  tokenId: string
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
    private readonly prismaService: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKeyProvider: buildPassportSecretProvider(buildJwtKeyRing(configService, 'access')),
      // Pin HS256 — blocks alg=none + HS/RS confusion (CVE-2015-9235 class).
      algorithms: ['HS256'],
    })
  }

  async validate(payload: JwtPayload) {
    if (!payload.tokenId) {
      throw new UnauthorizedException('Session revoked')
    }

    const [user, session] = await Promise.all([
      this.usersService.findById(payload.sub),
      this.prismaService.refreshToken.findUnique({
        where: { id: payload.tokenId },
        select: { userId: true },
      }),
    ])
    if (!user) {
      throw new UnauthorizedException('User not found')
    }
    // #705: logout, password change/reset and refresh-token reuse delete the session rows,
    // so a still-unexpired access token of that session stops working at once. The role
    // comes from the DB user above, not the token, so a demotion also applies immediately.
    if (!session || session.userId !== user.id) {
      throw new UnauthorizedException('Session revoked')
    }
    // Attach tokenId so JwtAuthGuard-protected endpoints can perform session-scoped operations
    // (e.g. logout targets the specific RefreshToken row, not all sessions).
    return { ...user, tokenId: payload.tokenId }
  }
}
