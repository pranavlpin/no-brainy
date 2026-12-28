// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { CLAUDE_CALLBACK, createOAuthDb, TEST_USER } from './oauth-db'

const db = createOAuthDb()
const queryRaw = vi.fn()
vi.mock('@/lib/prisma', () => ({
  prisma: { ...db, $queryRaw: (...args: unknown[]) => queryRaw(...args) },
}))
const session = vi.fn()
vi.mock('@/lib/auth/options', () => ({ auth: () => session() }))

const ids = { claude: '', chatgpt: '', theirs: '' }

/** What each aggregate query answers, keyed by a fragment of its SQL. */
let answers: Record<string, unknown[]> = {}
const sqlOf = (call: unknown[]) => (call[0] as readonly string[]).join('?')

const get = async (query = '') => {
  const { GET } = await import('@/app/api/settings/mcp-usage/route')
  return GET(new NextRequest(`https://nobrainy.com/api/settings/mcp-usage${query}`))
}

const call = (data: Record<string, unknown>) =>
  db.mcpToolCall.create({
    data: { userId: 'u1', tool: 'get_today', ok: true, errorKind: null, durationMs: 50, ...data },
  })

describe('GET /api/settings/mcp-usage', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // 01:30 on 2026-12-29 in Asia/Kolkata.
    vi.setSystemTime(new Date('2026-12-28T20:00:00Z'))
    db.reset()
    session.mockReset().mockResolvedValue({ user: { id: TEST_USER.id } })
    await db.user.create({ data: { ...TEST_USER } })
    await db.user.create({ data: { ...TEST_USER, id: 'u2', email: 'other@example.com' } })
    const claude = await db.oAuthClient.create({
      data: { name: 'Claude', redirectUris: [CLAUDE_CALLBACK] },
    })
    const chatgpt = await db.oAuthClient.create({
      data: { name: 'ChatGPT', redirectUris: [CLAUDE_CALLBACK] },
    })
    const grant = async (clientId: unknown, userId = 'u1') =>
      (
        await db.oAuthGrant.create({
          data: { userId, clientId, scope: 'nobrainy:read nobrainy:write', revokedAt: null },
        })
      ).id as string
    ids.claude = await grant(claude.id)
    ids.chatgpt = await grant(chatgpt.id)
    ids.theirs = await grant(claude.id, 'u2')

    answers = {
      'AS "current"': [
        { current: true, calls: 120, failures: 6, medianMs: 180.4, p95Ms: 949.6 },
        { current: false, calls: 100, failures: 10, medianMs: 200, p95Ms: 1000 },
      ],
      'AS "date"': [
        { date: '2026-12-29', calls: 20, failures: 1 },
        { date: '2026-12-25', calls: 100, failures: 5 },
      ],
      'GROUP BY "tool"': [
        { tool: 'get_today', calls: 30, failures: 0, medianMs: 90.2 },
        { tool: 'add_expense', calls: 80, failures: 6, medianMs: 210 },
        { tool: 'add_task', calls: 10, failures: 0, medianMs: 150 },
      ],
      'GROUP BY "grantId"': [
        {
          grantId: ids.chatgpt,
          calls: 20,
          failures: 0,
          lastCallAt: new Date('2026-12-27T10:00:00Z'),
        },
        {
          grantId: ids.claude,
          calls: 100,
          failures: 6,
          lastCallAt: new Date('2026-12-28T19:58:00Z'),
        },
      ],
    }
    queryRaw.mockReset().mockImplementation(async (...args: unknown[]) => {
      const sql = sqlOf(args)
      const key = Object.keys(answers).find((fragment) => sql.includes(fragment))
      if (!key) throw new Error(`unexpected query: ${sql}`)
      return answers[key]
    })
  })
  afterEach(() => vi.useRealTimers())

  it('covers the last 30 days by default, one entry per day in the user’s timezone', async () => {
    const res = await get()
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.days).toBe(30)
    expect(data.byDay).toHaveLength(30)
    expect(data.byDay[0]).toEqual({ date: '2026-11-30', calls: 0, failures: 0 })
    expect(data.byDay[29]).toEqual({ date: '2026-12-29', calls: 20, failures: 1 })
    expect(data.byDay[25]).toEqual({ date: '2026-12-25', calls: 100, failures: 5 })
  })

  it('reports totals, the previous period, and the change between them', async () => {
    const { data } = await (await get('?days=7')).json()
    expect(data.days).toBe(7)
    expect(data.byDay).toHaveLength(7)
    expect(data.totals).toEqual({
      calls: 120,
      failures: 6,
      successRate: 95,
      medianMs: 180,
      p95Ms: 950,
    })
    expect(data.previous).toMatchObject({ calls: 100, failures: 10, successRate: 90 })
    expect(data.change).toEqual({ calls: 20, successRate: 5, medianMs: -10, p95Ms: -5 })
  })

  it('ranks tools by use and names each connection', async () => {
    const { data } = await (await get()).json()
    expect(data.byTool).toEqual([
      { tool: 'add_expense', calls: 80, failures: 6, medianMs: 210 },
      { tool: 'get_today', calls: 30, failures: 0, medianMs: 90 },
      { tool: 'add_task', calls: 10, failures: 0, medianMs: 150 },
    ])
    expect(data.byConnection).toEqual([
      {
        id: ids.claude,
        clientName: 'Claude',
        calls: 100,
        failures: 6,
        lastCallAt: '2026-12-28T19:58:00.000Z',
      },
      {
        id: ids.chatgpt,
        clientName: 'ChatGPT',
        calls: 20,
        failures: 0,
        lastCallAt: '2026-12-27T10:00:00.000Z',
      },
    ])
  })

  it('lists the most recent calls in the period, newest first, for the signed-in user only', async () => {
    await call({
      id: 'c-old',
      grantId: ids.claude,
      createdAt: new Date('2026-10-01T00:00:00Z'),
    })
    await call({
      id: 'c-1',
      grantId: ids.claude,
      tool: 'add_expense',
      ok: false,
      errorKind: 'refused',
      durationMs: 31,
      createdAt: new Date('2026-12-28T19:00:00Z'),
    })
    await call({ id: 'c-2', grantId: ids.chatgpt, createdAt: new Date('2026-12-28T19:30:00Z') })
    await call({
      id: 'c-theirs',
      userId: 'u2',
      grantId: ids.theirs,
      createdAt: new Date('2026-12-28T19:40:00Z'),
    })
    const { data } = await (await get()).json()
    expect(data.recent).toEqual([
      {
        id: 'c-2',
        at: '2026-12-28T19:30:00.000Z',
        connectionId: ids.chatgpt,
        clientName: 'ChatGPT',
        tool: 'get_today',
        ok: true,
        errorKind: null,
        durationMs: 50,
      },
      {
        id: 'c-1',
        at: '2026-12-28T19:00:00.000Z',
        connectionId: ids.claude,
        clientName: 'Claude',
        tool: 'add_expense',
        ok: false,
        errorKind: 'refused',
        durationMs: 31,
      },
    ])
  })

  it('returns at most 50 recent calls', async () => {
    for (let index = 0; index < 55; index += 1) {
      await call({
        id: `c-${index}`,
        grantId: ids.claude,
        createdAt: new Date(Date.parse('2026-12-28T10:00:00Z') + index * 1000),
      })
    }
    const { data } = await (await get()).json()
    expect(data.recent).toHaveLength(50)
    expect(data.recent[0].id).toBe('c-54')
  })

  it('binds every aggregate to the signed-in user and buckets days in their timezone', async () => {
    await get()
    expect(queryRaw).toHaveBeenCalledTimes(4)
    for (const args of queryRaw.mock.calls) {
      expect(args.slice(1)).toContain('u1')
      expect(args.slice(1)).not.toContain('u2')
    }
    const byDay = queryRaw.mock.calls.find((args) => sqlOf(args).includes('AS "date"'))!
    expect(byDay.slice(1)).toContain('Asia/Kolkata')
  })

  it('answers with zeros and nothing to compare when there are no calls', async () => {
    answers = {
      'AS "current"': [],
      'AS "date"': [],
      'GROUP BY "tool"': [],
      'GROUP BY "grantId"': [],
    }
    const { data } = await (await get()).json()
    expect(data.totals).toEqual({
      calls: 0,
      failures: 0,
      successRate: null,
      medianMs: null,
      p95Ms: null,
    })
    expect(data.change).toEqual({ calls: null, successRate: null, medianMs: null, p95Ms: null })
    expect(data.byDay.every((day: { calls: number }) => day.calls === 0)).toBe(true)
    expect(data.byTool).toEqual([])
    expect(data.byConnection).toEqual([])
    expect(data.recent).toEqual([])
  })

  it('refuses a range it does not offer', async () => {
    const res = await get('?days=14')
    expect(res.status).toBe(400)
    expect(queryRaw).not.toHaveBeenCalled()
  })

  it('requires a signed-in session', async () => {
    session.mockResolvedValue(null)
    const res = await get()
    expect(res.status).toBe(401)
    expect(queryRaw).not.toHaveBeenCalled()
  })
})
