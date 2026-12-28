import { NextRequest, NextResponse } from 'next/server'
import { userTimezone } from '@/lib/dates'
import { withAdmin } from '@/lib/diagnostics/admin'
import { loadPerformance, parseRange } from '@/lib/diagnostics/queries'
import { fail, internalError } from '@/lib/diagnostics/respond'
import { isVital } from '@/lib/diagnostics/thresholds'
import type { ApiResponse } from '@/lib/types/api'
import type { PerformanceData } from '@/lib/types/diagnostics'

export const dynamic = 'force-dynamic'

/**
 * Site-wide performance for the last 24 hours, 7 days (the default), or 30
 * days: Core Web Vitals against the previous period, pages, API routes, and
 * the trend of one metric (`metric`, LCP by default). Administrator only.
 */
export const GET = withAdmin(async (req: NextRequest, user) => {
  const range = parseRange(req.nextUrl.searchParams.get('range'))
  if (!range) return fail(400, 'VALIDATION_ERROR', 'range must be 24h, 7d, or 30d')
  const metric = req.nextUrl.searchParams.get('metric') ?? 'LCP'
  if (!isVital(metric)) {
    return fail(400, 'VALIDATION_ERROR', 'metric must be LCP, INP, CLS, FCP, or TTFB')
  }
  try {
    const data = await loadPerformance(range, metric, userTimezone(user))
    const response: ApiResponse<PerformanceData> = { success: true, data }
    return NextResponse.json(response)
  } catch (error) {
    return internalError('[diagnostics/performance GET]', error)
  }
})
