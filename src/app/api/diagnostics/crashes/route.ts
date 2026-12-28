import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { userTimezone } from '@/lib/dates'
import { withAdmin } from '@/lib/diagnostics/admin'
import { loadCrashGroups, parseRange } from '@/lib/diagnostics/queries'
import { fail, internalError } from '@/lib/diagnostics/respond'
import { prisma } from '@/lib/prisma'
import type { ApiResponse } from '@/lib/types/api'
import type { CrashesData } from '@/lib/types/diagnostics'

export const dynamic = 'force-dynamic'

const SOURCES = ['client', 'server'] as const
const STATES = ['open', 'resolved'] as const

const resolveSchema = z.object({
  fingerprint: z.string().min(1).max(64),
  resolved: z.boolean(),
})

/**
 * Crash groups with a report in the last 24 hours, 7 days (the default), or
 * 30 days, most recent first. `source` keeps browser (`client`) or server
 * crashes; `state` keeps `open` or `resolved` groups. The open and resolved
 * counts are for the whole period, whatever the filters. Administrator only.
 */
export const GET = withAdmin(async (req: NextRequest, user) => {
  const params = req.nextUrl.searchParams
  const range = parseRange(params.get('range'))
  if (!range) return fail(400, 'VALIDATION_ERROR', 'range must be 24h, 7d, or 30d')
  const source = params.get('source')
  if (source !== null && !SOURCES.includes(source as (typeof SOURCES)[number])) {
    return fail(400, 'VALIDATION_ERROR', 'source must be client or server')
  }
  const state = params.get('state')
  if (state !== null && !STATES.includes(state as (typeof STATES)[number])) {
    return fail(400, 'VALIDATION_ERROR', 'state must be open or resolved')
  }
  try {
    const all = await loadCrashGroups(range, userTimezone(user))
    const response: ApiResponse<CrashesData> = {
      success: true,
      data: {
        range,
        open: all.filter((group) => !group.resolved).length,
        resolved: all.filter((group) => group.resolved).length,
        groups: all.filter(
          (group) =>
            (source === null || group.source === source) &&
            (state === null || group.resolved === (state === 'resolved'))
        ),
      },
    }
    return NextResponse.json(response)
  } catch (error) {
    return internalError('[diagnostics/crashes GET]', error)
  }
})

/**
 * Mark every report in a group resolved, or reopen the group. A resolved
 * group reopens by itself when the same crash is reported on another release.
 */
export const PATCH = withAdmin(async (req: NextRequest) => {
  const body = resolveSchema.safeParse(await req.json().catch(() => null))
  if (!body.success) {
    return fail(400, 'VALIDATION_ERROR', 'Send a fingerprint and whether it is resolved')
  }
  try {
    const { fingerprint, resolved } = body.data
    const { count } = await prisma.crashReport.updateMany({
      where: { fingerprint },
      data: { resolvedAt: resolved ? new Date() : null },
    })
    if (count === 0) return fail(404, 'NOT_FOUND', 'No crash reports with that fingerprint')
    return NextResponse.json({ success: true, data: { fingerprint, resolved } })
  } catch (error) {
    return internalError('[diagnostics/crashes PATCH]', error)
  }
})

/** Delete every crash report. */
export const DELETE = withAdmin(async () => {
  try {
    const { count } = await prisma.crashReport.deleteMany({})
    return NextResponse.json({ success: true, data: { deleted: count } })
  } catch (error) {
    return internalError('[diagnostics/crashes DELETE]', error)
  }
})
