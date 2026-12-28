import { NextRequest, NextResponse } from 'next/server'
import { withAdmin } from '@/lib/diagnostics/admin'
import { fail, internalError } from '@/lib/diagnostics/respond'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

/** One crash report with every stored field. Administrator only. */
export const GET = withAdmin(async (req: NextRequest) => {
  try {
    const id = req.nextUrl.pathname.split('/').pop() ?? ''
    const report = await prisma.crashReport.findUnique({ where: { id } })
    if (!report) return fail(404, 'NOT_FOUND', 'Crash report not found')
    return NextResponse.json({ success: true, data: report })
  } catch (error) {
    return internalError('[diagnostics/crashes/[id] GET]', error)
  }
})
