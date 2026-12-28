// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createExpenseDb } from '../expenses/expense-db'
import { createOAuthDb } from './oauth-db'
import { callTool, connect, rpc } from './mcp-client'

const db = createOAuthDb()
const money = createExpenseDb()
vi.mock('@/lib/prisma', () => ({
  prisma: { ...db, expense: money.expense, expenseCategory: money.expenseCategory },
}))
vi.mock('@/lib/auth/options', () => ({ auth: vi.fn(async () => null) }))

let token = ''
let grantId = ''
const post = async () => (await import('@/app/api/mcp/route')).POST
const calls = () => db.rows.mcpToolCall

describe('MCP usage recording', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-28T20:00:00Z'))
    process.env.NEXTAUTH_URL = 'https://nobrainy.com'
    db.reset()
    money.reset()
    ;({ token, grantId } = await connect(db))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('records a successful call with its tool, connection, and duration, and nothing else', async () => {
    const out = await callTool(await post(), token, 'list_expense_categories')
    expect(out.isError).toBe(false)
    expect(calls()).toHaveLength(1)
    const [row] = calls()
    expect(row).toMatchObject({
      userId: 'u1',
      grantId,
      tool: 'list_expense_categories',
      ok: true,
      errorKind: null,
    })
    expect(Number.isInteger(row.durationMs)).toBe(true)
    expect(row.durationMs as number).toBeGreaterThanOrEqual(0)
    expect(Object.keys(row).sort()).toEqual(
      ['createdAt', 'durationMs', 'errorKind', 'grantId', 'id', 'ok', 'tool', 'userId'].sort()
    )
  })

  it('records a refused call without keeping what was sent', async () => {
    const out = await callTool(await post(), token, 'add_expense', {
      name: 'Cat food from the corner shop',
      amount: 512,
      category: 'Pets',
    })
    expect(out.isError).toBe(true)
    expect(calls()).toHaveLength(1)
    expect(calls()[0]).toMatchObject({ tool: 'add_expense', ok: false, errorKind: 'refused' })
    const stored = JSON.stringify(calls())
    expect(stored).not.toMatch(/Cat food|Pets|512/)
  })

  it('records a call with invalid input as a validation failure', async () => {
    const out = await callTool(await post(), token, 'add_expense', { name: 'No amount' })
    expect(out.isError).toBe(true)
    expect(calls()).toHaveLength(1)
    expect(calls()[0]).toMatchObject({ tool: 'add_expense', ok: false, errorKind: 'validation' })
  })

  it('records a write refused to a read-only connection as a scope failure', async () => {
    db.reset()
    const readOnly = await connect(db, 'nobrainy:read')
    const out = await callTool(await post(), readOnly.token, 'add_expense', {
      name: 'Lunch',
      amount: 100,
    })
    expect(out.status).toBe(403)
    expect(calls()).toHaveLength(1)
    expect(calls()[0]).toMatchObject({
      grantId: readOnly.grantId,
      tool: 'add_expense',
      ok: false,
      errorKind: 'scope',
    })
  })

  it('records a failure inside NoBrainy as internal', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(money.expenseCategory, 'findMany').mockRejectedValueOnce(new Error('db down'))
    const out = await callTool(await post(), token, 'list_expense_categories')
    expect(out.isError).toBe(true)
    expect(calls()).toHaveLength(1)
    expect(calls()[0]).toMatchObject({ ok: false, errorKind: 'internal' })
  })

  it('records a call to a tool that does not exist without keeping the name it was given', async () => {
    const out = await callTool(await post(), token, 'drop_all_tables; --', {})
    expect(out.isError || out.body?.error).toBeTruthy()
    expect(calls()).toHaveLength(1)
    expect(calls()[0]).toMatchObject({ tool: 'unknown', ok: false, errorKind: 'validation' })
  })

  it('records nothing for a request that calls no tool', async () => {
    const { res } = await rpc(await post(), token, 'tools/list')
    expect(res.status).toBe(200)
    expect(calls()).toHaveLength(0)
  })

  it('still answers the tool call when the record cannot be written', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(db.mcpToolCall, 'createMany').mockRejectedValueOnce(new Error('disk full'))
    const out = await callTool(await post(), token, 'list_expense_categories')
    expect(out.status).toBe(200)
    expect(out.isError).toBe(false)
    expect(out.data.categories.length).toBeGreaterThan(0)
    expect(calls()).toHaveLength(0)
    expect(logged).toHaveBeenCalled()
  })

  it('drops records older than 90 days, at most once an hour', async () => {
    const { recordToolCalls } = await import('@/lib/mcp/usage')
    const auth = { grantId, user: { id: 'u1' } }
    const outcome = [{ tool: 'get_today', ok: true, durationMs: 5 }]
    const at = (iso: string) => new Date(iso)
    const old = (id: string) =>
      db.mcpToolCall.create({
        data: {
          id,
          userId: 'u1',
          grantId,
          tool: 'get_today',
          ok: true,
          errorKind: null,
          durationMs: 5,
          createdAt: at('2027-01-01T00:00:00Z'),
        },
      })
    const ids = () => calls().map((row) => row.id)

    await old('old-1')
    await recordToolCalls(auth, outcome, at('2027-06-01T10:00:00Z'))
    expect(ids()).not.toContain('old-1')
    expect(calls()).toHaveLength(1)

    await old('old-2')
    await recordToolCalls(auth, outcome, at('2027-06-01T10:10:00Z'))
    expect(ids()).toContain('old-2')

    await recordToolCalls(auth, outcome, at('2027-06-01T11:11:00Z'))
    expect(ids()).not.toContain('old-2')
    expect(calls()).toHaveLength(3)
  })
})
