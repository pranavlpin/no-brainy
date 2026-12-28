import { NextResponse } from 'next/server'
import { withAuth } from '@/lib/auth/middleware'
import { isAdmin } from '@/lib/diagnostics/admin'
import { countOpenCrashGroups } from '@/lib/diagnostics/queries'
import { internalError } from '@/lib/diagnostics/respond'
import type { ApiResponse } from '@/lib/types/api'
import type { DiagnosticsAccess } from '@/lib/types/diagnostics'

export const dynamic = 'force-dynamic'

/**
 * Whether the signed-in account may open site diagnostics, and for the
 * administrator how many crash groups are open. Answers `200` either way, so
 * Settings can decide whether to show the link without provoking a `403`.
 */
export const GET = withAuth(async (_req, user) => {
  try {
    const admin = await isAdmin(user)
    const data: DiagnosticsAccess = admin
      ? { admin: true, openCrashGroups: await countOpenCrashGroups() }
      : { admin: false }
    const response: ApiResponse<DiagnosticsAccess> = { success: true, data }
    return NextResponse.json(response)
  } catch (error) {
    return internalError('[diagnostics/access GET]', error)
  }
})
