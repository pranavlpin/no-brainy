// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

const perfCreateMany = vi.fn()
const findUnique = vi.fn()
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: (a: unknown) => findUnique(a) },
    perfSample: { createMany: (a: unknown) => perfCreateMany(a) },
    crashReport: { create: vi.fn(), findFirst: vi.fn() },
  },
}))
const session = vi.fn()
vi.mock('@/lib/auth/options', () => ({ auth: () => session() }))

const USER = {
  id: 'u1',
  email: 'owner@example.com',
  name: 'Owner',
  avatarUrl: null,
  provider: 'email',
  timezone: 'Asia/Kolkata',
  preferences: {},
  createdAt: new Date('2026-01-01T00:00:00Z'),
  lastActiveAt: new Date('2026-01-01T00:00:00Z'),
}

const request = (path: string, method = 'GET') =>
  new NextRequest(`https://nobrainy.com${path}`, { method })

async function samples() {
  const { flushSamples } = await import('@/lib/diagnostics/server')
  await flushSamples()
  return perfCreateMany.mock.calls.flatMap(([arg]) => (arg as { data: unknown[] }).data)
}

describe('withAuth times the handler it wraps', () => {
  beforeEach(async () => {
    perfCreateMany.mockReset().mockResolvedValue({ count: 0 })
    findUnique.mockReset().mockResolvedValue(USER)
    session.mockReset().mockResolvedValue({ user: { id: 'u1' } })
    await samples()
    perfCreateMany.mockClear()
  })

  it('records the route pattern, method, status, and user, and returns the same response', async () => {
    const { withAuth } = await import('@/lib/auth/middleware')
    const response = NextResponse.json({ success: true, data: { id: 't1' } }, { status: 201 })
    const handler = vi.fn(async () => response)
    const res = await withAuth(handler)(
      request('/api/tasks/cmy7x2k9d0001abcd1234efgh?expand=1', 'PATCH')
    )
    expect(res).toBe(response)
    expect(await res.json()).toEqual({ success: true, data: { id: 't1' } })
    const recorded = await samples()
    expect(recorded).toHaveLength(1)
    expect(recorded[0]).toMatchObject({
      kind: 'api_server',
      name: 'PATCH',
      route: '/api/tasks/[id]',
      status: 201,
      userId: 'u1',
    })
    expect((recorded[0] as { value: number }).value).toBeGreaterThanOrEqual(0)
  })

  it('records a refused request as 401 without a user', async () => {
    session.mockResolvedValue(null)
    const { withAuth } = await import('@/lib/auth/middleware')
    const handler = vi.fn()
    const res = await withAuth(handler)(request('/api/tasks'))
    expect(res.status).toBe(401)
    expect(handler).not.toHaveBeenCalled()
    expect(await samples()).toEqual([
      expect.objectContaining({
        kind: 'api_server',
        route: '/api/tasks',
        status: 401,
        userId: null,
      }),
    ])
  })

  it('records a handler that throws as 500 and lets the error through', async () => {
    const { withAuth } = await import('@/lib/auth/middleware')
    const boom = new Error('handler blew up')
    await expect(
      withAuth(async () => {
        throw boom
      })(request('/api/notes'))
    ).rejects.toBe(boom)
    expect(await samples()).toEqual([
      expect.objectContaining({ route: '/api/notes', status: 500, userId: 'u1' }),
    ])
  })

  it('returns the response untouched when the measurement cannot be stored', async () => {
    perfCreateMany.mockRejectedValue(new Error('db down'))
    const { withAuth } = await import('@/lib/auth/middleware')
    const res = await withAuth(async () => NextResponse.json({ success: true, data: 1 }))(
      request('/api/tasks')
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true, data: 1 })
    await expect(samples()).resolves.toBeDefined()
  })
})
