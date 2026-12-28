import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type ClientModule = typeof import('@/lib/diagnostics/client')
let client: ClientModule
let beacon: ReturnType<typeof vi.fn>
let stop: () => void = () => undefined

const sent = () => beacon.mock.calls.map(([, body]) => JSON.parse(body as string))
const setVisibility = (state: 'hidden' | 'visible') => {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('browser-side diagnostics', () => {
  beforeEach(async () => {
    vi.resetModules()
    vi.useFakeTimers()
    sessionStorage.clear()
    beacon = vi.fn(() => true)
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true })
    window.history.replaceState({}, '', '/planner/2026-12-28?tab=week')
    client = await import('@/lib/diagnostics/client')
  })
  afterEach(() => {
    stop()
    stop = () => undefined
    setVisibility('visible')
    vi.useRealTimers()
  })

  it('collects nothing until it is started', () => {
    client.noteApiCall('/api/tasks', 'GET', 200, 30)
    client.noteVital('LCP', 1200)
    client.flushDiagnostics()
    expect(beacon).not.toHaveBeenCalled()
  })

  it('sends what it has collected as one batch every 15 seconds', () => {
    stop = client.startDiagnostics()
    client.noteVital('LCP', 1234.5)
    client.noteApiCall('/api/tasks?search=my%20secret', 'post', 201, 48.2)
    expect(beacon).not.toHaveBeenCalled()
    vi.advanceTimersByTime(15_000)
    expect(beacon).toHaveBeenCalledTimes(1)
    expect(beacon.mock.calls[0][0]).toBe('/api/diagnostics/ingest')
    const [batch] = sent()
    expect(batch.sessionId).toEqual(expect.any(String))
    expect(batch.events).toEqual([
      { type: 'vital', name: 'LCP', value: 1234.5, route: '/planner/[date]' },
      { type: 'api', method: 'POST', route: '/api/tasks', status: 201, ms: 48.2 },
    ])
    expect(JSON.stringify(batch)).not.toContain('secret')

    vi.advanceTimersByTime(15_000)
    expect(beacon).toHaveBeenCalledTimes(1)
  })

  it('sends at once when the tab is hidden', () => {
    stop = client.startDiagnostics()
    client.notePageView('/notes')
    setVisibility('hidden')
    expect(beacon).toHaveBeenCalledTimes(1)
    expect(sent()[0].events).toEqual([{ type: 'view', route: '/notes' }])
  })

  it('ignores metrics that are not Core Web Vitals and its own ingest calls', () => {
    stop = client.startDiagnostics()
    client.noteVital('Next.js-hydration', 80)
    client.noteApiCall('/api/diagnostics/ingest', 'POST', 204, 5)
    client.flushDiagnostics()
    expect(beacon).not.toHaveBeenCalled()
  })

  it('sends a crash immediately, with the last 20 breadcrumbs', () => {
    stop = client.startDiagnostics()
    for (let index = 0; index < 25; index += 1) {
      client.noteApiCall(`/api/tasks/${index}`, 'GET', 200, 10)
    }
    client.reportCrash({
      kind: 'boundary',
      error: new TypeError('x is undefined'),
      componentStack: '\n    at TaskList',
    })
    expect(beacon).toHaveBeenCalledTimes(1)
    const [batch] = sent()
    const crash = batch.events.find((event: { type: string }) => event.type === 'crash')
    expect(crash).toMatchObject({
      type: 'crash',
      kind: 'boundary',
      message: 'x is undefined',
      route: '/planner/[date]',
      componentStack: '\n    at TaskList',
    })
    expect(crash.stack).toContain('TypeError: x is undefined')
    expect(crash.breadcrumbs).toHaveLength(20)
    expect(crash.breadcrumbs[19]).toMatchObject({
      type: 'api',
      route: '/api/tasks/[id]',
      status: 200,
    })
    expect(batch.viewport).toEqual({ width: window.innerWidth, height: window.innerHeight })
  })

  it('reports a crash even when it was never started', () => {
    client.reportCrash({ kind: 'boundary', error: new Error('root layout failed') })
    expect(beacon).toHaveBeenCalledTimes(1)
    expect(sent()[0].events[0]).toMatchObject({ type: 'crash', message: 'root layout failed' })
  })

  it('reports uncaught errors and unhandled rejections once started', () => {
    stop = client.startDiagnostics()
    window.dispatchEvent(
      new ErrorEvent('error', { error: new Error('uncaught'), message: 'uncaught' })
    )
    const rejection = new Event('unhandledrejection') as Event & { reason?: unknown }
    rejection.reason = new Error('rejected')
    window.dispatchEvent(rejection)
    const kinds = sent().flatMap((batch) =>
      batch.events
        .filter((e: { type: string }) => e.type === 'crash')
        .map((e: { kind: string; message: string }) => [e.kind, e.message])
    )
    expect(kinds).toEqual([
      ['error', 'uncaught'],
      ['rejection', 'rejected'],
    ])
  })

  it('reports the same error once, and stops after a burst', () => {
    stop = client.startDiagnostics()
    const error = new Error('same')
    client.reportCrash({ kind: 'boundary', error })
    client.reportCrash({ kind: 'error', error })
    expect(beacon).toHaveBeenCalledTimes(1)
    for (let index = 0; index < 40; index += 1) {
      client.reportCrash({ kind: 'error', error: new Error(`burst ${index}`) })
    }
    expect(beacon.mock.calls.length).toBeLessThanOrEqual(20)
  })

  it('drops a batch it cannot send, without retrying or reporting the failure', () => {
    beacon.mockReturnValue(false)
    const fetchMock = vi.fn(() => Promise.reject(new Error('offline')))
    vi.stubGlobal('fetch', fetchMock)
    stop = client.startDiagnostics()
    client.noteVital('LCP', 900)
    expect(() => client.flushDiagnostics()).not.toThrow()
    expect(beacon).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(60_000)
    expect(beacon).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.unstubAllGlobals()
  })

  it('keeps one session id for the tab', () => {
    stop = client.startDiagnostics()
    client.noteVital('LCP', 1)
    client.flushDiagnostics()
    client.noteVital('FCP', 2)
    client.flushDiagnostics()
    const [first, second] = sent()
    expect(first.sessionId).toBe(second.sessionId)
  })
})
