import { NextRequest, NextResponse } from 'next/server'
import { todayKey, userTimezone } from '@/lib/dates'
import { withAdmin } from '@/lib/diagnostics/admin'
import { diagnosticsPeriod, parseRange } from '@/lib/diagnostics/queries'
import { fail, internalError } from '@/lib/diagnostics/respond'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

const EXPORT_LIMIT = 5000

/**
 * Download crash reports as one JSON file, newest first, with every stored
 * field. Without `fingerprint` it is every report in the period (`range`, 7
 * days by default); with it, every stored report of that one group. Capped at
 * 5,000 reports; `truncated` says when the cap was hit. Administrator only.
 */
export const GET = withAdmin(async (req: NextRequest, user) => {
  const params = req.nextUrl.searchParams
  const range = parseRange(params.get('range'))
  if (!range) return fail(400, 'VALIDATION_ERROR', 'range must be 24h, 7d, or 30d')
  const fingerprint = params.get('fingerprint')
  if (fingerprint !== null && !/^[0-9a-f]{1,64}$/.test(fingerprint)) {
    return fail(400, 'VALIDATION_ERROR', 'fingerprint is not valid')
  }
  try {
    const tz = userTimezone(user)
    const now = new Date()
    const found = await prisma.crashReport.findMany({
      where: fingerprint
        ? { fingerprint }
        : { createdAt: { gte: diagnosticsPeriod(range, tz, now).start } },
      orderBy: { createdAt: 'desc' },
      take: EXPORT_LIMIT + 1,
    })
    const reports = found.slice(0, EXPORT_LIMIT)
    const body = {
      exportedAt: now.toISOString(),
      ...(fingerprint ? { fingerprint } : { range }),
      count: reports.length,
      truncated: found.length > EXPORT_LIMIT,
      reports,
    }
    const name = fingerprint
      ? `nobrainy-crash-${fingerprint}-${todayKey(tz, now)}.json`
      : `nobrainy-crash-reports-${todayKey(tz, now)}.json`
    return new NextResponse(JSON.stringify(body, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${name}"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    return internalError('[diagnostics/crashes/export GET]', error)
  }
})
