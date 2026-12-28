import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth/options'
import { routePattern } from '@/lib/diagnostics/routes'
import {
  pruneDiagnosticsHourly,
  recordCrash,
  writeSamples,
  type SampleInput,
} from '@/lib/diagnostics/server'
import { isVital } from '@/lib/diagnostics/thresholds'
import { publicOrigin } from '@/lib/oauth/urls'

export const dynamic = 'force-dynamic'

const MAX_BODY_CHARS = 64 * 1024
const MAX_EVENTS = 100
const MAX_CRASHES_PER_BATCH = 5
const MAX_BREADCRUMBS = 20
const RATE_WINDOW_MS = 60_000
const RATE_LIMIT = 60

const envelopeSchema = z.object({
  sessionId: z.string().max(100).optional(),
  viewport: z.object({ width: z.number(), height: z.number() }).optional(),
  events: z.array(z.unknown()),
})

const eventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('vital'),
    name: z.string(),
    value: z.number().finite(),
    route: z.string(),
  }),
  z.object({ type: z.literal('view'), route: z.string() }),
  z.object({
    type: z.literal('api'),
    method: z.string(),
    route: z.string(),
    status: z.number().int(),
    ms: z.number().finite(),
  }),
  z.object({
    type: z.literal('crash'),
    kind: z.enum(['boundary', 'error', 'rejection']),
    message: z.string(),
    stack: z.string().nullish(),
    componentStack: z.string().nullish(),
    route: z.string(),
    breadcrumbs: z.array(z.unknown()).optional(),
  }),
])

const breadcrumbSchema = z.object({
  type: z.enum(['view', 'api']),
  route: z.string(),
  method: z.string().max(10).optional(),
  status: z.number().int().optional(),
  at: z.number().optional(),
})

/** Requests seen per client in the current minute. Held in memory only; nothing is stored. */
const seen = new Map<string, { since: number; count: number }>()

function overLimit(key: string, now: number): boolean {
  if (seen.size > 2000) {
    for (const [client, entry] of seen) {
      if (now - entry.since >= RATE_WINDOW_MS) seen.delete(client)
    }
  }
  const entry = seen.get(key)
  if (!entry || now - entry.since >= RATE_WINDOW_MS) {
    seen.set(key, { since: now, count: 1 })
    return false
  }
  entry.count += 1
  return entry.count > RATE_LIMIT
}

function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get('origin')
  if (!origin) return false
  if (origin === publicOrigin()) return true
  try {
    return new URL(origin).host === req.headers.get('host')
  } catch {
    return false
  }
}

const refuse = (status: number, code: string, message: string) =>
  NextResponse.json({ success: false, error: { code, message } }, { status })

/**
 * Receives the measurements and crash reports the app's own pages send about
 * themselves. It works signed out, so a crash on the sign-in page is not
 * lost, and is therefore strict about what it takes: same-origin posts only,
 * a capped body, batch, and field sizes, and a rate limit per client. Paths
 * are reduced to patterns again here, and nothing it stores is ever rendered
 * as HTML. Storage failures are silent: the browser is always answered.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return refuse(403, 'FORBIDDEN', 'Cross-site posts are not accepted')

  const text = await req.text()
  if (text.length > MAX_BODY_CHARS) return refuse(413, 'TOO_LARGE', 'Batch is too large')

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return refuse(400, 'VALIDATION_ERROR', 'Body is not JSON')
  }
  const envelope = envelopeSchema.safeParse(parsed)
  if (!envelope.success) return refuse(400, 'VALIDATION_ERROR', 'Body is not a diagnostics batch')
  if (envelope.data.events.length > MAX_EVENTS) {
    return refuse(413, 'TOO_LARGE', `A batch holds at most ${MAX_EVENTS} events`)
  }

  const { sessionId = null, viewport } = envelope.data
  const address = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  if (overLimit(address || sessionId || 'anonymous', Date.now())) {
    return refuse(429, 'RATE_LIMITED', 'Too many diagnostics batches')
  }

  let userId: string | null = null
  try {
    userId = (await auth())?.user?.id ?? null
  } catch {
    userId = null
  }

  const samples: SampleInput[] = []
  const crashes: Promise<void>[] = []
  for (const raw of envelope.data.events) {
    const result = eventSchema.safeParse(raw)
    if (!result.success) continue
    const event = result.data
    const route = routePattern(event.route)
    if (event.type === 'vital') {
      if (isVital(event.name)) {
        samples.push({
          kind: 'web_vital',
          name: event.name,
          route,
          value: event.value,
          sessionId,
          userId,
        })
      }
    } else if (event.type === 'view') {
      samples.push({ kind: 'page_view', name: 'view', route, value: 0, sessionId, userId })
    } else if (event.type === 'api') {
      samples.push({
        kind: 'api_client',
        name: event.method.toUpperCase().slice(0, 10),
        route,
        value: event.ms,
        status: event.status,
        sessionId,
        userId,
      })
    } else if (crashes.length < MAX_CRASHES_PER_BATCH) {
      const breadcrumbs = (event.breadcrumbs ?? [])
        .slice(-MAX_BREADCRUMBS)
        .map((crumb) => breadcrumbSchema.safeParse(crumb))
        .flatMap((crumb) =>
          crumb.success ? [{ ...crumb.data, route: routePattern(crumb.data.route) }] : []
        )
      crashes.push(
        recordCrash({
          source: 'client',
          kind: event.kind,
          message: event.message,
          stack: event.stack,
          componentStack: event.componentStack,
          route,
          userAgent: req.headers.get('user-agent'),
          sessionId,
          userId,
          context: { breadcrumbs, ...(viewport ? { viewport } : {}) },
        })
      )
    }
  }

  await Promise.all([writeSamples(samples), ...crashes])
  await pruneDiagnosticsHourly()
  return new NextResponse(null, { status: 204 })
}
