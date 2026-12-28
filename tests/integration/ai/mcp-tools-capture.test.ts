// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createOAuthDb } from './oauth-db'
import { callTool, connect, noteRow } from './mcp-client'

const db = createOAuthDb()
const capture = { upsert: vi.fn(), findMany: vi.fn(), count: vi.fn() }
const goal = { findMany: vi.fn(), count: vi.fn() }
const project = { findMany: vi.fn() }
const empty = () => ({ findMany: vi.fn(async () => [] as unknown[]) })
const note = empty()
const task = empty()
const book = empty()
const flashcard = empty()
const deck = empty()
vi.mock('@/lib/prisma', () => ({
  prisma: { ...db, capture, goal, project, note, task, book, flashcard, deck },
}))
vi.mock('@/lib/auth/options', () => ({ auth: vi.fn(async () => null) }))

const NOW = new Date('2026-12-28T06:00:00Z')
const captureRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'c1',
  userId: 'u1',
  clientRequestId: '11111111-1111-4111-8111-111111111111',
  content: 'Idea',
  sourceUrl: null,
  state: 'inbox',
  destinationType: null,
  destinationId: null,
  processedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
  ...overrides,
})

let token = ''

describe('MCP capture and lookup tools', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    process.env.NEXTAUTH_URL = 'https://nobrainy.com'
    db.reset()
    for (const fn of [...Object.values(capture), ...Object.values(goal), project.findMany]) {
      fn.mockReset()
    }
    note.findMany.mockReset().mockResolvedValue([])
    capture.upsert.mockImplementation(async ({ create }: { create: Record<string, unknown> }) =>
      captureRow(create)
    )
    token = (await connect(db)).token
  })
  afterEach(() => vi.useRealTimers())

  it('capture saves one inbox item per request id', async () => {
    const { POST } = await import('@/app/api/mcp/route')
    const requestId = '22222222-2222-4222-8222-222222222222'
    const out = await callTool(POST, token, 'capture', {
      content: 'Read https://example.com/post later',
      requestId,
    })
    expect(out.isError).toBe(false)
    const args = capture.upsert.mock.calls[0][0]
    expect(args.where.userId_clientRequestId).toEqual({ userId: 'u1', clientRequestId: requestId })
    expect(args.create).toMatchObject({
      userId: 'u1',
      content: 'Read https://example.com/post later',
      sourceUrl: 'https://example.com/post',
    })
    expect(out.data).toMatchObject({ id: 'c1', state: 'inbox' })
    expect(out.data).not.toHaveProperty('userId')
  })

  it('capture generates a request id when the assistant does not send one', async () => {
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'capture', { content: 'Idea' })
    expect(out.isError).toBe(false)
    const id = capture.upsert.mock.calls[0][0].where.userId_clientRequestId.clientRequestId
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  })

  it('list_inbox returns inbox items for the token user', async () => {
    capture.findMany.mockResolvedValue([captureRow()])
    capture.count.mockResolvedValue(1)
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'list_inbox')
    expect(out.isError).toBe(false)
    expect(capture.findMany.mock.calls[0][0].where).toMatchObject({ userId: 'u1', state: 'inbox' })
    expect(out.data).toEqual({
      items: [{ id: 'c1', content: 'Idea', state: 'inbox', createdAt: NOW.toISOString() }],
      total: 1,
      page: 1,
      hasMore: false,
    })
  })

  it('list_goals asks for active goals', async () => {
    goal.findMany.mockResolvedValue([])
    goal.count.mockResolvedValue(0)
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'list_goals')
    expect(out.isError).toBe(false)
    expect(goal.findMany.mock.calls[0][0].where).toEqual({ userId: 'u1', status: 'active' })
    expect(out.data).toEqual({ goals: [], total: 0 })
  })

  it('list_projects returns compact rows', async () => {
    project.findMany.mockResolvedValue([
      {
        id: 'p1',
        userId: 'u1',
        title: 'Launch MCP',
        outcome: 'Assistants can plan my day',
        context: 'personal',
        status: 'active',
        goalId: null,
        nextActionId: null,
        nextAction: null,
        tasks: [],
        notes: [],
        createdAt: NOW,
        updatedAt: NOW,
      },
    ])
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'list_projects')
    expect(out.isError).toBe(false)
    expect(project.findMany.mock.calls[0][0].where).toMatchObject({
      userId: 'u1',
      status: 'active',
    })
    expect(out.data).toEqual({
      projects: [
        {
          id: 'p1',
          title: 'Launch MCP',
          outcome: 'Assistants can plan my day',
          context: 'personal',
          status: 'active',
          taskCount: 0,
          completedTaskCount: 0,
        },
      ],
    })
  })

  it('search returns compact results across the workspace', async () => {
    note.findMany.mockResolvedValue([noteRow({ title: 'Alpha plan', contentMd: 'alpha beta' })])
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'search', { query: 'alpha' })
    expect(out.isError).toBe(false)
    expect(out.data.total).toBe(1)
    expect(out.data.results[0]).toMatchObject({ id: 'n1', type: 'note', title: 'Alpha plan' })
    expect(out.data.results[0]).not.toHaveProperty('score')
  })
})
