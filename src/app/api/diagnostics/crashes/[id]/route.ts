import { NextRequest, NextResponse } from 'next/server'
import { withAdmin } from '@/lib/diagnostics/admin'
import { fail, internalError } from '@/lib/diagnostics/respond'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ id: string }> }

/** One crash report with every stored field. Administrator only. */
export const GET = withAdmin<Context>(async (_req: NextRequest, _user, ctx) => {
  try {
    const { id } = await ctx!.params
    const report = await prisma.crashReport.findUnique({ where: { id } })
    if (!report) return fail(404, 'NOT_FOUND', 'Crash report not found')
    return NextResponse.json({ success: true, data: report })
  } catch (error) {
    return internalError('[diagnostics/crashes/[id] GET]', error)
  }
})
