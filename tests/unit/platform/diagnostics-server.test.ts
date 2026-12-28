// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const perfCreateMany = vi.fn()
const crashCreate = vi.fn()
const crashFindFirst = vi.fn()
vi.mock('@/lib/prisma', () => ({
  prisma: {
    perfSample: { createMany: (a: unknown) => perfCreateMany(a) },
    crashReport: {
      create: (a: unknown) => crashCreate(a),
      findFirst: (a: unknown) => crashFindFirst(a),
    },
  },
}))

type ServerModule = typeof import('@/lib/diagnostics/server')
let server: ServerModule
const sample = (route = '/api/tasks') =>
  ({ kind: 'api_server', name: 'GET', route, value: 12.4, status: 200, userId: 'u1' }) as const
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('server-side diagnostics', () => {
  beforeEach(async () => {
    vi.resetModules()
    perfCreateMany.mockReset().mockResolvedValue({ count: 0 })
    crashCreate.mockReset().mockResolvedValue({})
    crashFindFirst.mockReset().mockResolvedValue(null)
    delete process.env.K_REVISION
    server = await import('@/lib/diagnostics/server')
  })
  afterEach(() => {
    delete process.env.K_REVISION
  })

  describe('performance samples', () => {
    it('buffers samples and writes them in one batch on flush', async () => {
      server.recordSample(sample('/api/tasks'))
      server.recordSample(sample('/api/notes'))
      expect(perfCreateMany).not.toHaveBeenCalled()
      await server.flushSamples()
      expect(perfCreateMany).toHaveBeenCalledTimes(1)
      const { data } = perfCreateMany.mock.calls[0][0]
      expect(data).toHaveLength(2)
      expect(data[0]).toMatchObject({
        kind: 'api_server',
        name: 'GET',
        route: '/api/tasks',
        value: 12.4,
        status: 200,
        userId: 'u1',
        release: 'dev',
      })
      await server.flushSamples()
      expect(perfCreateMany).toHaveBeenCalledTimes(1)
    })

    it('stamps the Cloud Run revision as the release', async () => {
      process.env.K_REVISION = 'nobrainy-00042-abc'
      server.recordSample(sample())
      await server.flushSamples()
      expect(perfCreateMany.mock.calls[0][0].data[0].release).toBe('nobrainy-00042-abc')
    })

    it('writes by itself once enough samples have built up', async () => {
      for (let index = 0; index < 50; index += 1) server.recordSample(sample())
      await settle()
      expect(perfCreateMany).toHaveBeenCalledTimes(1)
      expect(perfCreateMany.mock.calls[0][0].data).toHaveLength(50)
    })

    it('drops a batch it cannot write, without throwing or logging', async () => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      perfCreateMany.mockRejectedValueOnce(new Error('db down'))
      server.recordSample(sample())
      await expect(server.flushSamples()).resolves.toBeUndefined()
      expect(logged).not.toHaveBeenCalled()
      await server.flushSamples()
      expect(perfCreateMany).toHaveBeenCalledTimes(1)
      logged.mockRestore()
    })
  })

  describe('crash reports', () => {
    it('stores a crash at once with a fingerprint, the release, and capped text', async () => {
      await server.recordCrash({
        source: 'client',
        kind: 'error',
        message: 'm'.repeat(900),
        stack: `Error: x\n    at f (a.js:1:1)\n${'s'.repeat(9000)}`,
        route: '/planner',
        sessionId: 's1',
        userId: 'u1',
        context: { breadcrumbs: [] },
      })
      expect(crashCreate).toHaveBeenCalledTimes(1)
      const { data } = crashCreate.mock.calls[0][0]
      expect(data.message).toHaveLength(500)
      expect(data.stack).toHaveLength(8000)
      expect(data.fingerprint).toMatch(/^[0-9a-f]{16}$/)
      expect(data).toMatchObject({
        source: 'client',
        kind: 'error',
        route: '/planner',
        release: 'dev',
      })
      expect(data.resolvedAt ?? null).toBeNull()
    })

    it('keeps a resolved group resolved on the same release and reopens it on a new one', async () => {
      const resolvedAt = new Date('2026-12-20T00:00:00Z')
      crashFindFirst.mockResolvedValue({ resolvedAt, release: 'dev' })
      await server.recordCrash({ source: 'server', kind: 'console', message: 'boom', route: '/x' })
      expect(crashCreate.mock.calls[0][0].data.resolvedAt).toEqual(resolvedAt)

      process.env.K_REVISION = 'nobrainy-00043-new'
      await server.recordCrash({ source: 'server', kind: 'console', message: 'boom', route: '/x' })
      expect(crashCreate.mock.calls[1][0].data.resolvedAt ?? null).toBeNull()
    })

    it('never throws when the report cannot be stored', async () => {
      crashCreate.mockRejectedValue(new Error('db down'))
      await expect(
        server.recordCrash({ source: 'server', kind: 'console', message: 'boom', route: '/x' })
      ).resolves.toBeUndefined()
    })
  })

  describe('the console.error hook', () => {
    let original: ReturnType<typeof vi.fn>
    let restore: () => void
    const real = console.error

    beforeEach(() => {
      original = vi.fn()
      console.error = original as unknown as typeof console.error
      restore = server.installConsoleHook()
    })
    afterEach(() => {
      restore()
      console.error = real
    })

    it('always calls the original with the same arguments', () => {
      const error = new Error('boom')
      console.error('[tasks GET]', error, { extra: 1 })
      console.error('just text')
      expect(original).toHaveBeenNthCalledWith(1, '[tasks GET]', error, { extra: 1 })
      expect(original).toHaveBeenNthCalledWith(2, 'just text')
    })

    it('records a crash only when it is handed an Error', async () => {
      console.error('just text', { not: 'an error' })
      await settle()
      expect(crashCreate).not.toHaveBeenCalled()

      console.error('[tasks GET]', new TypeError('boom'))
      await settle()
      expect(crashCreate).toHaveBeenCalledTimes(1)
      expect(crashCreate.mock.calls[0][0].data).toMatchObject({
        source: 'server',
        kind: 'console',
        message: 'boom',
        route: '[tasks GET]',
      })
      expect(crashCreate.mock.calls[0][0].data.stack).toContain('TypeError: boom')
    })

    it('records one error object once, however often it is logged', async () => {
      const error = new Error('boom')
      console.error('[a]', error)
      console.error('[b]', error)
      await settle()
      expect(crashCreate).toHaveBeenCalledTimes(1)
    })

    it('does not report its own failure, so it cannot loop', async () => {
      crashCreate.mockRejectedValue(new Error('db down'))
      console.error('[tasks GET]', new Error('boom'))
      await settle()
      await settle()
      expect(original).toHaveBeenCalledTimes(1)
      expect(crashCreate).toHaveBeenCalledTimes(1)
    })

    it('wraps console.error once, and puts the original back when removed', () => {
      const hooked = console.error
      server.installConsoleHook()
      expect(console.error).toBe(hooked)
      restore()
      expect(console.error).toBe(original)
    })
  })

  describe('pruning', () => {
    it('deletes samples older than 30 days and crash reports older than 90', async () => {
      const perfDelete = vi.fn().mockResolvedValue({ count: 7 })
      const crashDelete = vi.fn().mockResolvedValue({ count: 2 })
      const { prisma } = await import('@/lib/prisma')
      Object.assign(prisma.perfSample, { deleteMany: perfDelete })
      Object.assign(prisma.crashReport, { deleteMany: crashDelete })
      const now = new Date('2026-12-28T00:00:00Z')
      expect(await server.pruneDiagnostics(now)).toEqual({ samples: 7, crashes: 2 })
      expect(perfDelete).toHaveBeenCalledWith({
        where: { createdAt: { lt: new Date('2026-11-28T00:00:00Z') } },
      })
      expect(crashDelete).toHaveBeenCalledWith({
        where: { createdAt: { lt: new Date('2026-09-29T00:00:00Z') } },
      })
    })
  })
})
