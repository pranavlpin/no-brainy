import type { Prisma } from '@prisma/client'
import { fingerprintOf } from '@/lib/diagnostics/fingerprint'
import { routePattern } from '@/lib/diagnostics/routes'
import { prisma } from '@/lib/prisma'

/** Performance samples older than this many days are deleted. */
export const SAMPLE_RETENTION_DAYS = 30
/** Crash reports older than this many days are deleted. */
export const CRASH_RETENTION_DAYS = 90
/** Longest error message stored. */
export const MESSAGE_MAX = 500
/** Longest stack trace stored. */
export const STACK_MAX = 8000
/** Longest React component stack stored. */
export const COMPONENT_STACK_MAX = 4000

const DAY_MS = 24 * 60 * 60 * 1000
const PRUNE_INTERVAL_MS = 60 * 60 * 1000
const FLUSH_SIZE = 50
const FLUSH_AFTER_MS = 5000

export type SampleKind = 'web_vital' | 'page_view' | 'api_client' | 'api_server'

/** One measurement: a Core Web Vital, a page view, or the time an API call took. */
export interface SampleInput {
  kind: SampleKind
  /** The metric (LCP, INP, …), `view`, or the HTTP method. */
  name: string
  /** A path pattern from `routePattern`. */
  route: string
  /** Milliseconds, or the unitless score for CLS. */
  value: number
  status?: number | null
  sessionId?: string | null
  userId?: string | null
}

/** One crash to store. */
export interface CrashInput {
  source: 'client' | 'server'
  /** boundary | error | rejection (browser); request | console (server). */
  kind: string
  message: string
  stack?: string | null
  componentStack?: string | null
  route: string
  method?: string | null
  status?: number | null
  userAgent?: string | null
  sessionId?: string | null
  userId?: string | null
  /** Breadcrumbs and viewport; never request or response bodies. */
  context?: Record<string, unknown>
}

/** The running release: Cloud Run's revision name, or `dev` anywhere else. */
export function currentRelease(): string {
  return process.env.K_REVISION || 'dev'
}

const clip = (value: string, max: number) => (value.length > max ? value.slice(0, max) : value)
const clipOrNull = (value: string | null | undefined, max: number) =>
  value ? clip(value, max) : null

function toRow(sample: SampleInput, createdAt: Date) {
  return {
    kind: sample.kind,
    name: clip(sample.name, 40),
    route: clip(sample.route, 200),
    value: Math.round(sample.value * 10000) / 10000,
    status: Number.isInteger(sample.status) ? (sample.status as number) : null,
    release: currentRelease(),
    sessionId: clipOrNull(sample.sessionId, 100),
    userId: sample.userId ?? null,
    createdAt,
  }
}

/**
 * Store samples now. Never throws: a sample that cannot be written is
 * dropped, because diagnostics must not break or slow what they measure.
 */
export async function writeSamples(samples: SampleInput[], now: Date = new Date()): Promise<void> {
  const rows = samples.filter((sample) => Number.isFinite(sample.value)).map((s) => toRow(s, now))
  if (rows.length === 0) return
  try {
    await prisma.perfSample.createMany({ data: rows })
  } catch {
    // Dropped on purpose; see above.
  }
}

let buffer: ReturnType<typeof toRow>[] = []
let flushTimer: ReturnType<typeof setTimeout> | null = null

/** Write everything buffered by `recordSample`. Never throws. */
export async function flushSamples(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  if (buffer.length === 0) return
  const batch = buffer
  buffer = []
  try {
    await prisma.perfSample.createMany({ data: batch })
  } catch {
    // Dropped on purpose: a failed batch is not retried and not reported.
  }
}

/**
 * Buffer one server-side sample. Samples are written in batches of 50 or
 * after five seconds, so a request never waits on its own measurement.
 */
export function recordSample(sample: SampleInput): void {
  if (!Number.isFinite(sample.value)) return
  buffer.push(toRow(sample, new Date()))
  if (buffer.length >= FLUSH_SIZE) {
    void flushSamples()
    return
  }
  if (!flushTimer) {
    flushTimer = setTimeout(() => void flushSamples(), FLUSH_AFTER_MS)
    flushTimer.unref?.()
  }
}

/** Buffer how long a route handler took, under its route pattern. Never throws. */
export function recordHandlerTiming(
  req: { method: string; nextUrl: { pathname: string } },
  status: number,
  ms: number,
  userId: string | null
): void {
  try {
    recordSample({
      kind: 'api_server',
      name: req.method,
      route: routePattern(req.nextUrl.pathname),
      value: ms,
      status,
      userId,
    })
  } catch {
    // A request without a URL (some tests) is simply not measured.
  }
}

/**
 * Store one crash report at once. Reports that share a fingerprint form a
 * group; a group marked resolved stays resolved for further crashes on the
 * same release and reopens on a new one. Never throws.
 */
export async function recordCrash(crash: CrashInput): Promise<void> {
  try {
    const message = clip(crash.message || 'Unknown error', MESSAGE_MAX)
    const stack = clip(crash.stack ?? '', STACK_MAX)
    const fingerprint = fingerprintOf({ message, stack })
    const release = currentRelease()
    const previous = await prisma.crashReport.findFirst({
      where: { fingerprint },
      orderBy: { createdAt: 'desc' },
      select: { resolvedAt: true, release: true },
    })
    await prisma.crashReport.create({
      data: {
        source: crash.source,
        kind: clip(crash.kind, 40),
        fingerprint,
        message,
        stack,
        componentStack: clipOrNull(crash.componentStack, COMPONENT_STACK_MAX),
        route: clip(crash.route || '/', 200),
        method: clipOrNull(crash.method, 10),
        status: Number.isInteger(crash.status) ? (crash.status as number) : null,
        userAgent: clipOrNull(crash.userAgent, 300),
        release,
        sessionId: clipOrNull(crash.sessionId, 100),
        userId: crash.userId ?? null,
        context: (crash.context ?? {}) as Prisma.InputJsonValue,
        resolvedAt:
          previous?.resolvedAt && previous.release === release ? previous.resolvedAt : null,
      },
    })
  } catch {
    // Dropped on purpose: a crash report that cannot be stored is not itself reported.
  }
}

const recorded = new WeakSet<object>()

/**
 * Record an error raised on the server, once per error object. Next.js's own
 * control-flow errors (redirects, not-found) are not crashes and are skipped.
 */
export function recordServerError(
  error: unknown,
  where: { kind: 'request' | 'console'; route: string; method?: string | null; status?: number }
): void {
  if (!(error instanceof Error) || recorded.has(error)) return
  const digest = (error as { digest?: unknown }).digest
  if (typeof digest === 'string' && /^(NEXT_|DYNAMIC_SERVER_USAGE|BAILOUT_)/.test(digest)) return
  recorded.add(error)
  void recordCrash({
    source: 'server',
    kind: where.kind,
    message: error.message,
    stack: error.stack ?? '',
    route: where.route,
    method: where.method ?? null,
    status: where.status ?? null,
  })
}

let removeHook: (() => void) | null = null

/**
 * Make `console.error` also record a crash report whenever it is handed an
 * `Error`, which is how the app's route handlers report failures. The
 * original always runs first with the same arguments; plain text is ignored;
 * and a failure to record is swallowed, so the hook cannot loop. Installing
 * twice is a no-op. Returns a function that puts the original back.
 */
export function installConsoleHook(): () => void {
  if (removeHook) return removeHook
  const original = console.error
  const hooked = (...args: unknown[]) => {
    original.apply(console, args)
    try {
      const error = args.find((arg): arg is Error => arg instanceof Error)
      if (!error) return
      const label = typeof args[0] === 'string' ? args[0] : 'console.error'
      recordServerError(error, { kind: 'console', route: label })
    } catch {
      // Never let recording break logging.
    }
  }
  console.error = hooked
  removeHook = () => {
    if (console.error === hooked) console.error = original
    removeHook = null
  }
  return removeHook
}

/** Delete samples and crash reports past their retention periods. */
export async function pruneDiagnostics(
  now: Date = new Date()
): Promise<{ samples: number; crashes: number }> {
  const [samples, crashes] = await Promise.all([
    prisma.perfSample.deleteMany({
      where: { createdAt: { lt: new Date(now.getTime() - SAMPLE_RETENTION_DAYS * DAY_MS) } },
    }),
    prisma.crashReport.deleteMany({
      where: { createdAt: { lt: new Date(now.getTime() - CRASH_RETENTION_DAYS * DAY_MS) } },
    }),
  ])
  return { samples: samples.count, crashes: crashes.count }
}

let lastPrunedAt = 0

/** `pruneDiagnostics`, at most once an hour and never throwing; for the ingest path. */
export async function pruneDiagnosticsHourly(now: Date = new Date()): Promise<void> {
  if (now.getTime() - lastPrunedAt < PRUNE_INTERVAL_MS) return
  lastPrunedAt = now.getTime()
  try {
    await pruneDiagnostics(now)
  } catch {
    // Retried on a later hour, and by the daily job.
  }
}
