// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { createExpenseDb } from './expense-db'

const db = createExpenseDb()
vi.mock('@/lib/prisma', () => ({
  prisma: {
    expense: db.expense,
    expenseCategory: db.expenseCategory,
    user: {
      findUnique: vi.fn(async () => ({
        id: 'u1',
        email: 'owner@example.com',
        name: 'Owner',
        avatarUrl: null,
        provider: 'email',
        timezone: 'Asia/Kolkata',
        preferences: {},
        createdAt: new Date('2026-01-01T00:00:00Z'),
        lastActiveAt: new Date('2026-12-01T00:00:00Z'),
      })),
    },
  },
}))
vi.mock('@/lib/auth/options', () => ({ auth: vi.fn(async () => ({ user: { id: 'u1' } })) }))

const list = async (query = '') => {
  const { GET } = await import('@/app/api/expenses/route')
  const res = await GET(new NextRequest(`https://nobrainy.com/api/expenses${query}`))
  return { status: res.status, body: await res.json() }
}

describe('GET /api/expenses — importRef filter', () => {
  beforeEach(() => {
    db.reset()
    db.add({ id: 'e1', name: 'Imported row', importRef: 'mcp:abc' })
    db.add({ id: 'e2', name: 'Manual row' })
    db.add({ id: 'e3', name: 'Someone else', importRef: 'mcp:abc', userId: 'u2' })
  })

  it('returns only the signed-in user’s expense carrying that reference', async () => {
    const { status, body } = await list('?importRef=mcp%3Aabc')
    expect(status).toBe(200)
    expect(body.data.items.map((e: { id: string }) => e.id)).toEqual(['e1'])
    expect(body.data.total).toBe(1)
  })

  it('is unchanged when the filter is not sent', async () => {
    const { body } = await list()
    expect(body.data.items.map((e: { id: string }) => e.id).sort()).toEqual(['e1', 'e2'])
  })
})
