// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const perfDeleteMany = vi.fn()
const crashDeleteMany = vi.fn()
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findMany: vi.fn(async () => []) },
    perfSample: { deleteMany: (a: unknown) => perfDeleteMany(a), createMany: vi.fn() },
    crashReport: {
      deleteMany: (a: unknown) => crashDeleteMany(a),
      create: vi.fn(),
      findFirst: vi.fn(),
    },
  },
}))
vi.mock('@/lib/notifications/generate', () => ({ generateForUser: vi.fn() }))

const run = async (secret = 'cron-secret') => {
  const { POST } = await import('@/app/api/cron/daily/route')
  return POST(
    new NextRequest('https://nobrainy.com/api/cron/daily', {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}` },
    })
  )
}

describe('POST /api/cron/daily prunes old diagnostics', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-28T00:00:00Z'))
    process.env.CRON_SECRET = 'cron-secret'
    perfDeleteMany.mockReset().mockResolvedValue({ count: 12 })
    crashDeleteMany.mockReset().mockResolvedValue({ count: 3 })
  })
  afterEach(() => {
    vi.useRealTimers()
    delete process.env.CRON_SECRET
  })

  it('deletes samples past 30 days and crash reports past 90, and says how many', async () => {
    const res = await run()
    expect(res.status).toBe(200)
    expect(perfDeleteMany).toHaveBeenCalledWith({
      where: { createdAt: { lt: new Date('2026-11-28T00:00:00Z') } },
    })
    expect(crashDeleteMany).toHaveBeenCalledWith({
      where: { createdAt: { lt: new Date('2026-09-29T00:00:00Z') } },
    })
    const { data } = await res.json()
    expect(data.diagnosticsPruned).toEqual({ samples: 12, crashes: 3 })
    expect(data.users).toBe(0)
  })

  it('still finishes the job when pruning fails', async () => {
    perfDeleteMany.mockRejectedValue(new Error('db down'))
    const res = await run()
    expect(res.status).toBe(200)
    expect((await res.json()).data.diagnosticsPruned).toBeNull()
  })

  it('prunes nothing without the right secret', async () => {
    expect((await run('wrong')).status).toBe(401)
    expect(perfDeleteMany).not.toHaveBeenCalled()
  })
})
