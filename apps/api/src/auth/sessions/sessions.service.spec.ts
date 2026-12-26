import { NotFoundException } from '@nestjs/common'
import type { PrismaService } from '../../prisma/prisma.service'
import { SessionsService } from './sessions.service'

const USER_ID = 'user-1'
const CURRENT_TOKEN_ID = 'current-token-id'
const CURRENT_FAMILY_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_FAMILY_ID = '22222222-2222-4222-8222-222222222222'

const mockPrismaService = {
  refreshToken: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    deleteMany: jest.fn(),
  },
}

function buildTokenRow(familyId: string, createdAt: string, userAgent = 'Firefox') {
  return {
    familyId,
    createdAt: new Date(createdAt),
    sessionStartedAt: new Date('2026-12-20T10:00:00Z'),
    userAgent,
    ipPrefix: '203.0.113.x',
  }
}

describe('SessionsService (#710)', () => {
  const sessionsService = new SessionsService(mockPrismaService as unknown as PrismaService)

  beforeEach(() => {
    jest.clearAllMocks()
    mockPrismaService.refreshToken.findUnique.mockResolvedValue({
      userId: USER_ID,
      familyId: CURRENT_FAMILY_ID,
    })
  })

  describe('listActiveSessions', () => {
    it('returns one entry per family, using its newest live token, with the current session first', async () => {
      mockPrismaService.refreshToken.findMany.mockResolvedValueOnce([
        buildTokenRow(OTHER_FAMILY_ID, '2026-12-26T12:00:00Z', 'Chrome'),
        buildTokenRow(CURRENT_FAMILY_ID, '2026-12-26T11:00:00Z'),
        // Grace-window sibling of the other family (concurrent tabs): older, so ignored.
        buildTokenRow(OTHER_FAMILY_ID, '2026-12-26T09:00:00Z', 'Chrome'),
      ])

      const activeSessions = await sessionsService.listActiveSessions(USER_ID, CURRENT_TOKEN_ID)

      expect(activeSessions).toEqual([
        {
          id: CURRENT_FAMILY_ID,
          userAgent: 'Firefox',
          ipPrefix: '203.0.113.x',
          signedInAt: new Date('2026-12-20T10:00:00Z'),
          lastActiveAt: new Date('2026-12-26T11:00:00Z'),
          isCurrent: true,
        },
        {
          id: OTHER_FAMILY_ID,
          userAgent: 'Chrome',
          ipPrefix: '203.0.113.x',
          signedInAt: new Date('2026-12-20T10:00:00Z'),
          lastActiveAt: new Date('2026-12-26T12:00:00Z'),
          isCurrent: false,
        },
      ])
    })

    it('only reads live, unexpired tokens of this user within the absolute session lifetime', async () => {
      mockPrismaService.refreshToken.findMany.mockResolvedValueOnce([])

      await sessionsService.listActiveSessions(USER_ID, CURRENT_TOKEN_ID)

      expect(mockPrismaService.refreshToken.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId: USER_ID,
            usedAt: null,
            expiresAt: { gt: expect.any(Date) },
            sessionStartedAt: { gt: expect.any(Date) },
          },
        }),
      )
    })

    it('marks no session as current when the token belongs to another user', async () => {
      mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce({
        userId: 'someone-else',
        familyId: CURRENT_FAMILY_ID,
      })
      mockPrismaService.refreshToken.findMany.mockResolvedValueOnce([
        buildTokenRow(CURRENT_FAMILY_ID, '2026-12-26T11:00:00Z'),
      ])

      const activeSessions = await sessionsService.listActiveSessions(USER_ID, CURRENT_TOKEN_ID)

      expect(activeSessions[0]?.isCurrent).toBe(false)
    })
  })

  describe('revokeSession', () => {
    it('deletes every token of that family, scoped to the user', async () => {
      mockPrismaService.refreshToken.deleteMany.mockResolvedValueOnce({ count: 3 })

      await sessionsService.revokeSession(USER_ID, OTHER_FAMILY_ID)

      expect(mockPrismaService.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, familyId: OTHER_FAMILY_ID },
      })
    })

    it("answers 404 for a session that does not exist or is someone else's", async () => {
      mockPrismaService.refreshToken.deleteMany.mockResolvedValueOnce({ count: 0 })

      await expect(sessionsService.revokeSession(USER_ID, OTHER_FAMILY_ID)).rejects.toThrow(
        NotFoundException,
      )
    })
  })

  describe('revokeOtherSessions', () => {
    it('deletes every family except the current one', async () => {
      await sessionsService.revokeOtherSessions(USER_ID, CURRENT_TOKEN_ID)

      expect(mockPrismaService.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, NOT: { familyId: CURRENT_FAMILY_ID } },
      })
    })

    it('deletes every session when the current one cannot be identified', async () => {
      mockPrismaService.refreshToken.findUnique.mockResolvedValueOnce(null)

      await sessionsService.revokeOtherSessions(USER_ID, CURRENT_TOKEN_ID)

      expect(mockPrismaService.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: USER_ID },
      })
    })
  })
})
