// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { createDiagnosticsDb, GUEST, OWNER } from './diagnostics-db'

const db = createDiagnosticsDb()
vi.mock('@/lib/prisma', () => ({ prisma: db.prisma }))
const session = vi.fn()
vi.mock('@/lib/auth/options', () => ({ auth: () => session() }))

const BASE = 'https://nobrainy.com/api/diagnostics/crashes'
const req = (path = '', init: { method?: string; body?: unknown } = {}) =>
  new NextRequest(`${BASE}${path}`, {
    method: init.method ?? 'GET',
    ...(init.body !== undefined && {
      body: JSON.stringify(init.body),
      headers: { 'content-type': 'application/json' },
    }),
  })

const group = (overrides: Record<string, unknown>) => ({
  fingerprint: 'aaaaaaaaaaaaaaaa',
  message: 'x is undefined',
  source: 'client',
  kind: 'boundary',
  route: '/planner/[date]',
  count: 4,
  sessions: 2,
  firstSeenAt: new Date('2026-12-20T10:00:00Z'),
  lastSeenAt: new Date('2026-12-28T10:00:00Z'),
  release: 'nobrainy-00042',
  resolved: false,
  latestId: 'cr-1',
  ...overrides,
})

const GROUPS = [
  group({}),
  group({
    fingerprint: 'bbbbbbbbbbbbbbbb',
    message: 'db down',
    source: 'server',
    kind: 'console',
    route: '[tasks GET]',
    sessions: 0,
    resolved: true,
    latestId: 'cr-2',
  }),
  group({
    fingerprint: 'cccccccccccccccc',
    message: 'rejected',
    kind: 'rejection',
    latestId: 'cr-3',
  }),
]

const occurrence = {
  id: 'cr-1',
  fingerprint: 'aaaaaaaaaaaaaaaa',
  source: 'client',
  kind: 'boundary',
  message: 'x is undefined',
  stack: 'TypeError: x is undefined\n    at TaskList (app/page.js:1:1)',
  componentStack: '\n    at TaskList',
  route: '/planner/[date]',
  method: null,
  status: null,
  userAgent: 'TestBrowser/1.0',
  release: 'nobrainy-00042',
  sessionId: 's1',
  userId: 'u1',
  context: { breadcrumbs: [{ type: 'view', route: '/planner/[date]', at: 1 }] },
  resolvedAt: null,
  createdAt: new Date('2026-12-28T10:00:00Z'),
}

const routes = {
  list: () => import('@/app/api/diagnostics/crashes/route'),
  one: () => import('@/app/api/diagnostics/crashes/[id]/route'),
  exportAll: () => import('@/app/api/diagnostics/crashes/export/route'),
  access: () => import('@/app/api/diagnostics/access/route'),
}

describe('/api/diagnostics/crashes', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-28T20:00:00Z'))
    delete process.env.ADMIN_EMAILS
    session.mockReset().mockResolvedValue({ user: { id: OWNER.id } })
    db.answer([['GROUP BY "fingerprint"', GROUPS]])
    for (const fn of Object.values(db.crashReport)) fn.mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it('lists crash groups, newest first, with how many are open and resolved', async () => {
    const res = await (await routes.list()).GET(req())
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.range).toBe('7d')
    expect(data.open).toBe(2)
    expect(data.resolved).toBe(1)
    expect(data.groups.map((g: { fingerprint: string }) => g.fingerprint)).toEqual([
      'aaaaaaaaaaaaaaaa',
      'bbbbbbbbbbbbbbbb',
      'cccccccccccccccc',
    ])
    expect(data.groups[0]).toEqual({
      fingerprint: 'aaaaaaaaaaaaaaaa',
      message: 'x is undefined',
      source: 'client',
      kind: 'boundary',
      route: '/planner/[date]',
      count: 4,
      sessions: 2,
      firstSeenAt: '2026-12-20T10:00:00.000Z',
      lastSeenAt: '2026-12-28T10:00:00.000Z',
      release: 'nobrainy-00042',
      resolved: false,
      latestId: 'cr-1',
    })
  })

  it('filters by where the crash happened and by whether it is resolved', async () => {
    const { GET } = await routes.list()
    const ids = async (query: string) =>
      (await (await GET(req(query))).json()).data.groups.map(
        (g: { fingerprint: string }) => g.fingerprint[0]
      )
    expect(await ids('?source=server')).toEqual(['b'])
    expect(await ids('?source=client&state=open')).toEqual(['a', 'c'])
    expect(await ids('?state=resolved')).toEqual(['b'])
    expect((await GET(req('?source=nowhere'))).status).toBe(400)
    expect((await GET(req('?range=1y'))).status).toBe(400)
  })

  it('marks a group resolved, and reopens it', async () => {
    db.crashReport.updateMany.mockResolvedValue({ count: 4 })
    const { PATCH } = await routes.list()
    const resolve = await PATCH(
      req('', { method: 'PATCH', body: { fingerprint: 'aaaaaaaaaaaaaaaa', resolved: true } })
    )
    expect(resolve.status).toBe(200)
    expect((await resolve.json()).data).toEqual({ fingerprint: 'aaaaaaaaaaaaaaaa', resolved: true })
    expect(db.crashReport.updateMany).toHaveBeenLastCalledWith({
      where: { fingerprint: 'aaaaaaaaaaaaaaaa' },
      data: { resolvedAt: new Date('2026-12-28T20:00:00Z') },
    })

    await PATCH(
      req('', { method: 'PATCH', body: { fingerprint: 'aaaaaaaaaaaaaaaa', resolved: false } })
    )
    expect(db.crashReport.updateMany).toHaveBeenLastCalledWith({
      where: { fingerprint: 'aaaaaaaaaaaaaaaa' },
      data: { resolvedAt: null },
    })
  })

  it('answers 404 for a group that does not exist and 400 for a bad request', async () => {
    const { PATCH } = await routes.list()
    db.crashReport.updateMany.mockResolvedValue({ count: 0 })
    const missing = await PATCH(
      req('', { method: 'PATCH', body: { fingerprint: 'zz', resolved: true } })
    )
    expect(missing.status).toBe(404)
    const bad = await PATCH(req('', { method: 'PATCH', body: { resolved: 'yes' } }))
    expect(bad.status).toBe(400)
  })

  it('clears every report', async () => {
    db.crashReport.deleteMany.mockResolvedValue({ count: 17 })
    const res = await (await routes.list()).DELETE(req('', { method: 'DELETE' }))
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ deleted: 17 })
    expect(db.crashReport.deleteMany).toHaveBeenCalledWith({})
  })

  it('returns one occurrence in full, as it is stored', async () => {
    db.crashReport.findUnique.mockResolvedValue(occurrence)
    const res = await (
      await routes.one()
    ).GET(req('/cr-1'), {
      params: Promise.resolve({ id: 'cr-1' }),
    })
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({
      ...occurrence,
      createdAt: '2026-12-28T10:00:00.000Z',
    })
    expect(db.crashReport.findUnique).toHaveBeenCalledWith({ where: { id: 'cr-1' } })

    db.crashReport.findUnique.mockResolvedValue(null)
    const missing = await (
      await routes.one()
    ).GET(req('/nope'), {
      params: Promise.resolve({ id: 'nope' }),
    })
    expect(missing.status).toBe(404)
  })

  it('exports the period as one downloadable JSON file', async () => {
    db.crashReport.findMany.mockResolvedValue([occurrence])
    const res = await (await routes.exportAll()).GET(req('/export?range=30d'))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toMatch(/application\/json/)
    expect(res.headers.get('content-disposition')).toBe(
      'attachment; filename="nobrainy-crash-reports-2026-12-29.json"'
    )
    const body = JSON.parse(await res.text())
    expect(body).toMatchObject({ range: '30d', count: 1, truncated: false })
    expect(body.exportedAt).toBe('2026-12-28T20:00:00.000Z')
    expect(body.reports[0]).toMatchObject({ id: 'cr-1', stack: occurrence.stack })
    const args = db.crashReport.findMany.mock.calls[0][0]
    expect(args.orderBy).toEqual({ createdAt: 'desc' })
    expect(args.where.createdAt.gte).toEqual(new Date('2026-11-29T18:30:00.000Z'))
    expect(args.take).toBe(5001)
  })

  it('exports every stored report of one group as its dump', async () => {
    db.crashReport.findMany.mockResolvedValue([occurrence, { ...occurrence, id: 'cr-0' }])
    const res = await (await routes.exportAll()).GET(req('/export?fingerprint=aaaaaaaaaaaaaaaa'))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-disposition')).toBe(
      'attachment; filename="nobrainy-crash-aaaaaaaaaaaaaaaa-2026-12-29.json"'
    )
    const body = JSON.parse(await res.text())
    expect(body).toMatchObject({ fingerprint: 'aaaaaaaaaaaaaaaa', count: 2, truncated: false })
    expect(body.reports.map((report: { id: string }) => report.id)).toEqual(['cr-1', 'cr-0'])
    expect(db.crashReport.findMany.mock.calls[0][0].where).toEqual({
      fingerprint: 'aaaaaaaaaaaaaaaa',
    })
    const bad = await (await routes.exportAll()).GET(req('/export?fingerprint=..%2F..%2Fetc'))
    expect(bad.status).toBe(400)
  })

  it('is for the administrator only, on every route', async () => {
    const context = { params: Promise.resolve({ id: 'cr-1' }) }
    const calls = async () => [
      await (await routes.list()).GET(req()),
      await (
        await routes.list()
      ).PATCH(req('', { method: 'PATCH', body: { fingerprint: 'a', resolved: true } })),
      await (await routes.list()).DELETE(req('', { method: 'DELETE' })),
      await (await routes.one()).GET(req('/cr-1'), context),
      await (await routes.exportAll()).GET(req('/export')),
    ]
    session.mockResolvedValue({ user: { id: GUEST.id } })
    expect((await calls()).map((res) => res.status)).toEqual([403, 403, 403, 403, 403])
    session.mockResolvedValue(null)
    expect((await calls()).map((res) => res.status)).toEqual([401, 401, 401, 401, 401])
    expect(db.queryRaw).not.toHaveBeenCalled()
    expect(db.crashReport.updateMany).not.toHaveBeenCalled()
    expect(db.crashReport.deleteMany).not.toHaveBeenCalled()
  })
})

describe('GET /api/diagnostics/access', () => {
  beforeEach(() => {
    delete process.env.ADMIN_EMAILS
    for (const fn of Object.values(db.crashReport)) fn.mockReset()
    db.crashReport.groupBy.mockResolvedValue([{ fingerprint: 'a' }, { fingerprint: 'c' }])
  })

  it('tells the administrator they have access and how many crash groups are open', async () => {
    session.mockReset().mockResolvedValue({ user: { id: OWNER.id } })
    const res = await (
      await routes.access()
    ).GET(new NextRequest('https://nobrainy.com/api/diagnostics/access'))
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ admin: true, openCrashGroups: 2 })
  })

  it('tells anyone else they do not, without an error', async () => {
    session.mockReset().mockResolvedValue({ user: { id: GUEST.id } })
    const res = await (
      await routes.access()
    ).GET(new NextRequest('https://nobrainy.com/api/diagnostics/access'))
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ admin: false })
    expect(db.crashReport.groupBy).not.toHaveBeenCalled()
  })

  it('requires a signed-in session', async () => {
    session.mockReset().mockResolvedValue(null)
    const res = await (
      await routes.access()
    ).GET(new NextRequest('https://nobrainy.com/api/diagnostics/access'))
    expect(res.status).toBe(401)
  })
})
