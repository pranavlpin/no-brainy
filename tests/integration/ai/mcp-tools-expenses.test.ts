// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createExpenseDb } from '../expenses/expense-db'
import { createOAuthDb } from './oauth-db'
import { callTool, connect } from './mcp-client'

const db = createOAuthDb()
const money = createExpenseDb()
const queryRaw = vi.fn()
vi.mock('@/lib/prisma', () => ({
  prisma: {
    ...db,
    expense: money.expense,
    expenseCategory: money.expenseCategory,
    $queryRaw: (...args: unknown[]) => queryRaw(...args),
  },
}))
vi.mock('@/lib/auth/options', () => ({ auth: vi.fn(async () => null) }))

let token = ''
const post = async () => (await import('@/app/api/mcp/route')).POST
const categoryOf = (id: string) => money.rows.expense.find((e) => e.id === id)?.categoryId

describe('MCP expense tools', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // 01:30 on 2026-12-29 in Asia/Kolkata, still 2026-12-28 in UTC.
    vi.setSystemTime(new Date('2026-12-28T20:00:00Z'))
    process.env.NEXTAUTH_URL = 'https://nobrainy.com'
    db.reset()
    money.reset()
    queryRaw.mockReset()
    token = (await connect(db)).token
  })
  afterEach(() => vi.useRealTimers())

  describe('add_expense', () => {
    it('saves under the token user, on today in their timezone, in the named category', async () => {
      const out = await callTool(await post(), token, 'add_expense', {
        name: 'Flight to Pune',
        amount: 4500,
        category: 'travel',
      })
      expect(out.isError).toBe(false)
      const [row] = money.rows.expense
      expect(row).toMatchObject({ userId: 'u1', categoryId: 'c-travel', amount: 4500 })
      expect((row.date as Date).toISOString()).toBe('2026-12-29T00:00:00.000Z')
      expect(out.data).toEqual({
        id: row.id,
        name: 'Flight to Pune',
        amount: 4500,
        date: '2026-12-29',
        category: 'Travel',
      })
    })

    it('never picks a category itself: with none named the expense goes to Unknown', async () => {
      const out = await callTool(await post(), token, 'add_expense', {
        name: 'Zepto order',
        amount: 320,
        date: '2026-12-20',
      })
      expect(out.isError).toBe(false)
      expect(money.rows.expense[0].categoryId).toBe('c-unknown')
      expect(out.data).toMatchObject({
        category: 'Unknown',
        uncategorized: true,
        date: '2026-12-20',
      })
      expect(out.data).not.toHaveProperty('decidedBy')
    })

    it('does not mark an expense uncategorized when the user named its category', async () => {
      const out = await callTool(await post(), token, 'add_expense', {
        name: 'Zepto order',
        amount: 320,
        category: 'Grocery',
      })
      expect(money.rows.expense[0].categoryId).toBe('c-grocery')
      expect(out.data).toMatchObject({ category: 'Grocery' })
      expect(out.data).not.toHaveProperty('uncategorized')
    })

    it('refuses a category that does not exist and lists the real ones', async () => {
      const out = await callTool(await post(), token, 'add_expense', {
        name: 'Cat food',
        amount: 500,
        category: 'Pets',
      })
      expect(out.isError).toBe(true)
      expect(out.text).toMatch(/Pets/)
      expect(out.text).toMatch(/Grocery/)
      expect(out.text).not.toMatch(/Private/)
      expect(money.rows.expense).toHaveLength(0)
    })

    it('saves once when the same requestId is sent twice', async () => {
      const args = {
        name: 'Auto fare',
        amount: 80,
        category: 'Cabs',
        requestId: '7f0c9a2e-3b1d-4c5e-8f6a-1b2c3d4e5f60',
      }
      const first = await callTool(await post(), token, 'add_expense', args)
      const second = await callTool(await post(), token, 'add_expense', args)
      expect(first.isError).toBe(false)
      expect(second.isError).toBe(false)
      expect(money.rows.expense).toHaveLength(1)
      expect(second.data.id).toBe(first.data.id)
    })
  })

  describe('add_expenses', () => {
    it('saves every row under the category named for it, and under Unknown otherwise', async () => {
      const out = await callTool(await post(), token, 'add_expenses', {
        expenses: [
          { name: 'Swiggy dinner', amount: 410, date: '2026-12-27' },
          { name: 'Train ticket', amount: 900, category: 'Travel' },
          { name: 'Qwzx thing', amount: 50 },
        ],
      })
      expect(out.isError).toBe(false)
      expect(money.rows.expense.map((e) => e.categoryId)).toEqual([
        'c-unknown',
        'c-travel',
        'c-unknown',
      ])
      expect(money.rows.expense.every((e) => e.userId === 'u1')).toBe(true)
      expect(out.data).toMatchObject({ created: 3, totalAmount: 1360, uncategorized: 2 })
    })

    it('saves nothing when one row names a category that does not exist', async () => {
      const out = await callTool(await post(), token, 'add_expenses', {
        expenses: [
          { name: 'Train ticket', amount: 900, category: 'Travel' },
          { name: 'Cat food', amount: 500, category: 'Pets' },
        ],
      })
      expect(out.isError).toBe(true)
      expect(out.text).toMatch(/Pets/)
      expect(money.rows.expense).toHaveLength(0)
    })

    it('saves nothing when one row is invalid', async () => {
      const out = await callTool(await post(), token, 'add_expenses', {
        expenses: [{ name: 'Train ticket', amount: 900 }, { name: 'No amount' }],
      })
      expect(out.isError).toBe(true)
      expect(money.rows.expense).toHaveLength(0)
    })
  })

  describe('reading', () => {
    beforeEach(() => {
      money.add({
        id: 'e1',
        name: 'Zepto veggies',
        amount: 300,
        date: '2026-12-05',
        categoryId: 'c-grocery',
      })
      money.add({ id: 'e2', name: 'Mystery charge', amount: 120, date: '2026-12-12' })
      money.add({
        id: 'e3',
        name: 'Old cab',
        amount: 200,
        date: '2026-11-20',
        categoryId: 'c-cabs',
      })
      money.add({ id: 'e9', name: 'Not mine', amount: 999, date: '2026-12-06', userId: 'u2' })
    })

    it('list_expenses filters by this month for the token user only', async () => {
      const out = await callTool(await post(), token, 'list_expenses', { month: 'this_month' })
      expect(out.isError).toBe(false)
      expect(out.data).toEqual({
        expenses: [
          {
            id: 'e2',
            name: 'Mystery charge',
            amount: 120,
            date: '2026-12-12',
            category: 'Unknown',
          },
          { id: 'e1', name: 'Zepto veggies', amount: 300, date: '2026-12-05', category: 'Grocery' },
        ],
        total: 2,
        page: 1,
        hasMore: false,
      })
    })

    it('list_expenses can show only uncategorised expenses, or one category by name', async () => {
      const unsorted = await callTool(await post(), token, 'list_expenses', { uncategorized: true })
      expect(unsorted.data.expenses.map((e: { id: string }) => e.id)).toEqual(['e2'])
      const cabs = await callTool(await post(), token, 'list_expenses', { category: 'cabs' })
      expect(cabs.data.expenses.map((e: { id: string }) => e.id)).toEqual(['e3'])
    })

    it('list_expense_categories returns the user’s categories with counts', async () => {
      const out = await callTool(await post(), token, 'list_expense_categories')
      expect(out.isError).toBe(false)
      const names = out.data.categories.map((c: { name: string }) => c.name)
      expect(names).toContain('Grocery')
      expect(names).not.toContain('Private')
      expect(out.data.categories.find((c: { slug: string }) => c.slug === 'grocery')).toEqual({
        id: 'c-grocery',
        name: 'Grocery',
        slug: 'grocery',
        expenseCount: 1,
      })
    })

    it('get_expense_summary totals a month by category', async () => {
      queryRaw.mockResolvedValue([
        { categoryId: 'c-grocery', month: '2026-12', total: 300 },
        { categoryId: 'c-unknown', month: '2026-12', total: 120 },
      ])
      const out = await callTool(await post(), token, 'get_expense_summary', {})
      expect(out.isError).toBe(false)
      expect(out.data).toEqual({
        months: ['2026-12'],
        categories: [
          { category: 'Grocery', total: 300 },
          { category: 'Unknown', total: 120 },
        ],
        grandTotal: 420,
      })
    })
  })

  describe('changing categories', () => {
    beforeEach(() => {
      money.add({ id: 'z1', name: 'Zepto veggies', amount: 300, date: '2026-12-05' })
      money.add({ id: 'z2', name: 'ZEPTO milk', amount: 60, date: '2026-12-06' })
      money.add({ id: 'z3', name: 'Order via Zepto', amount: 900, date: '2026-11-10' })
      money.add({
        id: 'z4',
        name: 'Zepto gadget',
        amount: 2500,
        date: '2026-12-07',
        categoryId: 'c-shopping',
      })
      money.add({ id: 'u1x', name: 'Uber to office', amount: 240, date: '2026-12-08' })
      money.add({ id: 'u2x', name: 'Uber airport', amount: 1400, date: '2026-12-09' })
      money.add({ id: 'u3x', name: 'Super Uber pass', amount: 100, date: '2026-12-09' })
      money.add({ id: 'o1', name: 'Zepto for someone else', amount: 10, userId: 'u2' })
    })

    it('update_expense moves one expense to a category given by name', async () => {
      const out = await callTool(await post(), token, 'update_expense', {
        id: 'u1x',
        category: 'Cabs',
        amount: 250,
      })
      expect(out.isError).toBe(false)
      expect(categoryOf('u1x')).toBe('c-cabs')
      expect(out.data).toMatchObject({ id: 'u1x', amount: 250, category: 'Cabs' })
    })

    it('set_expenses_category moves the listed expenses and never another user’s', async () => {
      const out = await callTool(await post(), token, 'set_expenses_category', {
        expenseIds: ['u1x', 'u2x', 'o1'],
        category: 'Cabs',
      })
      expect(out.isError).toBe(false)
      expect(out.data).toEqual({ updated: 2, notFound: 1, category: 'Cabs' })
      expect(categoryOf('u1x')).toBe('c-cabs')
      expect(categoryOf('o1')).toBe('c-unknown')
    })

    it('categorize_expenses previews by default and changes nothing', async () => {
      const out = await callTool(await post(), token, 'categorize_expenses', {
        match: { nameContains: 'zepto' },
        category: 'Grocery',
      })
      expect(out.isError).toBe(false)
      expect(out.data.dryRun).toBe(true)
      expect(out.data.matched).toBe(3)
      expect(out.data.category).toBe('Grocery')
      expect(out.data.sample.map((e: { id: string }) => e.id).sort()).toEqual(['z1', 'z2', 'z3'])
      expect(out.data.sample[0]).toHaveProperty('category', 'Unknown')
      expect(['z1', 'z2', 'z3'].map(categoryOf)).toEqual(['c-unknown', 'c-unknown', 'c-unknown'])
    })

    it('categorize_expenses applies with dryRun false, leaving categorised and foreign expenses alone', async () => {
      const out = await callTool(await post(), token, 'categorize_expenses', {
        match: { nameContains: 'zepto' },
        category: 'Grocery',
        dryRun: false,
      })
      expect(out.isError).toBe(false)
      expect(out.data).toMatchObject({ dryRun: false, moved: 3, category: 'Grocery' })
      expect(['z1', 'z2', 'z3'].map(categoryOf)).toEqual(['c-grocery', 'c-grocery', 'c-grocery'])
      expect(categoryOf('z4')).toBe('c-shopping')
      expect(categoryOf('o1')).toBe('c-unknown')
    })

    it('categorize_expenses re-sorts categorised expenses only when asked', async () => {
      const out = await callTool(await post(), token, 'categorize_expenses', {
        match: { nameContains: 'zepto', onlyUncategorized: false, from: '2026-12-01' },
        category: 'Grocery',
        dryRun: false,
      })
      expect(out.data.moved).toBe(3)
      expect(categoryOf('z4')).toBe('c-grocery')
      expect(categoryOf('z3')).toBe('c-unknown')
    })

    it('categorize_expenses honours the match type and the amount range', async () => {
      const out = await callTool(await post(), token, 'categorize_expenses', {
        match: { nameStartsWith: 'uber', maxAmount: 500 },
        category: 'Cabs',
        dryRun: false,
      })
      expect(out.data.moved).toBe(1)
      expect(categoryOf('u1x')).toBe('c-cabs')
      expect(categoryOf('u2x')).toBe('c-unknown')
      expect(categoryOf('u3x')).toBe('c-unknown')
    })

    it('categorize_expenses needs exactly one name condition', async () => {
      const none = await callTool(await post(), token, 'categorize_expenses', {
        match: { maxAmount: 500 },
        category: 'Cabs',
        dryRun: false,
      })
      const two = await callTool(await post(), token, 'categorize_expenses', {
        match: { nameContains: 'uber', nameEquals: 'uber' },
        category: 'Cabs',
        dryRun: false,
      })
      expect(none.isError).toBe(true)
      expect(two.isError).toBe(true)
      expect(categoryOf('u1x')).toBe('c-unknown')
    })
  })

  it('refuses a write tool to a read-only connection', async () => {
    const readOnly = (await connect(db, 'nobrainy:read')).token
    const out = await callTool(await post(), readOnly, 'add_expense', {
      name: 'Lunch',
      amount: 100,
    })
    expect(out.status).toBe(403)
    expect(money.rows.expense).toHaveLength(0)
  })
})
