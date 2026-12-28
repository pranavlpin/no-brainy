import { NextRequest, NextResponse } from 'next/server'
import { withAuth } from '@/lib/auth/middleware'
import { userTimezone } from '@/lib/dates'
import { compareTotals, fillDays, toTotals, usagePeriod, USAGE_RANGES } from '@/lib/mcp/usage'
import { prisma } from '@/lib/prisma'
import type { ApiResponse } from '@/lib/types/api'
import type { McpToolErrorKind, McpUsageData } from '@/lib/types/mcp'

const RECENT_LIMIT = 50

interface TotalsRow {
  current: boolean
  calls: number
  failures: number
  medianMs: number | null
  p95Ms: number | null
}
interface DayRow {
  date: string
  calls: number
  failures: number
}
interface ToolRow {
  tool: string
  calls: number
  failures: number
  medianMs: number | null
}
interface ConnectionRow {
  grantId: string
  calls: number
  failures: number
  lastCallAt: Date | string | null
}

const byCallsThenName =
  <T extends { calls: number }>(name: (row: T) => string) =>
  (a: T, b: T) =>
    b.calls - a.calls || name(a).localeCompare(name(b))

/**
 * How the signed-in user's AI assistants have used NoBrainy over the last
 * 7, 30, or 90 days: totals with the previous period for comparison, calls
 * per day in the user's timezone, per tool, per connection, and the most
 * recent calls. Instants are passed as ISO text and converted in SQL, so the
 * comparison with the UTC `createdAt` column does not depend on the database
 * session's time zone.
 */
export const GET = withAuth(async (req: NextRequest, user) => {
  const requested = req.nextUrl.searchParams.get('days') ?? '30'
  const days = USAGE_RANGES.find((range) => String(range) === requested)
  if (!days) {
    return NextResponse.json(
      { success: false, error: { code: 'VALIDATION_ERROR', message: 'days must be 7, 30, or 90' } },
      { status: 400 }
    )
  }

  try {
    const tz = userTimezone(user)
    const period = usagePeriod(days, tz)
    const start = period.start.toISOString()
    const previousStart = period.previousStart.toISOString()
    const end = period.end.toISOString()

    const [totalRows, dayRows, toolRows, connectionRows, recent] = await Promise.all([
      prisma.$queryRaw<TotalsRow[]>`
        SELECT
          ("createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC')) AS "current",
          COUNT(*)::int AS "calls",
          (COUNT(*) FILTER (WHERE NOT "ok"))::int AS "failures",
          (PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY "durationMs"))::float AS "medianMs",
          (PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY "durationMs"))::float AS "p95Ms"
        FROM "mcp_tool_calls"
        WHERE "userId" = ${user.id}
          AND "createdAt" >= (${previousStart}::timestamptz AT TIME ZONE 'UTC')
          AND "createdAt" <= (${end}::timestamptz AT TIME ZONE 'UTC')
        GROUP BY 1
      `,
      prisma.$queryRaw<DayRow[]>`
        SELECT
          TO_CHAR(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS "date",
          COUNT(*)::int AS "calls",
          (COUNT(*) FILTER (WHERE NOT "ok"))::int AS "failures"
        FROM "mcp_tool_calls"
        WHERE "userId" = ${user.id}
          AND "createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC')
          AND "createdAt" <= (${end}::timestamptz AT TIME ZONE 'UTC')
        GROUP BY 1
      `,
      prisma.$queryRaw<ToolRow[]>`
        SELECT
          "tool",
          COUNT(*)::int AS "calls",
          (COUNT(*) FILTER (WHERE NOT "ok"))::int AS "failures",
          (PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY "durationMs"))::float AS "medianMs"
        FROM "mcp_tool_calls"
        WHERE "userId" = ${user.id}
          AND "createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC')
          AND "createdAt" <= (${end}::timestamptz AT TIME ZONE 'UTC')
        GROUP BY "tool"
      `,
      prisma.$queryRaw<ConnectionRow[]>`
        SELECT
          "grantId",
          COUNT(*)::int AS "calls",
          (COUNT(*) FILTER (WHERE NOT "ok"))::int AS "failures",
          MAX("createdAt") AS "lastCallAt"
        FROM "mcp_tool_calls"
        WHERE "userId" = ${user.id}
          AND "createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC')
          AND "createdAt" <= (${end}::timestamptz AT TIME ZONE 'UTC')
        GROUP BY "grantId"
      `,
      prisma.mcpToolCall.findMany({
        where: { userId: user.id, createdAt: { gte: period.start } },
        orderBy: { createdAt: 'desc' },
        take: RECENT_LIMIT,
        include: { grant: { include: { client: true } } },
      }),
    ])

    const grants =
      connectionRows.length === 0
        ? []
        : await prisma.oAuthGrant.findMany({
            where: { userId: user.id, id: { in: connectionRows.map((row) => row.grantId) } },
            include: { client: true },
          })
    const clientNames = new Map(grants.map((grant) => [grant.id, grant.client.name]))

    const totals = toTotals(totalRows.find((row) => row.current))
    const previous = toTotals(totalRows.find((row) => !row.current))
    const response: ApiResponse<McpUsageData> = {
      success: true,
      data: {
        days,
        totals,
        previous,
        change: compareTotals(totals, previous),
        byDay: fillDays(period.days, dayRows),
        byTool: toolRows
          .map((row) => ({
            tool: row.tool,
            calls: row.calls,
            failures: row.failures,
            medianMs: row.medianMs == null ? null : Math.round(row.medianMs),
          }))
          .sort(byCallsThenName((row) => row.tool)),
        byConnection: connectionRows
          .map((row) => ({
            id: row.grantId,
            clientName: clientNames.get(row.grantId) ?? 'Unknown app',
            calls: row.calls,
            failures: row.failures,
            lastCallAt: row.lastCallAt ? new Date(row.lastCallAt).toISOString() : null,
          }))
          .sort(byCallsThenName((row) => row.clientName)),
        recent: recent.map((call) => ({
          id: call.id,
          at: call.createdAt.toISOString(),
          connectionId: call.grantId,
          clientName: call.grant.client.name,
          tool: call.tool,
          ok: call.ok,
          errorKind: (call.errorKind as McpToolErrorKind | null) ?? null,
          durationMs: call.durationMs,
        })),
      },
    }
    return NextResponse.json(response)
  } catch (error) {
    console.error('[settings/mcp-usage GET]', error)
    return NextResponse.json(
      {
        success: false,
        error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
      },
      { status: 500 }
    )
  }
})
