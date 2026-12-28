// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { CLAUDE_CALLBACK, createOAuthDb, TEST_USER } from './oauth-db'

const db = createOAuthDb()
vi.mock('@/lib/prisma', () => ({ prisma: db }))
const session = vi.fn()
vi.mock('@/lib/auth/options', () => ({ auth: () => session() }))

const SCOPE = 'nobrainy:read nobrainy:write'
const ids = { mine: '', readOnly: '', revoked: '', dead: '', theirs: '' }
let myToken = ''

const request = (path: string, method = 'GET') =>
  new NextRequest(`https://nobrainy.com${path}`, { method })

describe('/api/settings/mcp-connections', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-28T06:00:00Z'))
    process.env.NEXTAUTH_URL = 'https://nobrainy.com'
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
    const { issueTokenPair } = await import('@/lib/oauth/tokens')
    const grant = async (data: Record<string, unknown>, live = true) => {
      const row = await db.oAuthGrant.create({
        data: { userId: TEST_USER.id, clientId: claude.id, scope: SCOPE, revokedAt: null, ...data },
      })
      const pair = live ? await issueTokenPair(row.id as string, row.scope as string) : null
      return { id: row.id as string, token: pair?.access_token ?? '' }
    }
    const mine = await grant({ createdAt: new Date('2026-12-20T00:00:00Z') })
    ids.mine = mine.id
    myToken = mine.token
    ids.readOnly = (
      await grant({
        clientId: chatgpt.id,
        scope: 'nobrainy:read',
        createdAt: new Date('2026-12-25T00:00:00Z'),
      })
    ).id
    ids.revoked = (await grant({ revokedAt: new Date('2026-12-21T00:00:00Z') })).id
    ids.dead = (await grant({}, false)).id
    ids.theirs = (await grant({ userId: 'u2' })).id
  })
  afterEach(() => vi.useRealTimers())

  it('lists the connector address and only the signed-in user’s usable connections, newest first', async () => {
    const { GET } = await import('@/app/api/settings/mcp-connections/route')
    const res = await GET(request('/api/settings/mcp-connections'))
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.url).toBe('https://nobrainy.com/api/mcp')
    const usable = data.connections.filter((c: { status: string }) => c.status !== 'disconnected')
    expect(usable.map((c: { id: string }) => c.id)).toEqual([ids.readOnly, ids.mine])
    expect(data.connections[0]).toMatchObject({ clientName: 'ChatGPT', canWrite: false })
    expect(data.connections[1]).toMatchObject({
      clientName: 'Claude',
      canWrite: true,
      createdAt: '2026-12-20T00:00:00.000Z',
    })
    expect(JSON.stringify(data)).not.toContain('tokenHash')
  })

  it('gives each connection a status and its call count for the last 30 days', async () => {
    await db.oAuthGrant.update({
      where: { id: ids.mine },
      data: { lastUsedAt: new Date('2026-12-28T05:58:00Z') },
    })
    const call = (grantId: string, createdAt: string, userId = TEST_USER.id) =>
      db.mcpToolCall.create({
        data: {
          userId,
          grantId,
          tool: 'get_today',
          ok: true,
          errorKind: null,
          durationMs: 20,
          createdAt: new Date(createdAt),
        },
      })
    await call(ids.mine, '2026-12-28T05:58:00Z')
    await call(ids.mine, '2026-12-10T00:00:00Z')
    await call(ids.mine, '2026-11-01T00:00:00Z')
    await call(ids.theirs, '2026-12-28T05:00:00Z', 'u2')

    const { GET } = await import('@/app/api/settings/mcp-connections/route')
    const { data } = await (await GET(request('/api/settings/mcp-connections'))).json()
    const byId = (id: string) => data.connections.find((c: { id: string }) => c.id === id)
    expect(byId(ids.mine)).toMatchObject({
      status: 'active',
      calls30d: 2,
      revokedAt: null,
      disconnectedAt: null,
    })
    expect(byId(ids.readOnly)).toMatchObject({ status: 'never_used', calls30d: 0 })
  })

  it('lists an app disconnected in the last 30 days as disconnected, after the usable ones', async () => {
    const claudeId = db.rows.oAuthGrant.find((g) => g.id === ids.mine)!.clientId
    const grant = async (data: Record<string, unknown>) =>
      (
        await db.oAuthGrant.create({
          data: {
            userId: TEST_USER.id,
            clientId: claudeId,
            scope: SCOPE,
            revokedAt: null,
            ...data,
          },
        })
      ).id as string
    const expired = (grantId: string, expiresAt: string) =>
      db.oAuthToken.create({
        data: {
          grantId,
          kind: 'refresh',
          tokenHash: `hash-${grantId}`,
          expiresAt: new Date(expiresAt),
        },
      })
    const longRevoked = await grant({ revokedAt: new Date('2026-11-01T00:00:00Z') })
    const lapsed = await grant({})
    await expired(lapsed, '2026-12-26T00:00:00Z')
    const longLapsed = await grant({})
    await expired(longLapsed, '2026-11-01T00:00:00Z')

    const { GET } = await import('@/app/api/settings/mcp-connections/route')
    const { data } = await (await GET(request('/api/settings/mcp-connections'))).json()
    expect(data.connections.map((c: { id: string }) => c.id)).toEqual([
      ids.readOnly,
      ids.mine,
      lapsed,
      ids.revoked,
    ])
    expect(data.connections[2]).toMatchObject({
      status: 'disconnected',
      revokedAt: null,
      disconnectedAt: '2026-12-26T00:00:00.000Z',
    })
    expect(data.connections[3]).toMatchObject({
      status: 'disconnected',
      revokedAt: '2026-12-21T00:00:00.000Z',
      disconnectedAt: '2026-12-21T00:00:00.000Z',
    })
    const listed = JSON.stringify(data)
    for (const hidden of [longRevoked, longLapsed, ids.dead, ids.theirs]) {
      expect(listed).not.toContain(`"${hidden}"`)
    }
  })

  it('requires a signed-in session', async () => {
    session.mockResolvedValue(null)
    const list = await import('@/app/api/settings/mcp-connections/route')
    const item = await import('@/app/api/settings/mcp-connections/[id]/route')
    expect((await list.GET(request('/api/settings/mcp-connections'))).status).toBe(401)
    const res = await item.DELETE(request(`/api/settings/mcp-connections/${ids.mine}`, 'DELETE'))
    expect(res.status).toBe(401)
  })

  it('revoking marks the connection revoked, removes its tokens, and stops its access', async () => {
    const { verifyAccessToken } = await import('@/lib/oauth/tokens')
    expect(await verifyAccessToken(myToken)).not.toBeNull()
    const { DELETE } = await import('@/app/api/settings/mcp-connections/[id]/route')
    const res = await DELETE(request(`/api/settings/mcp-connections/${ids.mine}`, 'DELETE'))
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ id: ids.mine })
    const row = db.rows.oAuthGrant.find((g) => g.id === ids.mine)!
    expect(row.revokedAt).toBeInstanceOf(Date)
    expect(db.rows.oAuthToken.filter((t) => t.grantId === ids.mine)).toHaveLength(0)
    expect(await verifyAccessToken(myToken)).toBeNull()
  })

  it('answers 404 for someone else’s connection and leaves it alone', async () => {
    const { DELETE } = await import('@/app/api/settings/mcp-connections/[id]/route')
    const res = await DELETE(request(`/api/settings/mcp-connections/${ids.theirs}`, 'DELETE'))
    expect(res.status).toBe(404)
    const row = db.rows.oAuthGrant.find((g) => g.id === ids.theirs)!
    expect(row.revokedAt ?? null).toBeNull()
    expect(db.rows.oAuthToken.filter((t) => t.grantId === ids.theirs)).toHaveLength(2)
  })
})
