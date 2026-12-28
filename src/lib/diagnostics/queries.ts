import { addDays, dateKeyFromDate, localHour, todayKey, zonedMidnightUtc } from '@/lib/dates'
import { currentRelease } from '@/lib/diagnostics/server'
import { rateVital, VITALS, type VitalName } from '@/lib/diagnostics/thresholds'
import { prisma } from '@/lib/prisma'
import type {
  ApiPerformance,
  CrashGroup,
  CrashSource,
  DiagnosticsRange,
  PagePerformance,
  PerformanceData,
  ReleaseMarker,
  TrendPoint,
} from '@/lib/types/diagnostics'

const HOUR_MS = 60 * 60 * 1000
const RANGE_DAYS: Record<Exclude<DiagnosticsRange, '24h'>, number> = { '7d': 7, '30d': 30 }
const MAX_ROWS = 50

/** The lengths of history the diagnostics page offers. */
export const DIAGNOSTICS_RANGES: readonly DiagnosticsRange[] = ['24h', '7d', '30d']

/** The range a request asked for, the default when it asked for none, or `null` when it is not offered. */
export function parseRange(value: string | null): DiagnosticsRange | null {
  if (value === null) return '7d'
  return DIAGNOSTICS_RANGES.find((range) => range === value) ?? null
}

/** A period of history, cut into the buckets its trend chart shows. */
export interface DiagnosticsPeriod {
  start: Date
  /** Start of the period of the same length just before this one. */
  previousStart: Date
  end: Date
  unit: 'hour' | 'day'
  /** Bucket labels in the viewer's timezone, oldest first. */
  buckets: string[]
  /** The `TO_CHAR` format that produces the same labels in SQL. */
  sqlFormat: string
}

/**
 * The period a range covers, ending now. `24h` is the current hour and the
 * 23 before it; `7d` and `30d` are whole calendar days ending today. Hours
 * and days are the viewer's own, in their timezone.
 */
export function diagnosticsPeriod(
  range: DiagnosticsRange,
  tz: string,
  now: Date = new Date()
): DiagnosticsPeriod {
  if (range === '24h') {
    const midnight = zonedMidnightUtc(todayKey(tz, now), tz)
    const intoHour = (((now.getTime() - midnight.getTime()) % HOUR_MS) + HOUR_MS) % HOUR_MS
    const hourStart = now.getTime() - intoHour
    const buckets: string[] = []
    for (let back = 23; back >= 0; back -= 1) {
      const at = new Date(hourStart - back * HOUR_MS)
      const label = `${dateKeyFromDate(at, tz)} ${String(localHour(tz, at)).padStart(2, '0')}:00`
      if (buckets[buckets.length - 1] !== label) buckets.push(label)
    }
    const start = new Date(hourStart - 23 * HOUR_MS)
    return {
      start,
      previousStart: new Date(start.getTime() - 24 * HOUR_MS),
      end: now,
      unit: 'hour',
      buckets,
      sqlFormat: 'YYYY-MM-DD HH24":00"',
    }
  }
  const days = RANGE_DAYS[range]
  const today = todayKey(tz, now)
  const buckets = Array.from({ length: days }, (_, index) => addDays(today, index - (days - 1)))
  return {
    start: zonedMidnightUtc(buckets[0], tz),
    previousStart: zonedMidnightUtc(addDays(buckets[0], -days), tz),
    end: now,
    unit: 'day',
    buckets,
    sqlFormat: 'YYYY-MM-DD',
  }
}

/** Round a stored value for display: whole milliseconds, or three places for the CLS score. */
export function roundMetric(metric: VitalName, value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null
  return metric === 'CLS' ? Math.round(value * 1000) / 1000 : Math.round(value)
}

const roundMs = (value: number | null | undefined) =>
  value == null || !Number.isFinite(value) ? null : Math.round(value)

interface VitalRow {
  metric: string
  current: boolean
  samples: number
  p75: number | null
}
interface PageRow {
  route: string
  views: number
  lcp: number | null
  inp: number | null
  cls: number | null
}
interface ApiRow {
  method: string
  route: string
  serverCalls: number
  clientCalls: number
  serverErrors: number
  clientErrors: number
  serverMedian: number | null
  serverP95: number | null
  clientMedian: number | null
  clientP95: number | null
}
interface TrendRow {
  bucket: string
  samples: number
  p75: number | null
}
interface ReleaseRow {
  release: string
  bucket: string
  firstSeenAt: Date | string
}

/** Each Core Web Vital at its 75th percentile, rated, with the change against the previous period. */
export function shapeVitals(rows: VitalRow[]): PerformanceData['vitals'] {
  return VITALS.map((metric) => {
    const current = rows.find((row) => row.metric === metric && row.current)
    const previous = rows.find((row) => row.metric === metric && !row.current)
    const p75 = roundMetric(metric, current?.p75)
    const previousP75 = roundMetric(metric, previous?.p75)
    return {
      metric,
      p75,
      rating: p75 == null ? null : rateVital(metric, p75),
      samples: current?.samples ?? 0,
      previousP75,
      change:
        p75 == null || previousP75 == null || previousP75 === 0
          ? null
          : Math.round(((p75 - previousP75) / previousP75) * 100),
    }
  })
}

const slowestFirst = (a: number | null, b: number | null) => (b ?? -1) - (a ?? -1)

/** Pages slowest first by LCP; pages with no measurement yet come last, busiest first. */
export function shapePages(rows: PageRow[]): PagePerformance[] {
  return rows
    .map((row) => ({
      route: row.route,
      views: row.views,
      lcp: roundMetric('LCP', row.lcp),
      inp: roundMetric('INP', row.inp),
      cls: roundMetric('CLS', row.cls),
    }))
    .sort(
      (a, b) => slowestFirst(a.lcp, b.lcp) || b.views - a.views || a.route.localeCompare(b.route)
    )
    .slice(0, MAX_ROWS)
}

/**
 * API routes slowest first, by the worse of the two 95th percentiles. Calls
 * and the error rate come from the server's own count when it has one, and
 * from the browser's otherwise (routes the server does not time).
 */
export function shapeApis(rows: ApiRow[]): ApiPerformance[] {
  const worst = (api: ApiPerformance) => Math.max(api.serverP95 ?? -1, api.clientP95 ?? -1)
  return rows
    .map((row) => {
      const fromServer = row.serverCalls > 0
      const calls = fromServer ? row.serverCalls : row.clientCalls
      const errors = fromServer ? row.serverErrors : row.clientErrors
      return {
        method: row.method,
        route: row.route,
        calls,
        errorRate: calls === 0 ? 0 : Math.round((errors / calls) * 1000) / 10,
        serverMedian: roundMs(row.serverMedian),
        serverP95: roundMs(row.serverP95),
        clientMedian: roundMs(row.clientMedian),
        clientP95: roundMs(row.clientP95),
      }
    })
    .sort(
      (a, b) =>
        worst(b) - worst(a) ||
        b.calls - a.calls ||
        a.route.localeCompare(b.route) ||
        a.method.localeCompare(b.method)
    )
    .slice(0, MAX_ROWS)
}

/** One point per bucket of the period, including buckets with no samples. */
export function shapeTrend(metric: VitalName, buckets: string[], rows: TrendRow[]): TrendPoint[] {
  const byBucket = new Map(rows.map((row) => [row.bucket, row]))
  return buckets.map((bucket) => {
    const row = byBucket.get(bucket)
    return { bucket, samples: row?.samples ?? 0, p75: roundMetric(metric, row?.p75) }
  })
}

/**
 * Where each release was first seen inside the period. The oldest release on
 * record has nothing before it to compare with, so it gets no marker.
 */
export function shapeReleases(rows: ReleaseRow[], period: DiagnosticsPeriod): ReleaseMarker[] {
  return rows
    .map((row) => ({ ...row, firstSeenAt: new Date(row.firstSeenAt) }))
    .sort((a, b) => a.firstSeenAt.getTime() - b.firstSeenAt.getTime())
    .slice(1)
    .filter((row) => row.firstSeenAt >= period.start && period.buckets.includes(row.bucket))
    .map((row) => ({
      release: row.release,
      bucket: row.bucket,
      firstSeenAt: row.firstSeenAt.toISOString(),
    }))
}

/**
 * Site-wide performance for a period: Core Web Vitals, pages, API routes,
 * and the trend of one metric. Instants are passed as ISO text and converted
 * in SQL, so comparisons with the UTC `createdAt` column do not depend on the
 * database session's time zone.
 */
export async function loadPerformance(
  range: DiagnosticsRange,
  metric: VitalName,
  tz: string,
  now: Date = new Date()
): Promise<PerformanceData> {
  const period = diagnosticsPeriod(range, tz, now)
  const start = period.start.toISOString()
  const previousStart = period.previousStart.toISOString()
  const end = period.end.toISOString()
  const format = period.sqlFormat

  const [vitalRows, pageRows, apiRows, trendRows, releaseRows] = await Promise.all([
    prisma.$queryRaw<VitalRow[]>`
      SELECT
        "name" AS "metric",
        ("createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC')) AS "current",
        COUNT(*)::int AS "samples",
        (PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY "value"))::float AS "p75"
      FROM "perf_samples"
      WHERE "kind" = 'web_vital'
        AND "createdAt" >= (${previousStart}::timestamptz AT TIME ZONE 'UTC')
        AND "createdAt" <= (${end}::timestamptz AT TIME ZONE 'UTC')
      GROUP BY 1, 2
    `,
    prisma.$queryRaw<PageRow[]>`
      SELECT
        "route",
        (COUNT(*) FILTER (WHERE "kind" = 'page_view'))::int AS "views",
        (PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY "value")
          FILTER (WHERE "kind" = 'web_vital' AND "name" = 'LCP'))::float AS "lcp",
        (PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY "value")
          FILTER (WHERE "kind" = 'web_vital' AND "name" = 'INP'))::float AS "inp",
        (PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY "value")
          FILTER (WHERE "kind" = 'web_vital' AND "name" = 'CLS'))::float AS "cls"
      FROM "perf_samples"
      WHERE "kind" IN ('page_view', 'web_vital')
        AND "createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC')
        AND "createdAt" <= (${end}::timestamptz AT TIME ZONE 'UTC')
      GROUP BY "route"
    `,
    prisma.$queryRaw<ApiRow[]>`
      SELECT
        "name" AS "method",
        "route",
        (COUNT(*) FILTER (WHERE "kind" = 'api_server'))::int AS "serverCalls",
        (COUNT(*) FILTER (WHERE "kind" = 'api_client'))::int AS "clientCalls",
        (COUNT(*) FILTER (WHERE "kind" = 'api_server' AND "status" >= 500))::int AS "serverErrors",
        (COUNT(*) FILTER (WHERE "kind" = 'api_client' AND ("status" >= 500 OR "status" = 0)))::int
          AS "clientErrors",
        (PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY "value")
          FILTER (WHERE "kind" = 'api_server'))::float AS "serverMedian",
        (PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY "value")
          FILTER (WHERE "kind" = 'api_server'))::float AS "serverP95",
        (PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY "value")
          FILTER (WHERE "kind" = 'api_client'))::float AS "clientMedian",
        (PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY "value")
          FILTER (WHERE "kind" = 'api_client'))::float AS "clientP95"
      FROM "perf_samples"
      WHERE "kind" IN ('api_server', 'api_client')
        AND "createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC')
        AND "createdAt" <= (${end}::timestamptz AT TIME ZONE 'UTC')
      GROUP BY 1, 2
    `,
    prisma.$queryRaw<TrendRow[]>`
      SELECT
        TO_CHAR(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}, ${format}) AS "bucket",
        COUNT(*)::int AS "samples",
        (PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY "value"))::float AS "p75"
      FROM "perf_samples"
      WHERE "kind" = 'web_vital'
        AND "name" = ${metric}
        AND "createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC')
        AND "createdAt" <= (${end}::timestamptz AT TIME ZONE 'UTC')
      GROUP BY 1
    `,
    prisma.$queryRaw<ReleaseRow[]>`
      SELECT
        "release",
        MIN("createdAt") AS "firstSeenAt",
        TO_CHAR((MIN("createdAt") AT TIME ZONE 'UTC') AT TIME ZONE ${tz}, ${format}) AS "bucket"
      FROM "perf_samples"
      WHERE "createdAt" <= (${end}::timestamptz AT TIME ZONE 'UTC')
      GROUP BY "release"
    `,
  ])

  return {
    range,
    release: currentRelease(),
    vitals: shapeVitals(vitalRows),
    pages: shapePages(pageRows),
    apis: shapeApis(apiRows),
    trend: {
      metric,
      unit: period.unit,
      points: shapeTrend(metric, period.buckets, trendRows),
      releases: shapeReleases(releaseRows, period),
    },
  }
}

interface CrashGroupRow {
  fingerprint: string
  message: string
  source: string
  kind: string
  route: string
  count: number
  sessions: number
  firstSeenAt: Date | string
  lastSeenAt: Date | string
  release: string
  resolved: boolean
  latestId: string
}

/**
 * Crash groups with at least one report in the period, most recent first.
 * A group shows its latest report's message, place, and release; it is
 * resolved when that latest report is. `count` and `sessions` cover the
 * period; `firstSeenAt` goes back as far as reports are kept.
 */
export async function loadCrashGroups(
  range: DiagnosticsRange,
  tz: string,
  now: Date = new Date()
): Promise<CrashGroup[]> {
  const period = diagnosticsPeriod(range, tz, now)
  const start = period.start.toISOString()
  const end = period.end.toISOString()
  const rows = await prisma.$queryRaw<CrashGroupRow[]>`
    SELECT
      "fingerprint",
      (ARRAY_AGG("message" ORDER BY "createdAt" DESC, "id" DESC))[1] AS "message",
      (ARRAY_AGG("source" ORDER BY "createdAt" DESC, "id" DESC))[1] AS "source",
      (ARRAY_AGG("kind" ORDER BY "createdAt" DESC, "id" DESC))[1] AS "kind",
      (ARRAY_AGG("route" ORDER BY "createdAt" DESC, "id" DESC))[1] AS "route",
      (COUNT(*) FILTER (WHERE "createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC')))::int
        AS "count",
      (COUNT(DISTINCT "sessionId")
        FILTER (WHERE "createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC')))::int AS "sessions",
      MIN("createdAt") AS "firstSeenAt",
      MAX("createdAt") AS "lastSeenAt",
      (ARRAY_AGG("release" ORDER BY "createdAt" DESC, "id" DESC))[1] AS "release",
      ((ARRAY_AGG("resolvedAt" ORDER BY "createdAt" DESC, "id" DESC))[1] IS NOT NULL) AS "resolved",
      (ARRAY_AGG("id" ORDER BY "createdAt" DESC, "id" DESC))[1] AS "latestId"
    FROM "crash_reports"
    WHERE "createdAt" <= (${end}::timestamptz AT TIME ZONE 'UTC')
    GROUP BY "fingerprint"
    HAVING MAX("createdAt") >= (${start}::timestamptz AT TIME ZONE 'UTC')
  `
  return rows
    .map((row) => ({
      fingerprint: row.fingerprint,
      message: row.message,
      source: row.source as CrashSource,
      kind: row.kind,
      route: row.route,
      count: row.count,
      sessions: row.sessions,
      firstSeenAt: new Date(row.firstSeenAt).toISOString(),
      lastSeenAt: new Date(row.lastSeenAt).toISOString(),
      release: row.release,
      resolved: row.resolved,
      latestId: row.latestId,
    }))
    .sort(
      (a, b) =>
        b.lastSeenAt.localeCompare(a.lastSeenAt) ||
        b.count - a.count ||
        a.fingerprint.localeCompare(b.fingerprint)
    )
}

/** How many crash groups are open: those whose latest report is not resolved. */
export async function countOpenCrashGroups(): Promise<number> {
  const groups = await prisma.crashReport.groupBy({
    by: ['fingerprint'],
    where: { resolvedAt: null },
  })
  return groups.length
}
