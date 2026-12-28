// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { createOAuthDb, TEST_USER } from './oauth-db'
import { connect, mcpRequest, rpc } from './mcp-client'

const db = createOAuthDb()
const task = { create: vi.fn(), findMany: vi.fn(), count: vi.fn() }
vi.mock('@/lib/prisma', () => ({ prisma: { ...db, task } }))
const session = vi.fn()
vi.mock('@/lib/auth/options', () => ({ auth: () => session() }))

const METADATA = 'https://nobrainy.com/.well-known/oauth-protected-resource'
const INIT = {
  protocolVersion: '2025-06-18',
  capabilities: {},
  clientInfo: { name: 'vitest', version: '1.0.0' },
}

describe('POST /api/mcp', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-28T06:00:00Z'))
    process.env.NEXTAUTH_URL = 'https://nobrainy.com'
    db.reset()
    session.mockReset().mockResolvedValue(null)
    task.create.mockReset()
    task.findMany.mockReset().mockResolvedValue([])
    task.count.mockReset().mockResolvedValue(0)
  })
  afterEach(() => vi.useRealTimers())

  it('answers 401 with the resource metadata pointer when there is no token', async () => {
    const { POST } = await import('@/app/api/mcp/route')
    const { res, body } = await rpc(POST, undefined, 'initialize', INIT)
    expect(res.status).toBe(401)
    const challenge = res.headers.get('www-authenticate')!
    expect(challenge).toMatch(/^Bearer /)
    expect(challenge).toContain(`resource_metadata="${METADATA}"`)
    expect(challenge).toContain('scope="nobrainy:read nobrainy:write"')
    expect(challenge).not.toContain('invalid_token')
    expect(body.error.message).toMatch(/sign in|authentication/i)
  })

  it('answers 401 invalid_token for an unknown, expired, or revoked token', async () => {
    const { POST } = await import('@/app/api/mcp/route')
    const unknown = await rpc(POST, 'nb_at_not-a-real-token', 'tools/list')
    expect(unknown.res.status).toBe(401)
    expect(unknown.res.headers.get('www-authenticate')).toContain('error="invalid_token"')

    const { token, grantId } = await connect(db)
    expect((await rpc(POST, token, 'tools/list')).res.status).toBe(200)

    const { revokeGrant } = await import('@/lib/oauth/tokens')
    await revokeGrant(grantId)
    expect((await rpc(POST, token, 'tools/list')).res.status).toBe(401)

    db.reset()
    const fresh = await connect(db)
    vi.setSystemTime(new Date(Date.now() + 3601 * 1000))
    expect((await rpc(POST, fresh.token, 'tools/list')).res.status).toBe(401)
  })

  it('never accepts the session cookie in place of a token', async () => {
    await db.user.create({ data: { ...TEST_USER } })
    session.mockResolvedValue({ user: { id: TEST_USER.id } })
    const { POST } = await import('@/app/api/mcp/route')
    const { res } = await rpc(POST, undefined, 'tools/list')
    expect(res.status).toBe(401)
    expect(session).not.toHaveBeenCalled()
  })

  it('answers 405 to GET and DELETE, and a CORS preflight to OPTIONS', async () => {
    const route = await import('@/app/api/mcp/route')
    const get = await route.GET()
    expect(get.status).toBe(405)
    expect(get.headers.get('allow')).toBe('POST')
    expect((await route.DELETE()).status).toBe(405)
    const options = route.OPTIONS()
    expect(options.status).toBe(204)
    expect(options.headers.get('access-control-allow-origin')).toBe('*')
    expect(options.headers.get('access-control-allow-headers')).toMatch(/authorization/i)
  })

  it('initializes with server info, tool capability, and usage instructions', async () => {
    const { POST } = await import('@/app/api/mcp/route')
    const { token } = await connect(db)
    const { res, body } = await rpc(POST, token, 'initialize', INIT)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('application/json')
    expect(body.result.serverInfo.name).toBe('nobrainy')
    expect(body.result.capabilities.tools).toBeDefined()
    expect(body.result.instructions).toContain('YYYY-MM-DD')
    expect(body.result.instructions).toContain('get_today')
    expect(body.result.instructions).toContain('filed under Unknown')
    expect(body.result.instructions).not.toMatch(/NoBrainy picks/)
  })

  it('lists the 24 tools with schemas and read or write annotations', async () => {
    const { POST } = await import('@/app/api/mcp/route')
    const { token } = await connect(db)
    const { res, body } = await rpc(POST, token, 'tools/list')
    expect(res.status).toBe(200)
    const tools: any[] = body.result.tools
    expect(tools).toHaveLength(24)
    for (const tool of tools) {
      expect(tool.description.length).toBeGreaterThan(30)
      expect(tool.inputSchema.type).toBe('object')
      expect(typeof tool.annotations.readOnlyHint).toBe('boolean')
      expect(tool.annotations.openWorldHint).toBe(false)
    }
    const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]))
    expect(byName.get_today.annotations.readOnlyHint).toBe(true)
    expect(byName.create_task.annotations.readOnlyHint).toBe(false)
    expect(byName.create_task.annotations.destructiveHint).toBe(false)
    expect(byName.create_task.inputSchema.required).toContain('title')
    expect(byName.update_note.annotations.destructiveHint).toBe(true)
  })

  it('accepts the initialized notification', async () => {
    const { POST } = await import('@/app/api/mcp/route')
    const { token } = await connect(db)
    const res = await POST(
      mcpRequest({ jsonrpc: '2.0', method: 'notifications/initialized' }, token)
    )
    expect(res.status).toBe(202)
  })

  it('answers 403 insufficient_scope when a read-only token calls a write tool', async () => {
    const { POST } = await import('@/app/api/mcp/route')
    const { token } = await connect(db, 'nobrainy:read')
    const write = await rpc(POST, token, 'tools/call', {
      name: 'create_task',
      arguments: { title: 'Nope' },
    })
    expect(write.res.status).toBe(403)
    const challenge = write.res.headers.get('www-authenticate')!
    expect(challenge).toContain('error="insufficient_scope"')
    expect(challenge).toContain('scope="nobrainy:read nobrainy:write"')
    expect(challenge).toContain(`resource_metadata="${METADATA}"`)
    expect(task.create).not.toHaveBeenCalled()

    const read = await rpc(POST, token, 'tools/call', { name: 'list_tasks', arguments: {} })
    expect(read.res.status).toBe(200)
    expect(read.body.result.isError).toBeFalsy()
  })

  it('answers 400 to a body that is not JSON', async () => {
    const { POST } = await import('@/app/api/mcp/route')
    const { token } = await connect(db)
    const res = await POST(
      new NextRequest('https://nobrainy.com/api/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          authorization: `Bearer ${token}`,
        },
        body: '{not json',
      })
    )
    expect(res.status).toBe(400)
  })
})
