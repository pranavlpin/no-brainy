// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createOAuthDb } from './oauth-db'
import { callTool, connect, taskRow } from './mcp-client'

const db = createOAuthDb()
const dayPlan = { findUnique: vi.fn(), create: vi.fn(), upsert: vi.fn() }
const task = { findMany: vi.fn(), count: vi.fn(), findFirst: vi.fn(), update: vi.fn() }
const goal = { findMany: vi.fn() }
const dailyReview = { findUnique: vi.fn() }
vi.mock('@/lib/prisma', () => ({ prisma: { ...db, dayPlan, task, goal, dailyReview } }))
vi.mock('@/lib/auth/options', () => ({ auth: vi.fn(async () => null) }))

const TODAY = '2026-12-29T00:00:00.000Z'
const planRow = {
  id: 'dp1',
  userId: 'u1',
  planDate: new Date(TODAY),
  focusTaskIds: [] as string[],
  timeBlocks: [] as unknown[],
  aiBriefMd: null,
  intentMd: 'Ship MCP',
  availableMinutes: 180,
  bufferMinutes: 15,
  workStart: null,
  workEnd: null,
  createdAt: new Date(TODAY),
}

let token = ''

describe('MCP planner tools', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // 01:30 on 2026-12-29 in Asia/Kolkata, still 2026-12-28 in UTC.
    vi.setSystemTime(new Date('2026-12-28T20:00:00Z'))
    process.env.NEXTAUTH_URL = 'https://nobrainy.com'
    db.reset()
    for (const group of [dayPlan, task, goal, dailyReview]) {
      for (const fn of Object.values(group)) fn.mockReset()
    }
    dayPlan.findUnique.mockImplementation(
      async ({ where }: { where: { userId_planDate: { planDate: Date } } }) =>
        where.userId_planDate.planDate.toISOString() === TODAY ? planRow : null
    )
    dayPlan.upsert.mockImplementation(async ({ update }: { update: Record<string, unknown> }) => ({
      ...planRow,
      ...update,
    }))
    task.findMany.mockResolvedValue([])
    goal.findMany.mockResolvedValue([])
    dailyReview.findUnique.mockResolvedValue(null)
    token = (await connect(db)).token
  })
  afterEach(() => vi.useRealTimers())

  it('get_today returns the local date, timezone, plan, and capacity', async () => {
    task.findMany
      .mockResolvedValueOnce([
        taskRow({ id: 'tp', plannedDate: new Date(TODAY), estimatedMinutes: 45 }),
      ])
      .mockResolvedValueOnce([
        taskRow({ id: 'tl', title: 'Leftover', plannedDate: new Date('2026-12-27T00:00:00Z') }),
      ])
    goal.findMany.mockResolvedValue([{ id: 'g1', title: 'Write more', category: null }])
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'get_today')
    expect(out.isError).toBe(false)
    expect(out.data).toMatchObject({
      date: '2026-12-29',
      timezone: 'Asia/Kolkata',
      intent: 'Ship MCP',
      focusTasks: [],
      dueToday: [],
      capacity: { availableMinutes: 180, bufferMinutes: 15, plannedMinutes: 60, overBy: 0 },
      goals: [{ id: 'g1', title: 'Write more' }],
    })
    expect(out.data.plannedTasks).toEqual([
      expect.objectContaining({ id: 'tp', plannedDate: '2026-12-29', estimatedMinutes: 45 }),
    ])
    expect(out.data.leftovers).toEqual([expect.objectContaining({ id: 'tl', title: 'Leftover' })])
    expect(dayPlan.findUnique.mock.calls[0][0].where.userId_planDate.userId).toBe('u1')
  })

  it('plan_today sets intent and focus and gives new time blocks an id', async () => {
    task.count.mockResolvedValue(1)
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'plan_today', {
      intent: 'Ship it',
      focusTaskIds: ['t1'],
      availableMinutes: 240,
      timeBlocks: [{ startTime: '09:00', endTime: '10:00', title: 'Deep work', taskId: 't1' }],
    })
    expect(out.isError).toBe(false)
    expect(task.count.mock.calls[0][0].where).toEqual({ id: { in: ['t1'] }, userId: 'u1' })
    const args = dayPlan.upsert.mock.calls[0][0]
    expect(args.where.userId_planDate.userId).toBe('u1')
    expect((args.where.userId_planDate.planDate as Date).toISOString()).toBe(TODAY)
    expect(args.update).toMatchObject({
      intentMd: 'Ship it',
      focusTaskIds: ['t1'],
      availableMinutes: 240,
    })
    expect(args.update).not.toHaveProperty('bufferMinutes')
    expect(args.update.timeBlocks).toEqual([
      {
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        startTime: '09:00',
        endTime: '10:00',
        title: 'Deep work',
        taskId: 't1',
        isCompleted: false,
      },
    ])
    expect(out.data).toMatchObject({ date: '2026-12-29', intent: 'Ship it' })
    expect(out.data.capacity.availableMinutes).toBe(240)
  })

  it('plan_today refuses more than three focus tasks and focus tasks the user does not own', async () => {
    const { POST } = await import('@/app/api/mcp/route')
    const tooMany = await callTool(POST, token, 'plan_today', {
      focusTaskIds: ['a', 'b', 'c', 'd'],
    })
    expect(tooMany.isError).toBe(true)
    expect(tooMany.text).toMatch(/focusTaskIds/)

    task.count.mockResolvedValue(0)
    const foreign = await callTool(POST, token, 'plan_today', { focusTaskIds: ['not-mine'] })
    expect(foreign.isError).toBe(true)
    expect(foreign.text).toMatch(/focus task/i)
    expect(dayPlan.upsert).not.toHaveBeenCalled()
  })

  it('plan_today with nothing to change is refused', async () => {
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'plan_today', {})
    expect(out.isError).toBe(true)
    expect(dayPlan.upsert).not.toHaveBeenCalled()
  })

  it('triage_task moves the planned day and keeps the deadline', async () => {
    const existing = taskRow({ dueDate: new Date('2026-12-27T00:00:00Z') })
    task.findFirst.mockResolvedValue(existing)
    task.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...existing,
      ...data,
    }))
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'triage_task', {
      taskId: 't1',
      action: 'move',
      date: '2027-01-02',
    })
    expect(out.isError).toBe(false)
    const data = task.update.mock.calls[0][0].data
    expect((data.plannedDate as Date).toISOString()).toBe('2027-01-02T00:00:00.000Z')
    expect(data.dueDate).toBeUndefined()
    expect(out.data).toMatchObject({ id: 't1', plannedDate: '2027-01-02', dueDate: '2026-12-27' })

    const past = await callTool(POST, token, 'triage_task', {
      taskId: 't1',
      action: 'move',
      date: '2026-12-29',
    })
    expect(past.isError).toBe(true)
    expect(past.text).toMatch(/after today/i)
  })

  it('triage_task keep plans for today and drop cancels without deleting', async () => {
    task.findFirst.mockResolvedValue(taskRow())
    task.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...taskRow(),
      ...data,
    }))
    const { POST } = await import('@/app/api/mcp/route')
    const keep = await callTool(POST, token, 'triage_task', { taskId: 't1', action: 'keep' })
    expect(keep.data.plannedDate).toBe('2026-12-29')
    const drop = await callTool(POST, token, 'triage_task', { taskId: 't1', action: 'drop' })
    expect(drop.data.status).toBe('cancelled')
    expect(task.update.mock.calls[1][0].data).toEqual({ status: 'cancelled' })
  })
})
