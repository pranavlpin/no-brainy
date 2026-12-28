// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const perfCreateMany = vi.fn()
const perfDeleteMany = vi.fn()
const crashCreate = vi.fn()
const crashFindFirst = vi.fn()
const crashDeleteMany = vi.fn()
vi.mock('@/lib/prisma', () => ({
  prisma: {
    perfSample: {
      createMany: (a: unknown) => perfCreateMany(a),
      deleteMany: (a: unknown) => perfDeleteMany(a),
    },
    crashReport: {
      create: (a: unknown) => crashCreate(a),
      findFirst: (a: unknown) => crashFindFirst(a),
      deleteMany: (a: unknown) => crashDeleteMany(a),
    },
  },
}))
const session = vi.fn()
vi.mock('@/lib/auth/options', () => ({ auth: () => session() }))

const ORIGIN = 'https://nobrainy.com'
let sessionCounter = 0

function request(body: unknown, headers: Record<string, string> = { origin: ORIGIN }) {
  return new NextRequest(`${ORIGIN}/api/diagnostics/ingest`, {
    method: 'POST',
    headers: { 'user-agent': 'TestBrowser/1.0', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

const batch = (events: unknown[], extra: Record<string, unknown> = {}) => ({
  sessionId: `session-${(sessionCounter += 1)}`,
  viewport: { width: 1280, height: 720 },
  events,
  ...extra,
})

const post = async (req: NextRequest) =>
  (await import('@/app/api/diagnostics/ingest/route')).POST(req)

describe('POST /api/diagnostics/ingest', () => {
  beforeEach(() => {
    process.env.NEXTAUTH_URL = ORIGIN
    perfCreateMany.mockReset().mockResolvedValue({ count: 0 })
    perfDeleteMany.mockReset().mockResolvedValue({ count: 0 })
    crashCreate.mockReset().mockResolvedValue({})
    crashFindFirst.mockReset().mockResolvedValue(null)
    crashDeleteMany.mockReset().mockResolvedValue({ count: 0 })
    session.mockReset().mockResolvedValue(null)
  })

  it('stores a batch of samples from a signed-out browser', async () => {
    const body = batch([
      { type: 'vital', name: 'LCP', value: 1834.2, route: '/login' },
      { type: 'view', route: '/login' },
      { type: 'api', method: 'post', route: '/api/auth/callback/credentials', status: 401, ms: 91 },
    ])
    const res = await post(request(body))
    expect(res.status).toBe(204)
    expect(perfCreateMany).toHaveBeenCalledTimes(1)
    expect(perfCreateMany.mock.calls[0][0].data).toEqual([
      expect.objectContaining({
        kind: 'web_vital',
        name: 'LCP',
        route: '/login',
        value: 1834.2,
        userId: null,
        sessionId: body.sessionId,
        release: 'dev',
      }),
      expect.objectContaining({ kind: 'page_view', name: 'view', route: '/login', value: 0 }),
      expect.objectContaining({
        kind: 'api_client',
        name: 'POST',
        route: '/api/auth/callback/credentials',
        value: 91,
        status: 401,
      }),
    ])
  })

  it('attaches the signed-in user', async () => {
    session.mockResolvedValue({ user: { id: 'u1' } })
    await post(request(batch([{ type: 'vital', name: 'INP', value: 120, route: '/' }])))
    expect(perfCreateMany.mock.calls[0][0].data[0]).toMatchObject({ userId: 'u1', name: 'INP' })
  })

  it('reduces paths to patterns again on the way in, and drops unknown metrics', async () => {
    await post(
      request(
        batch([
          { type: 'vital', name: 'LCP', value: 900, route: '/notes/cmy7x2k9d0001abcd1234efgh?x=1' },
          { type: 'vital', name: 'made-up', value: 1, route: '/' },
          { type: 'nonsense' },
        ])
      )
    )
    const { data } = perfCreateMany.mock.calls[0][0]
    expect(data).toHaveLength(1)
    expect(data[0].route).toBe('/notes/[id]')
  })

  it('stores a crash with capped text, a fingerprint, the browser, and its breadcrumbs', async () => {
    const crumbs = Array.from({ length: 30 }, (_, index) => ({
      type: 'api',
      route: `/api/tasks/${index}`,
      status: 200,
      at: 1_800_000_000_000 + index,
    }))
    const res = await post(
      request(
        batch([
          {
            type: 'crash',
            kind: 'boundary',
            message: 'm'.repeat(2000),
            stack: `TypeError: x\n    at TaskList (app/page.js:1:1)\n${'s'.repeat(20000)}`,
            componentStack: 'c'.repeat(9000),
            route: '/planner/2026-12-28',
            breadcrumbs: crumbs,
          },
        ])
      )
    )
    expect(res.status).toBe(204)
    expect(crashCreate).toHaveBeenCalledTimes(1)
    const { data } = crashCreate.mock.calls[0][0]
    expect(data).toMatchObject({
      source: 'client',
      kind: 'boundary',
      route: '/planner/[date]',
      userAgent: 'TestBrowser/1.0',
      release: 'dev',
    })
    expect(data.message).toHaveLength(500)
    expect(data.stack).toHaveLength(8000)
    expect(data.componentStack.length).toBeLessThanOrEqual(4000)
    expect(data.fingerprint).toMatch(/^[0-9a-f]{16}$/)
    expect(data.context.breadcrumbs).toHaveLength(20)
    expect(data.context.viewport).toEqual({ width: 1280, height: 720 })
  })

  it('refuses a post from another site, or with no origin, and stores nothing', async () => {
    const body = batch([{ type: 'vital', name: 'LCP', value: 1, route: '/' }])
    expect((await post(request(body, { origin: 'https://evil.example' }))).status).toBe(403)
    expect((await post(request(body, {}))).status).toBe(403)
    expect(perfCreateMany).not.toHaveBeenCalled()
  })

  it('refuses a batch with too many events and a body that is too large', async () => {
    const many = Array.from({ length: 101 }, () => ({ type: 'view', route: '/' }))
    expect((await post(request(batch(many)))).status).toBe(413)
    const huge = batch([
      { type: 'crash', kind: 'error', message: 'x', stack: 'y'.repeat(200_000), route: '/' },
    ])
    expect((await post(request(huge))).status).toBe(413)
    expect(perfCreateMany).not.toHaveBeenCalled()
    expect(crashCreate).not.toHaveBeenCalled()
  })

  it('refuses a body that is not a batch', async () => {
    expect((await post(request('not json'))).status).toBe(400)
    expect((await post(request({ events: 'nope' }))).status).toBe(400)
    expect((await post(request([1, 2, 3]))).status).toBe(400)
  })

  it('limits how fast one client can post', async () => {
    const sessionId = 'flooder'
    const statuses: number[] = []
    for (let index = 0; index < 70; index += 1) {
      const res = await post(
        request(
          { sessionId, events: [{ type: 'view', route: '/' }] },
          {
            origin: ORIGIN,
            'x-forwarded-for': '203.0.113.9',
          }
        )
      )
      statuses.push(res.status)
    }
    expect(statuses.slice(0, 60).every((status) => status === 204)).toBe(true)
    expect(statuses.slice(60).every((status) => status === 429)).toBe(true)
  })

  it('answers normally even when nothing can be stored', async () => {
    perfCreateMany.mockRejectedValue(new Error('db down'))
    crashCreate.mockRejectedValue(new Error('db down'))
    const res = await post(
      request(
        batch([
          { type: 'view', route: '/' },
          { type: 'crash', kind: 'error', message: 'boom', stack: '', route: '/' },
        ])
      )
    )
    expect(res.status).toBe(204)
  })
})
