import { routePattern } from '@/lib/diagnostics/routes'
import { isVital } from '@/lib/diagnostics/thresholds'

const ENDPOINT = '/api/diagnostics/ingest'
const FLUSH_MS = 15_000
const FLUSH_AT = 50
const MAX_BREADCRUMBS = 20
const MAX_CRASHES = 20
const SESSION_KEY = 'nb-diagnostics-session'

type PerfEvent =
  | { type: 'vital'; name: string; value: number; route: string }
  | { type: 'view'; route: string }
  | { type: 'api'; method: string; route: string; status: number; ms: number }

interface Breadcrumb {
  type: 'view' | 'api'
  route: string
  method?: string
  status?: number
  at: number
}

interface CrashEvent {
  type: 'crash'
  kind: 'boundary' | 'error' | 'rejection'
  message: string
  stack: string
  componentStack?: string
  route: string
  breadcrumbs: Breadcrumb[]
}

let started = false
let queue: PerfEvent[] = []
let breadcrumbs: Breadcrumb[] = []
let crashesSent = 0
let sessionId: string | null = null
const reported = new WeakSet<object>()

const inBrowser = () => typeof window !== 'undefined' && typeof document !== 'undefined'
const here = () => routePattern(window.location.pathname)
const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places

function session(): string {
  if (sessionId) return sessionId
  try {
    sessionId = window.sessionStorage.getItem(SESSION_KEY)
    if (!sessionId) {
      sessionId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
      window.sessionStorage.setItem(SESSION_KEY, sessionId)
    }
  } catch {
    sessionId = sessionId ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  }
  return sessionId
}

/** Post one batch. A batch that cannot be sent is dropped: no retry, no report of the failure. */
function send(events: (PerfEvent | CrashEvent)[]): void {
  if (!inBrowser() || events.length === 0) return
  let body: string
  try {
    body = JSON.stringify({
      sessionId: session(),
      viewport: { width: window.innerWidth, height: window.innerHeight },
      events,
    })
  } catch {
    return
  }
  try {
    if (typeof navigator.sendBeacon === 'function' && navigator.sendBeacon(ENDPOINT, body)) return
  } catch {
    // Fall through to fetch.
  }
  try {
    void fetch(ENDPOINT, {
      method: 'POST',
      body,
      keepalive: true,
      headers: { 'Content-Type': 'text/plain' },
    }).catch(() => undefined)
  } catch {
    // Dropped.
  }
}

/** Send everything collected so far. */
export function flushDiagnostics(): void {
  if (queue.length === 0) return
  const events = queue
  queue = []
  send(events)
}

function enqueue(event: PerfEvent): void {
  queue.push(event)
  if (queue.length >= FLUSH_AT) flushDiagnostics()
}

function leaveBreadcrumb(crumb: Omit<Breadcrumb, 'at'>): void {
  breadcrumbs.push({ ...crumb, at: Date.now() })
  if (breadcrumbs.length > MAX_BREADCRUMBS) breadcrumbs = breadcrumbs.slice(-MAX_BREADCRUMBS)
}

/** Record a Core Web Vital for the current page. Other metrics are ignored. */
export function noteVital(name: string, value: number): void {
  if (!started || !isVital(name) || !Number.isFinite(value)) return
  enqueue({ type: 'vital', name, value: round(value, 4), route: here() })
}

/** Record that a page was opened. */
export function notePageView(path: string): void {
  if (!started) return
  const route = routePattern(path)
  enqueue({ type: 'view', route })
  leaveBreadcrumb({ type: 'view', route })
}

/**
 * Record how long an API call took as the user experienced it. Only the
 * route pattern, method, status, and time are kept: never the query string
 * or a body. A status of 0 means the request did not complete.
 */
export function noteApiCall(url: string, method: string, status: number, ms: number): void {
  if (!started || !Number.isFinite(ms)) return
  const route = routePattern(url)
  if (route === ENDPOINT) return
  const verb = method.toUpperCase()
  enqueue({ type: 'api', method: verb, route, status, ms: round(ms, 1) })
  leaveBreadcrumb({ type: 'api', route, method: verb, status })
}

function describe(error: unknown): { message: string; stack: string } {
  if (error instanceof Error)
    return { message: error.message || error.name, stack: error.stack ?? '' }
  if (typeof error === 'string') return { message: error, stack: '' }
  try {
    return { message: JSON.stringify(error) ?? String(error), stack: '' }
  } catch {
    return { message: String(error), stack: '' }
  }
}

/**
 * Report a crash in the browser at once, with the last 20 breadcrumbs (page
 * changes and API calls, no bodies). Works before `startDiagnostics`, so the
 * root error screen can report too. One error object is reported once, and
 * at most 20 crashes are sent per page load.
 */
export function reportCrash(input: {
  kind: 'boundary' | 'error' | 'rejection'
  error: unknown
  componentStack?: string | null
}): void {
  if (!inBrowser() || crashesSent >= MAX_CRASHES) return
  const { error } = input
  if (typeof error === 'object' && error !== null) {
    if (reported.has(error)) return
    reported.add(error)
  }
  const { message, stack } = describe(error)
  if (message === 'Script error.' || message.startsWith('ResizeObserver loop')) return
  crashesSent += 1
  const crash: CrashEvent = {
    type: 'crash',
    kind: input.kind,
    message,
    stack,
    ...(input.componentStack ? { componentStack: input.componentStack } : {}),
    route: here(),
    breadcrumbs: [...breadcrumbs],
  }
  const pending = queue
  queue = []
  send([...pending, crash])
}

/**
 * Start collecting in this tab: batches are sent every 15 seconds and when
 * the tab is hidden, and uncaught errors and unhandled promise rejections are
 * reported as crashes. Returns a function that stops and clears everything.
 */
export function startDiagnostics(): () => void {
  if (!inBrowser() || started) return () => undefined
  started = true
  const onError = (event: ErrorEvent) =>
    reportCrash({ kind: 'error', error: event.error ?? event.message })
  const onRejection = (event: Event) =>
    reportCrash({ kind: 'rejection', error: (event as PromiseRejectionEvent).reason })
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') flushDiagnostics()
  }
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  window.addEventListener('pagehide', flushDiagnostics)
  document.addEventListener('visibilitychange', onVisibility)
  const timer = window.setInterval(flushDiagnostics, FLUSH_MS)
  return () => {
    window.clearInterval(timer)
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
    window.removeEventListener('pagehide', flushDiagnostics)
    document.removeEventListener('visibilitychange', onVisibility)
    started = false
    queue = []
    breadcrumbs = []
  }
}
