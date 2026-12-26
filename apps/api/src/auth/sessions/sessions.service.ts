import { Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../../prisma/prisma.service'
import { SESSION_ABSOLUTE_LIFETIME_MS } from '../auth.service'

export interface ActiveSession {
  // The token family id: stable across rotations, unlike the per-token id.
  id: string
  userAgent: string | null
  ipPrefix: string | null
  signedInAt: Date
  lastActiveAt: Date
  isCurrent: boolean
}

@Injectable()
export class SessionsService {
  constructor(private readonly prismaService: PrismaService) {}

  async listActiveSessions(userId: string, currentTokenId: string): Promise<ActiveSession[]> {
    const now = new Date()
    // The newest unused row of each family is the session's live refresh token; its
    // createdAt is the last time the session was refreshed.
    const liveTokenRows = await this.prismaService.refreshToken.findMany({
      where: {
        userId,
        usedAt: null,
        expiresAt: { gt: now },
        sessionStartedAt: { gt: new Date(now.getTime() - SESSION_ABSOLUTE_LIFETIME_MS) },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        familyId: true,
        createdAt: true,
        sessionStartedAt: true,
        userAgent: true,
        ipPrefix: true,
      },
    })
    const currentFamilyId = await this.findOwnFamilyId(userId, currentTokenId)

    const sessionsByFamilyId = new Map<string, ActiveSession>()
    for (const tokenRow of liveTokenRows) {
      if (sessionsByFamilyId.has(tokenRow.familyId)) continue
      sessionsByFamilyId.set(tokenRow.familyId, {
        id: tokenRow.familyId,
        userAgent: tokenRow.userAgent,
        ipPrefix: tokenRow.ipPrefix,
        signedInAt: tokenRow.sessionStartedAt,
        lastActiveAt: tokenRow.createdAt,
        isCurrent: tokenRow.familyId === currentFamilyId,
      })
    }

    return [...sessionsByFamilyId.values()].sort(
      (first, second) => Number(second.isCurrent) - Number(first.isCurrent),
    )
  }

  // Deleting the rows is enough: since #705 the access tokens of that session are
  // rejected at once, not when they expire.
  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const { count: revokedTokenCount } = await this.prismaService.refreshToken.deleteMany({
      where: { userId, familyId: sessionId },
    })
    if (revokedTokenCount === 0) throw new NotFoundException('Session not found')
  }

  async revokeOtherSessions(userId: string, currentTokenId: string): Promise<void> {
    const currentFamilyId = await this.findOwnFamilyId(userId, currentTokenId)
    await this.prismaService.refreshToken.deleteMany({
      where: currentFamilyId ? { userId, NOT: { familyId: currentFamilyId } } : { userId },
    })
  }

  private async findOwnFamilyId(userId: string, tokenId: string): Promise<string | undefined> {
    const currentToken = await this.prismaService.refreshToken.findUnique({
      where: { id: tokenId },
      select: { userId: true, familyId: true },
    })
    return currentToken?.userId === userId ? currentToken.familyId : undefined
  }
}
