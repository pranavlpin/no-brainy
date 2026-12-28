// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { createDiagnosticsDb, GUEST, OWNER } from './diagnostics-db'

const db = createDiagnosticsDb()
vi.mock('@/lib/prisma', () => ({ prisma: db.prisma }))
const session = vi.fn()
vi.mock('@/lib/auth/options', () => ({ auth: () => session() }))

const get = async (query = '') => {
  const { GET } = await import('@/app/api/diagnostics/performance/route')
  return GET(new NextRequest(`https://nobrainy.com/api/diagnostics/performance${query}`))
}

const ANSWERS: [string, unknown[]][] = [
  [
    'AS "metric"',
    [
      { metric: 'LCP', current: true, samples: 40, p75: 2100.4 },
      { metric: 'LCP', current: false, samples: 30, p75: 2625 },
      { metric: 'INP', current: true, samples: 22, p75: 350 },
      { metric: 'CLS', current: true, samples: 40, p75: 0.31234 },
      { metric: 'TTFB', current: true, samples: 40, p75: 420 },
      { metric: 'TTFB', current: false, samples: 30, p75: 400 },
    ],
  ],
  [
    'AS "views"',
    [
      { route: '/tasks', views: 50, lcp: 1500.6, inp: 90, cls: 0.02 },
      { route: '/notes/[id]', views: 12, lcp: 3900, inp: 260.4, cls: 0.1456 },
      { route: '/settings', views: 3, lcp: null, inp: null, cls: null },
    ],
  ],
  [
    'AS "serverCalls"',
    [
      {
        method: 'GET',
        route: '/api/tasks',
        serverCalls: 200,
        clientCalls: 190,
        serverErrors: 2,
        clientErrors: 9,
        serverMedian: 40.4,
        serverP95: 120,
        clientMedian: 95,
        clientP95: 400,
      },
      {
        method: 'POST',
        route: '/api/stash/upload',
        serverCalls: 0,
        clientCalls: 10,
        serverErrors: 0,
        clientErrors: 1,
        serverMedian: null,
        serverP95: null,
        clientMedian: 800,
        clientP95: 2400.7,
      },
    ],
  ],
  [
    'AS "firstSeenAt"',
    [
      {
        release: 'nobrainy-00042',
        bucket: '2026-12-27',
        firstSeenAt: new Date('2026-12-27T08:00:00Z'),
      },
      {
        release: 'nobrainy-00041',
        bucket: '2026-12-23',
        firstSeenAt: new Date('2026-12-22T19:00:00Z'),
      },
    ],
  ],
  [
    'AS "bucket"',
    [
      { bucket: '2026-12-27', samples: 12, p75: 2300.2 },
      { bucket: '2026-12-29', samples: 5, p75: 1900 },
    ],
  ],
]

describe('GET /api/diagnostics/performance', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // 01:30 on 2026-12-29 in Asia/Kolkata.
    vi.setSystemTime(new Date('2026-12-28T20:00:00Z'))
    delete process.env.ADMIN_EMAILS
    session.mockReset().mockResolvedValue({ user: { id: OWNER.id } })
    db.answer(ANSWERS)
  })
  afterEach(() => vi.useRealTimers())

  it('rates each Core Web Vital at its 75th percentile against the previous period', async () => {
    const res = await get()
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.range).toBe('7d')
    expect(data.vitals).toEqual([
      { metric: 'LCP', p75: 2100, rating: 'good', samples: 40, previousP75: 2625, change: -20 },
      {
        metric: 'INP',
        p75: 350,
        rating: 'needs-improvement',
        samples: 22,
        previousP75: null,
        change: null,
      },
      { metric: 'CLS', p75: 0.312, rating: 'poor', samples: 40, previousP75: null, change: null },
      { metric: 'FCP', p75: null, rating: null, samples: 0, previousP75: null, change: null },
      { metric: 'TTFB', p75: 420, rating: 'good', samples: 40, previousP75: 400, change: 5 },
    ])
  })

  it('lists pages slowest first, with unmeasured pages last', async () => {
    const { data } = await (await get()).json()
    expect(data.pages).toEqual([
      { route: '/notes/[id]', views: 12, lcp: 3900, inp: 260, cls: 0.146 },
      { route: '/tasks', views: 50, lcp: 1501, inp: 90, cls: 0.02 },
      { route: '/settings', views: 3, lcp: null, inp: null, cls: null },
    ])
  })

  it('lists API routes slowest first, with server time beside browser time', async () => {
    const { data } = await (await get()).json()
    expect(data.apis).toEqual([
      {
        method: 'POST',
        route: '/api/stash/upload',
        calls: 10,
        errorRate: 10,
        serverMedian: null,
        serverP95: null,
        clientMedian: 800,
        clientP95: 2401,
      },
      {
        method: 'GET',
        route: '/api/tasks',
        calls: 200,
        errorRate: 1,
        serverMedian: 40,
        serverP95: 120,
        clientMedian: 95,
        clientP95: 400,
      },
    ])
  })

  it('gives a daily trend for the chosen metric, with a marker where a release first appears', async () => {
    const { data } = await (await get('?range=7d&metric=INP')).json()
    expect(data.trend.metric).toBe('INP')
    expect(data.trend.unit).toBe('day')
    expect(data.trend.points.map((point: { bucket: string }) => point.bucket)).toEqual([
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
      '2026-12-28',
      '2026-12-29',
    ])
    expect(data.trend.points[4]).toEqual({ bucket: '2026-12-27', samples: 12, p75: 2300 })
    expect(data.trend.points[5]).toEqual({ bucket: '2026-12-28', samples: 0, p75: null })
    expect(data.trend.releases).toEqual([
      { release: 'nobrainy-00042', bucket: '2026-12-27', firstSeenAt: '2026-12-27T08:00:00.000Z' },
    ])
    const trendQuery = db.queryRaw.mock.calls.find(
      (args) => db.sqlOf(args).includes('AS "bucket"') && !db.sqlOf(args).includes('"firstSeenAt"')
    )!
    expect(trendQuery.slice(1)).toContain('INP')
    expect(trendQuery.slice(1)).toContain('Asia/Kolkata')
  })

  it('uses hourly buckets in the user’s timezone for the last 24 hours', async () => {
    const { data } = await (await get('?range=24h')).json()
    expect(data.range).toBe('24h')
    expect(data.trend.unit).toBe('hour')
    const buckets = data.trend.points.map((point: { bucket: string }) => point.bucket)
    expect(buckets).toHaveLength(24)
    expect(buckets[0]).toBe('2026-12-28 02:00')
    expect(buckets[23]).toBe('2026-12-29 01:00')
  })

  it('refuses a range or metric it does not offer', async () => {
    expect((await get('?range=1y')).status).toBe(400)
    expect((await get('?metric=FPS')).status).toBe(400)
    expect(db.queryRaw).not.toHaveBeenCalled()
  })

  it('is for the administrator only', async () => {
    session.mockResolvedValue({ user: { id: GUEST.id } })
    expect((await get()).status).toBe(403)
    session.mockResolvedValue(null)
    expect((await get()).status).toBe(401)
    expect(db.queryRaw).not.toHaveBeenCalled()
  })

  it('lets in an account named in ADMIN_EMAILS', async () => {
    process.env.ADMIN_EMAILS = 'guest@example.com'
    session.mockResolvedValue({ user: { id: GUEST.id } })
    expect((await get()).status).toBe(200)
    session.mockResolvedValue({ user: { id: OWNER.id } })
    expect((await get()).status).toBe(403)
    delete process.env.ADMIN_EMAILS
  })
})
