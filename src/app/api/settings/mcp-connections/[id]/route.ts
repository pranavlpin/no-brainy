import { NextRequest, NextResponse } from 'next/server'
import { withAuth } from '@/lib/auth/middleware'
import { revokeGrant } from '@/lib/oauth/tokens'
import { prisma } from '@/lib/prisma'

/** Disconnect an AI assistant: its tokens stop working on the next request. */
export const DELETE = withAuth(async (req: NextRequest, user) => {
  try {
    const id = req.nextUrl.pathname.split('/').pop() ?? ''
    const grant = await prisma.oAuthGrant.findFirst({
      where: { id, userId: user.id, revokedAt: null },
    })
    if (!grant) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Connection not found' } },
        { status: 404 }
      )
    }
    await revokeGrant(grant.id)
    return NextResponse.json({ success: true, data: { id: grant.id } })
  } catch (error) {
    console.error('[settings/mcp-connections DELETE]', error)
    return NextResponse.json(
      {
        success: false,
        error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
      },
      { status: 500 }
    )
  }
})
