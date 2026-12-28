import type { VitalName, VitalRating } from '@/lib/diagnostics/thresholds'

export type { VitalName, VitalRating }

/** The lengths of history the diagnostics page offers. */
export type DiagnosticsRange = '24h' | '7d' | '30d'

/** One Core Web Vital at its 75th percentile, against the previous period. */
export interface VitalSummary {
  metric: VitalName
  /** Milliseconds, or the unitless score for CLS; `null` with no samples. */
  p75: number | null
  rating: VitalRating | null
  samples: number
  previousP75: number | null
  /** Percent change against the previous period; `null` when there is nothing to compare. */
  change: number | null
}

/** How one page pattern performed. */
export interface PagePerformance {
  route: string
  views: number
  lcp: number | null
  inp: number | null
  cls: number | null
}

/** How one API route performed, as the server and the browser each saw it. */
export interface ApiPerformance {
  method: string
  route: string
  calls: number
  /** Percent of calls that failed (a 5xx answer, or no answer at all). */
  errorRate: number
  serverMedian: number | null
  serverP95: number | null
  clientMedian: number | null
  clientP95: number | null
}

export interface TrendPoint {
  /** `YYYY-MM-DD`, or `YYYY-MM-DD HH:00` for hourly buckets, in the viewer's timezone. */
  bucket: string
  samples: number
  p75: number | null
}

/** Where a release was first seen inside the period. */
export interface ReleaseMarker {
  release: string
  bucket: string
  firstSeenAt: string
}

export interface PerformanceTrend {
  metric: VitalName
  unit: 'hour' | 'day'
  points: TrendPoint[]
  releases: ReleaseMarker[]
}

export interface PerformanceData {
  range: DiagnosticsRange
  /** The release that answered this request. */
  release: string
  vitals: VitalSummary[]
  pages: PagePerformance[]
  apis: ApiPerformance[]
  trend: PerformanceTrend
}

export type CrashSource = 'client' | 'server'
export type CrashState = 'open' | 'resolved'

/** Crash reports that share a fingerprint. */
export interface CrashGroup {
  fingerprint: string
  message: string
  source: CrashSource
  kind: string
  route: string
  /** Occurrences inside the period. */
  count: number
  sessions: number
  firstSeenAt: string
  lastSeenAt: string
  release: string
  resolved: boolean
  /** The most recent occurrence, for opening the detail. */
  latestId: string
}

export interface CrashesData {
  range: DiagnosticsRange
  /** Groups in the period that are open, before any filter. */
  open: number
  /** Groups in the period that are resolved, before any filter. */
  resolved: number
  groups: CrashGroup[]
}

export interface CrashBreadcrumb {
  type: 'view' | 'api'
  route: string
  method?: string
  status?: number
  at?: number
}

/** One stored crash report, in full. */
export interface CrashReportDetail {
  id: string
  fingerprint: string
  source: CrashSource
  kind: string
  message: string
  stack: string
  componentStack: string | null
  route: string
  method: string | null
  status: number | null
  userAgent: string | null
  release: string
  sessionId: string | null
  userId: string | null
  context: {
    breadcrumbs?: CrashBreadcrumb[]
    viewport?: { width: number; height: number }
  }
  resolvedAt: string | null
  createdAt: string
}

/** Whether the signed-in account may open the diagnostics page. */
export interface DiagnosticsAccess {
  admin: boolean
  openCrashGroups?: number
}
