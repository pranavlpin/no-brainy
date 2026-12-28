import { addDays, todayKey, zonedMidnightUtc } from '@/lib/dates'
import { ToolError } from '@/lib/mcp/call-route'
import { prisma } from '@/lib/prisma'
import type {
  McpConnectionStatus,
  McpToolErrorKind,
  McpUsageChange,
  McpUsageDay,
  McpUsageRange,
  McpUsageTotals,
} from '@/lib/types/mcp'

const DAY_MS = 24 * 60 * 60 * 1000
const PRUNE_INTERVAL_MS = 60 * 60 * 1000
const ACTIVE_WINDOW_MS = 5 * 60 * 1000

/** The lengths of history the usage page offers, in days. */
export const USAGE_RANGES: readonly McpUsageRange[] = [7, 30, 90]

/** Tool-call records older than this are deleted. */
export const USAGE_RETENTION_DAYS = 90

/** What happened to one tool call. Carries no arguments and no result. */
export interface ToolOutcome {
  tool: string
  ok: boolean
  errorKind?: McpToolErrorKind
  durationMs: number
}

/** Why a tool threw: a request it turned down, or a fault of NoBrainy's own. */
export function errorKindOf(error: unknown): McpToolErrorKind {
  return error instanceof ToolError && !error.internal ? 'refused' : 'internal'
}

/**
 * Pair each tool call a request asked for with what happened to it. A call
 * that never reached its tool was stopped by input validation, unless the
 * caller says otherwise through `missed`.
 */
export function settleCalls(
  requested: string[],
  outcomes: ToolOutcome[],
  elapsedMs: number,
  missed: McpToolErrorKind = 'validation'
): ToolOutcome[] {
  const reached = [...outcomes]
  return requested.map((tool) => {
    const index = reached.findIndex((outcome) => outcome.tool === tool)
    if (index >= 0) return reached.splice(index, 1)[0]
    return { tool, ok: false, errorKind: missed, durationMs: elapsedMs }
  })
}

let lastPrunedAt = 0

/**
 * Save one record per tool call, and at most once an hour drop records past
 * the retention period. Never throws: a failure here is logged and the tool
 * call it describes still succeeds.
 */
export async function recordToolCalls(
  auth: { grantId: string; user: { id: string } },
  outcomes: ToolOutcome[],
  now: Date = new Date()
): Promise<void> {
  if (outcomes.length === 0) return
  try {
    await prisma.mcpToolCall.createMany({
      data: outcomes.map((outcome) => ({
        userId: auth.user.id,
        grantId: auth.grantId,
        tool: outcome.tool,
        ok: outcome.ok,
        errorKind: outcome.errorKind ?? null,
        durationMs: Math.max(0, Math.round(outcome.durationMs)),
        createdAt: now,
      })),
    })
    if (now.getTime() - lastPrunedAt >= PRUNE_INTERVAL_MS) {
      lastPrunedAt = now.getTime()
      await prisma.mcpToolCall.deleteMany({
        where: { createdAt: { lt: new Date(now.getTime() - USAGE_RETENTION_DAYS * DAY_MS) } },
      })
    }
  } catch (error) {
    console.error('[mcp] usage record failed', error)
  }
}

/**
 * The period a usage report covers: the last `days` calendar days in `tz`,
 * ending today, and the start of the equally long period before it.
 */
export function usagePeriod(
  days: number,
  tz: string,
  now: Date = new Date()
): { days: string[]; start: Date; previousStart: Date; end: Date } {
  const first = addDays(todayKey(tz, now), -(days - 1))
  return {
    days: Array.from({ length: days }, (_, index) => addDays(first, index)),
    start: zonedMidnightUtc(first, tz),
    previousStart: zonedMidnightUtc(addDays(first, -days), tz),
    end: now,
  }
}

/** One entry per day, in order, with zeros for days that had no calls. */
export function fillDays(days: string[], rows: McpUsageDay[]): McpUsageDay[] {
  const byDate = new Map(rows.map((row) => [row.date, row]))
  return days.map((date) => {
    const row = byDate.get(date)
    return { date, calls: row?.calls ?? 0, failures: row?.failures ?? 0 }
  })
}

const oneDecimal = (value: number) => Math.round(value * 10) / 10

/** Percentage of calls that did not fail, to one decimal; null when there were none. */
export function successRate(calls: number, failures: number): number | null {
  return calls > 0 ? oneDecimal(((calls - failures) / calls) * 100) : null
}

/** Headline numbers from one aggregate row; a missing row means no calls. */
export function toTotals(row?: {
  calls: number
  failures: number
  medianMs: number | null
  p95Ms: number | null
}): McpUsageTotals {
  const calls = row?.calls ?? 0
  const failures = row?.failures ?? 0
  const whole = (value: number | null | undefined) =>
    calls > 0 && value != null ? Math.round(value) : null
  return {
    calls,
    failures,
    successRate: successRate(calls, failures),
    medianMs: whole(row?.medianMs),
    p95Ms: whole(row?.p95Ms),
  }
}

function percentChange(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null || previous === 0) return null
  return oneDecimal(((current - previous) / previous) * 100)
}

/** How this period differs from the previous one; null where there is nothing to compare with. */
export function compareTotals(current: McpUsageTotals, previous: McpUsageTotals): McpUsageChange {
  return {
    calls: percentChange(current.calls, previous.calls),
    successRate:
      current.successRate == null || previous.successRate == null
        ? null
        : oneDecimal(current.successRate - previous.successRate),
    medianMs: percentChange(current.medianMs, previous.medianMs),
    p95Ms: percentChange(current.p95Ms, previous.p95Ms),
  }
}

/** Where a connection stands; `usable` means not revoked and holding an unexpired token. */
export function connectionStatus(
  connection: { revokedAt: Date | null; lastUsedAt: Date | null; usable: boolean },
  now: Date = new Date()
): McpConnectionStatus {
  if (connection.revokedAt || !connection.usable) return 'disconnected'
  if (!connection.lastUsedAt) return 'never_used'
  return now.getTime() - connection.lastUsedAt.getTime() <= ACTIVE_WINDOW_MS
    ? 'active'
    : 'connected'
}
