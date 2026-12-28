import { NextRequest, NextResponse } from 'next/server'
import { withAuth } from '@/lib/auth/middleware'
import { connectionStatus } from '@/lib/mcp/usage'
import { hasScope, SCOPE_WRITE } from '@/lib/oauth/scopes'
import { mcpResourceUrl } from '@/lib/oauth/urls'
import { prisma } from '@/lib/prisma'
import type { ApiResponse } from '@/lib/types/api'
import type { McpConnectionsData } from '@/lib/types/mcp'

const RECENT_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The connector address and the AI assistants connected to this account.
 * A connection is usable while it is not revoked and holds a token that has
 * not expired; those come first, newest first. Connections that stopped being
 * usable in the last 30 days follow, marked disconnected, most recent first.
 */
export const GET = withAuth(async (_req: NextRequest, user) => {
  try {
    const now = new Date()
    const since = new Date(now.getTime() - RECENT_DAYS * DAY_MS)
    const [usable, revoked, lapsed, callCounts] = await Promise.all([
      prisma.oAuthGrant.findMany({
        where: { userId: user.id, revokedAt: null, tokens: { some: { expiresAt: { gt: now } } } },
        include: { client: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.oAuthGrant.findMany({
        where: { userId: user.id, revokedAt: { gte: since } },
        include: { client: true },
      }),
      prisma.oAuthGrant.findMany({
        where: {
          userId: user.id,
          revokedAt: null,
          tokens: { none: { expiresAt: { gt: now } }, some: { expiresAt: { gte: since } } },
        },
        include: { client: true },
      }),
      prisma.mcpToolCall.groupBy({
        by: ['grantId'],
        where: { userId: user.id, createdAt: { gte: since } },
        _count: { _all: true },
      }),
    ])

    const lapsedAt = new Map<string, Date>()
    if (lapsed.length > 0) {
      const tokens = await prisma.oAuthToken.findMany({
        where: { grantId: { in: lapsed.map((grant) => grant.id) } },
      })
      for (const token of tokens) {
        const latest = lapsedAt.get(token.grantId)
        if (!latest || token.expiresAt > latest) lapsedAt.set(token.grantId, token.expiresAt)
      }
    }
    const calls = new Map(callCounts.map((row) => [row.grantId, row._count._all]))

    const disconnected = [...revoked, ...lapsed]
      .map((grant) => ({ grant, at: grant.revokedAt ?? lapsedAt.get(grant.id) ?? null }))
      .sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0))

    const response: ApiResponse<McpConnectionsData> = {
      success: true,
      data: {
        url: mcpResourceUrl(),
        connections: [
          ...usable.map((grant) => ({ grant, at: null as Date | null, usable: true })),
          ...disconnected.map((entry) => ({ ...entry, usable: false })),
        ].map(({ grant, at, usable: isUsable }) => ({
          id: grant.id,
          clientName: grant.client.name,
          canWrite: hasScope(grant.scope, SCOPE_WRITE),
          createdAt: grant.createdAt.toISOString(),
          lastUsedAt: grant.lastUsedAt?.toISOString() ?? null,
          status: connectionStatus(
            { revokedAt: grant.revokedAt, lastUsedAt: grant.lastUsedAt, usable: isUsable },
            now
          ),
          revokedAt: grant.revokedAt?.toISOString() ?? null,
          disconnectedAt: at?.toISOString() ?? null,
          calls30d: calls.get(grant.id) ?? 0,
        })),
      },
    }
    return NextResponse.json(response)
  } catch (error) {
    console.error('[settings/mcp-connections GET]', error)
    return NextResponse.json(
      {
        success: false,
        error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
      },
      { status: 500 }
    )
  }
})
