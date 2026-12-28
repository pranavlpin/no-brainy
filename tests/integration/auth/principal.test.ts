// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '@/lib/types/auth'

const session = vi.fn()
vi.mock('@/lib/auth/options', () => ({ auth: () => session() }))
const user = { findUnique: vi.fn() }
vi.mock('@/lib/prisma', () => ({ prisma: { user } }))

const principal: AuthUser = {
  id: 'mcp-user',
  email: 'mcp@example.com',
  name: 'Via MCP',
  avatarUrl: null,
  provider: 'email',
  timezone: 'Asia/Kolkata',
  preferences: {},
  createdAt: '2026-01-01T00:00:00.000Z',
  lastActiveAt: '2026-01-01T00:00:00.000Z',
}

const cookieRow = {
  id: 'cookie-user',
  email: 'cookie@example.com',
  name: 'Via cookie',
  avatarUrl: null,
  provider: 'email',
  timezone: 'UTC',
  preferences: {},
  createdAt: new Date('2026-01-01T00:00:00Z'),
  lastActiveAt: new Date('2026-01-01T00:00:00Z'),
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 5))

describe('getAuthUser with an MCP principal', () => {
  beforeEach(() => {
    session.mockReset().mockResolvedValue(null)
    user.findUnique.mockReset().mockResolvedValue(null)
  })

  it('returns the principal inside runAsUser without reading the session', async () => {
    const { runAsUser } = await import('@/lib/auth/principal')
    const { getAuthUser } = await import('@/lib/auth/middleware')
    const seen = await runAsUser(principal, () => getAuthUser())
    expect(seen).toEqual(principal)
    expect(session).not.toHaveBeenCalled()
    expect(user.findUnique).not.toHaveBeenCalled()
  })

  it('falls back to the cookie session outside runAsUser', async () => {
    const { runAsUser } = await import('@/lib/auth/principal')
    const { getAuthUser } = await import('@/lib/auth/middleware')
    await runAsUser(principal, async () => undefined)
    expect(await getAuthUser()).toBeNull()

    session.mockResolvedValue({ user: { id: 'cookie-user' } })
    user.findUnique.mockResolvedValue(cookieRow)
    expect((await getAuthUser())?.id).toBe('cookie-user')
  })

  it('does not leak the principal to a concurrent call', async () => {
    const { runAsUser } = await import('@/lib/auth/principal')
    const { getAuthUser } = await import('@/lib/auth/middleware')
    const [inside, outside] = await Promise.all([
      runAsUser(principal, async () => {
        await tick()
        return getAuthUser()
      }),
      (async () => {
        await tick()
        return getAuthUser()
      })(),
    ])
    expect(inside?.id).toBe('mcp-user')
    expect(outside).toBeNull()
  })

  it('withAuth hands the principal to a wrapped route handler', async () => {
    const { runAsUser } = await import('@/lib/auth/principal')
    const { withAuth } = await import('@/lib/auth/middleware')
    const { NextRequest, NextResponse } = await import('next/server')
    const handler = withAuth(async (_req, who) => NextResponse.json({ id: who.id }))
    const req = new NextRequest('https://nobrainy.com/api/tasks')
    expect((await handler(req)).status).toBe(401)
    const res = await runAsUser(principal, () => handler(req))
    expect(await res.json()).toEqual({ id: 'mcp-user' })
  })
})
