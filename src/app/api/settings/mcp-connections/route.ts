import { NextRequest, NextResponse } from 'next/server'
import { withAuth } from '@/lib/auth/middleware'
import { hasScope, SCOPE_WRITE } from '@/lib/oauth/scopes'
import { mcpResourceUrl } from '@/lib/oauth/urls'
import { prisma } from '@/lib/prisma'
import type { ApiResponse } from '@/lib/types/api'
import type { McpConnectionsData } from '@/lib/types/mcp'

/**
 * The connector address and the AI assistants connected to this account.
 * A connection is listed while it can still be used: not revoked, and with a
 * token that has not expired.
 */
export const GET = withAuth(async (_req: NextRequest, user) => {
  try {
    const grants = await prisma.oAuthGrant.findMany({
      where: {
        userId: user.id,
        revokedAt: null,
        tokens: { some: { expiresAt: { gt: new Date() } } },
      },
      include: { client: true },
      orderBy: { createdAt: 'desc' },
    })
    const response: ApiResponse<McpConnectionsData> = {
      success: true,
      data: {
        url: mcpResourceUrl(),
        connections: grants.map((grant) => ({
          id: grant.id,
          clientName: grant.client.name,
          canWrite: hasScope(grant.scope, SCOPE_WRITE),
          createdAt: grant.createdAt.toISOString(),
          lastUsedAt: grant.lastUsedAt?.toISOString() ?? null,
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
