// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createOAuthDb } from './oauth-db'
import { callTool, connect, taskRow } from './mcp-client'

const db = createOAuthDb()
const task = {
  create: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
  findFirst: vi.fn(),
  update: vi.fn(),
}
vi.mock('@/lib/prisma', () => ({ prisma: { ...db, task } }))
vi.mock('@/lib/auth/options', () => ({ auth: vi.fn(async () => null) }))

let token = ''

describe('MCP task tools', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // 01:30 on 2026-12-29 in Asia/Kolkata, still 2026-12-28 in UTC.
    vi.setSystemTime(new Date('2026-12-28T20:00:00Z'))
    process.env.NEXTAUTH_URL = 'https://nobrainy.com'
    db.reset()
    for (const fn of Object.values(task)) fn.mockReset()
    token = (await connect(db)).token
  })
  afterEach(() => vi.useRealTimers())

  it('create_task writes under the token user and resolves today in their timezone', async () => {
    task.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) =>
      taskRow({ id: 't-new', ...data })
    )
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'create_task', {
      title: 'Write report',
      plannedDate: 'today',
      dueDate: 'tomorrow',
      priority: 'high',
      estimatedMinutes: 30,
    })
    expect(out.isError).toBe(false)
    const data = task.create.mock.calls[0][0].data
    expect(data.userId).toBe('u1')
    expect(data.title).toBe('Write report')
    expect((data.plannedDate as Date).toISOString()).toBe('2026-12-29T00:00:00.000Z')
    expect((data.dueDate as Date).toISOString()).toBe('2026-12-30T00:00:00.000Z')
    expect(data.priorityRank).toBe(1)
    expect(out.data).toEqual({
      id: 't-new',
      title: 'Write report',
      status: 'pending',
      priority: 'high',
      plannedDate: '2026-12-29',
      dueDate: '2026-12-30',
      estimatedMinutes: 30,
    })
  })

  it('list_tasks defaults to active tasks for the token user, highest priority first', async () => {
    task.findMany.mockResolvedValue([
      { ...taskRow({ priority: 'urgent' }), _count: { subtasks: 0 } },
    ])
    task.count.mockResolvedValue(1)
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'list_tasks')
    expect(out.isError).toBe(false)
    const args = task.findMany.mock.calls[0][0]
    expect(args.where.userId).toBe('u1')
    expect(args.where.status).toEqual({ in: ['pending', 'in_progress'] })
    expect(args.orderBy[0]).toEqual({ priorityRank: 'asc' })
    expect(out.data).toEqual({
      tasks: [{ id: 't1', title: 'Write report', status: 'pending', priority: 'urgent' }],
      total: 1,
      page: 1,
      hasMore: false,
    })
  })

  it('list_tasks passes date, tag, and text filters through to the query', async () => {
    task.findMany.mockResolvedValue([])
    task.count.mockResolvedValue(0)
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'list_tasks', {
      status: 'completed',
      plannedDate: 'today',
      dueTo: '2027-01-05',
      tags: ['deep', 'writing'],
      search: 'report',
    })
    expect(out.isError).toBe(false)
    const where = task.findMany.mock.calls[0][0].where
    expect(where.status).toBe('completed')
    expect((where.plannedDate.gte as Date).toISOString()).toBe('2026-12-29T00:00:00.000Z')
    expect((where.plannedDate.lt as Date).toISOString()).toBe('2026-12-30T00:00:00.000Z')
    expect((where.dueDate.lt as Date).toISOString()).toBe('2027-01-06T00:00:00.000Z')
    expect(where.tags).toEqual({ hasSome: ['deep', 'writing'] })
    expect(where.title).toEqual({ contains: 'report', mode: 'insensitive' })
  })

  it('update_task completes a task and stamps the completion time', async () => {
    task.findFirst.mockResolvedValue(taskRow())
    task.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...taskRow(),
      ...data,
      subtasks: [],
      taskLinks: [],
    }))
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'update_task', { id: 't1', status: 'completed' })
    expect(out.isError).toBe(false)
    expect(task.findFirst.mock.calls[0][0].where).toEqual({ id: 't1', userId: 'u1' })
    const data = task.update.mock.calls[0][0].data
    expect(data.status).toBe('completed')
    expect(data.completedAt).toBeInstanceOf(Date)
    expect(out.data.status).toBe('completed')
    expect(out.data.completedAt).toBe('2026-12-28T20:00:00.000Z')
  })

  it('update_task clears a planned day with null and leaves other fields alone', async () => {
    task.findFirst.mockResolvedValue(taskRow({ plannedDate: new Date('2026-12-29T00:00:00Z') }))
    task.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...taskRow(),
      ...data,
      subtasks: [],
      taskLinks: [],
    }))
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'update_task', { id: 't1', plannedDate: null })
    expect(out.isError).toBe(false)
    expect(task.update.mock.calls[0][0].data).toEqual({ plannedDate: null })
  })

  it('get_task reports a task the user does not own as not found', async () => {
    task.findFirst.mockResolvedValue(null)
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'get_task', { id: 'someone-elses' })
    expect(out.isError).toBe(true)
    expect(out.text).toContain('Task not found')
    expect(task.findFirst.mock.calls[0][0].where).toMatchObject({ userId: 'u1' })
  })

  it('returns a readable error for invalid arguments without touching the database', async () => {
    const { POST } = await import('@/app/api/mcp/route')
    const empty = await callTool(POST, token, 'create_task', { title: '' })
    expect(empty.isError).toBe(true)
    expect(empty.text).toMatch(/title/i)
    const badDay = await callTool(POST, token, 'create_task', {
      title: 'X',
      plannedDate: '2026-02-30',
    })
    expect(badDay.isError).toBe(true)
    expect(badDay.text).toMatch(/plannedDate/)
    expect(task.create).not.toHaveBeenCalled()
  })
})
