import { z } from 'zod'
import { PATCH as patchExpense } from '@/app/api/expenses/[id]/route'
import { PATCH as patchBulk, POST as postBulk } from '@/app/api/expenses/bulk/route'
import { GET as listCategories } from '@/app/api/expenses/categories/route'
import { GET as listExpenses, POST as postExpense } from '@/app/api/expenses/route'
import { GET as getSummary } from '@/app/api/expenses/summary/route'
import { matchCategory } from '@/lib/expenses/category-matcher'
import { callRoute, ToolError } from '@/lib/mcp/call-route'
import {
  dayInput,
  monthInput,
  monthRange,
  resolveDay,
  resolveMonth,
  resolveOptionalDay,
} from '@/lib/mcp/dates'
import { compactExpense, compactExpenseCategory } from '@/lib/mcp/shape'
import { defineTool } from '@/lib/mcp/tool'
import type { PaginatedResponse } from '@/lib/types/api'
import type { AuthUser } from '@/lib/types/auth'
import type {
  ExpenseCategoryResponse,
  ExpenseResponse,
  ExpenseSummaryResponse,
} from '@/lib/types/expenses'

const UNKNOWN_SLUG = 'unknown'
const SCAN_PAGE_SIZE = 100
const SCAN_MAX_PAGES = 50
const BULK_CHUNK = 500
const SAMPLE_SIZE = 20

const DAY = 'YYYY-MM-DD, "today", or "tomorrow"'
const amount = z.number().finite()
const categoryRef = z
  .string()
  .trim()
  .min(1)
  .describe('A category id, slug, or name from list_expense_categories')
const nameText = z.string().trim().min(1).max(200)

type DecidedBy = 'given' | 'keyword' | 'fallback'

const money = (value: number) => Math.round(value * 100) / 100

function loadCategories(user: AuthUser): Promise<ExpenseCategoryResponse[]> {
  return callRoute<ExpenseCategoryResponse[]>(user, listCategories, {
    path: '/api/expenses/categories',
  })
}

/** Find a category by id, slug, or name; a miss names the valid choices so the assistant can retry. */
function findCategory(categories: ExpenseCategoryResponse[], ref: string): ExpenseCategoryResponse {
  const wanted = ref.trim().toLowerCase()
  const found =
    categories.find((category) => category.id === ref) ??
    categories.find((category) => category.slug.toLowerCase() === wanted) ??
    categories.find((category) => category.name.trim().toLowerCase() === wanted)
  if (!found) {
    const names = categories.map((category) => category.name).join(', ')
    throw new ToolError(`There is no expense category called "${ref}". Use one of: ${names}.`)
  }
  return found
}

function unknownCategory(categories: ExpenseCategoryResponse[]): ExpenseCategoryResponse {
  const found = categories.find((category) => category.slug === UNKNOWN_SLUG)
  if (!found) {
    const names = categories.map((category) => category.name).join(', ')
    throw new ToolError(`This account has no Unknown category. Name a category: ${names}.`)
  }
  return found
}

/** The category an expense goes to: the one named, else a built-in keyword match, else Unknown. */
function decideCategory(
  categories: ExpenseCategoryResponse[],
  ref: string | undefined,
  name: string
): { category: ExpenseCategoryResponse; decidedBy: DecidedBy } {
  if (ref) return { category: findCategory(categories, ref), decidedBy: 'given' }
  const slug = matchCategory(name)
  const byKeyword =
    slug === UNKNOWN_SLUG ? undefined : categories.find((category) => category.slug === slug)
  if (byKeyword) return { category: byKeyword, decidedBy: 'keyword' }
  return { category: unknownCategory(categories), decidedBy: 'fallback' }
}

const expenseFields = {
  name: z.string().trim().min(1).max(500).describe('What the money was spent on'),
  amount: amount.describe("Amount in the user's currency; negative for a refund"),
  date: dayInput.optional().describe(`Day of the expense: ${DAY}. Defaults to today`),
  category: categoryRef
    .optional()
    .describe('Leave out unless the user named a category; NoBrainy then picks one'),
  tags: z.array(z.string()).optional(),
  notes: z.string().optional(),
}

/** Tools for recording, reading, and categorising expenses. */
export const expenseTools = [
  defineTool({
    name: 'list_expense_categories',
    title: 'List expense categories',
    description:
      "List the user's expense categories with their ids, names, slugs, and how many expenses each holds. Call this before naming a category in another tool; categories cannot be invented.",
    access: 'read',
    input: {},
    run: async (_args, { user }) => ({
      categories: (await loadCategories(user)).map(compactExpenseCategory),
    }),
  }),

  defineTool({
    name: 'list_expenses',
    title: 'List expenses',
    description:
      'List expenses, newest first by default. Filter by month ("this_month", "last_month", or YYYY-MM) or by a from/to date range, by category, by text in the name, or by tags. Set uncategorized to true to see expenses still waiting for a category.',
    access: 'read',
    input: {
      month: monthInput.optional().describe('YYYY-MM, "this_month", or "last_month"'),
      from: dayInput.optional().describe(`On or after this day: ${DAY}`),
      to: dayInput.optional().describe(`On or before this day: ${DAY}`),
      category: categoryRef.optional(),
      uncategorized: z
        .boolean()
        .optional()
        .describe('True for expenses in the Unknown category only'),
      search: z.string().optional().describe('Text to find in expense names'),
      tags: z.array(z.string()).optional().describe('Expenses carrying any of these tags'),
      sortBy: z.enum(['date', 'amount']).default('date'),
      sortOrder: z.enum(['asc', 'desc']).default('desc'),
      page: z.number().int().min(1).default(1),
      pageSize: z.number().int().min(1).max(100).default(25),
    },
    run: async (args, { user }) => {
      if (args.month && (args.from || args.to)) {
        throw new ToolError('Send either month, or from and to, not both.')
      }
      if (args.category && args.uncategorized) {
        throw new ToolError('Send either category or uncategorized, not both.')
      }
      const range = args.month
        ? monthRange(resolveMonth(args.month, user))
        : { start: resolveOptionalDay(args.from, user), end: resolveOptionalDay(args.to, user) }
      let categoryId: string | undefined
      if (args.category || args.uncategorized) {
        const categories = await loadCategories(user)
        categoryId = args.category
          ? findCategory(categories, args.category).id
          : unknownCategory(categories).id
      }
      const data = await callRoute<PaginatedResponse<ExpenseResponse>>(user, listExpenses, {
        path: '/api/expenses',
        query: {
          startDate: range.start,
          endDate: range.end,
          categoryId,
          search: args.search,
          tags: args.tags?.join(','),
          sortBy: args.sortBy,
          sortOrder: args.sortOrder,
          page: args.page,
          pageSize: args.pageSize,
        },
      })
      return {
        expenses: data.items.map((expense) => compactExpense(expense)),
        total: data.total,
        page: data.page,
        hasMore: data.hasMore,
      }
    },
  }),

  defineTool({
    name: 'get_expense_summary',
    title: 'Summarise spending',
    description:
      'Total spending by category for one month or a range of months, with the grand total. Use this to answer "how much did I spend on groceries this month?" rather than adding up list_expenses pages.',
    access: 'read',
    input: {
      fromMonth: monthInput
        .default('this_month')
        .describe('First month: YYYY-MM, "this_month", or "last_month"'),
      toMonth: monthInput.optional().describe('Last month; defaults to fromMonth'),
    },
    run: async (args, { user }) => {
      const startMonth = resolveMonth(args.fromMonth, user)
      const endMonth = resolveMonth(args.toMonth ?? args.fromMonth, user)
      if (endMonth < startMonth) throw new ToolError('toMonth is before fromMonth.')
      const data = await callRoute<ExpenseSummaryResponse>(user, getSummary, {
        path: '/api/expenses/summary',
        query: { startMonth, endMonth },
      })
      const several = data.months.length > 1
      return {
        months: data.months,
        categories: [...data.rows]
          .sort((a, b) => b.total - a.total)
          .map((row) => ({
            category: row.category,
            total: money(row.total),
            ...(several && { byMonth: row.months }),
          })),
        ...(several && { monthTotals: data.monthTotals }),
        grandTotal: money(data.grandTotal),
      }
    },
  }),

  defineTool({
    name: 'add_expense',
    title: 'Add an expense',
    description:
      'Record one expense. Leave category out unless the user named one: NoBrainy picks it from the expense name and the result says how (decidedBy: "keyword" for a recognised merchant, "fallback" when it went to Unknown). If it went to Unknown, offer to file it properly.',
    access: 'write',
    input: {
      ...expenseFields,
      requestId: z
        .string()
        .uuid()
        .optional()
        .describe('Reuse the same UUID when retrying, so the expense is saved once'),
    },
    run: async (args, { user }) => {
      const importRef = args.requestId ? `mcp:${args.requestId}` : undefined
      if (importRef) {
        const prior = await callRoute<PaginatedResponse<ExpenseResponse>>(user, listExpenses, {
          path: '/api/expenses',
          query: { importRef, pageSize: 1 },
        })
        if (prior.items[0]) return { ...compactExpense(prior.items[0]), alreadySaved: true }
      }
      const categories = await loadCategories(user)
      const { category, decidedBy } = decideCategory(categories, args.category, args.name)
      const expense = await callRoute<ExpenseResponse>(user, postExpense, {
        method: 'POST',
        path: '/api/expenses',
        body: {
          categoryId: category.id,
          name: args.name,
          amount: args.amount,
          date: resolveDay(args.date ?? 'today', user),
          tags: args.tags,
          notes: args.notes,
          importRef,
        },
      })
      return { ...compactExpense(expense, category.name), decidedBy }
    },
  }),

  defineTool({
    name: 'add_expenses',
    title: 'Add several expenses',
    description:
      'Record 1 to 100 expenses in one call, for a pasted statement or a list. Each row follows add_expense: leave category out unless the user named one. All rows are checked first and nothing is saved if any row is wrong.',
    access: 'write',
    input: {
      expenses: z.array(z.object(expenseFields)).min(1).max(100),
    },
    run: async (args, { user }) => {
      const categories = await loadCategories(user)
      const rows = args.expenses.map((row, index) => {
        try {
          return { row, ...decideCategory(categories, row.category, row.name) }
        } catch (error) {
          if (error instanceof ToolError) {
            throw new ToolError(`Row ${index + 1} ("${row.name}"): ${error.message}`)
          }
          throw error
        }
      })
      const result = await callRoute<{ created: number }>(user, postBulk, {
        method: 'POST',
        path: '/api/expenses/bulk',
        body: {
          expenses: rows.map(({ row, category }) => ({
            categoryId: category.id,
            name: row.name,
            amount: row.amount,
            date: resolveDay(row.date ?? 'today', user),
            tags: row.tags ?? [],
            notes: row.notes,
          })),
        },
      })
      const byCategory = new Map<string, { count: number; amount: number }>()
      for (const { row, category } of rows) {
        const entry = byCategory.get(category.name) ?? { count: 0, amount: 0 }
        entry.count += 1
        entry.amount += row.amount
        byCategory.set(category.name, entry)
      }
      return {
        created: result.created,
        totalAmount: money(rows.reduce((sum, { row }) => sum + row.amount, 0)),
        byCategory: [...byCategory]
          .map(([category, entry]) => ({
            category,
            count: entry.count,
            amount: money(entry.amount),
          }))
          .sort((a, b) => b.amount - a.amount),
        uncategorized: rows.filter(({ decidedBy }) => decidedBy === 'fallback').length,
      }
    },
  }),

  defineTool({
    name: 'update_expense',
    title: 'Update an expense',
    description:
      'Change one expense: its name, amount, date, category, tags, or notes. Only the fields you send change. Use list_expenses to find the id first.',
    access: 'write',
    overwrites: true,
    input: {
      id: z.string().min(1),
      name: z.string().trim().min(1).max(500).optional(),
      amount: amount.optional(),
      date: dayInput.optional().describe(`Day of the expense: ${DAY}`),
      category: categoryRef.optional(),
      tags: z.array(z.string()).optional().describe('Replaces all tags'),
      notes: z.string().nullable().optional().describe('null clears the notes'),
    },
    run: async ({ id, category, date, ...fields }, { user }) => {
      const categories = await loadCategories(user)
      const body = {
        ...fields,
        date: resolveOptionalDay(date, user) ?? undefined,
        categoryId: category ? findCategory(categories, category).id : undefined,
      }
      if (Object.values(body).every((value) => value === undefined)) {
        throw new ToolError('Nothing to change: send at least one field besides id.')
      }
      const expense = await callRoute<ExpenseResponse>(user, patchExpense, {
        method: 'PATCH',
        path: `/api/expenses/${encodeURIComponent(id)}`,
        body,
      })
      const name = categories.find((entry) => entry.id === expense.categoryId)?.name
      return compactExpense(expense, name)
    },
  }),

  defineTool({
    name: 'set_expenses_category',
    title: 'Move expenses to a category',
    description:
      'Move up to 200 specific expenses, given by id, to one category. Use this when the user points at particular expenses ("these are all travel"). For a rule that should apply to every matching expense, use categorize_expenses.',
    access: 'write',
    overwrites: true,
    input: {
      expenseIds: z.array(z.string().min(1)).min(1).max(200),
      category: categoryRef,
    },
    run: async (args, { user }) => {
      const category = findCategory(await loadCategories(user), args.category)
      const ids = [...new Set(args.expenseIds)]
      const result = await callRoute<{ updated: number }>(user, patchBulk, {
        method: 'PATCH',
        path: '/api/expenses/bulk',
        body: { ids, categoryId: category.id },
      })
      return {
        updated: result.updated,
        ...(result.updated < ids.length && { notFound: ids.length - result.updated }),
        category: category.name,
      }
    },
  }),

  defineTool({
    name: 'categorize_expenses',
    title: 'Categorise expenses by a rule',
    description:
      'Carry out one categorisation rule the user stated, such as "anything from Zepto is Grocery" or "Uber under 500 is Cabs". Give the rule as match (exactly one of nameContains, nameStartsWith, nameEquals; optional amount and date limits) and the destination category. By default it only looks at uncategorised expenses and only previews: show the user the count and sample, then call again with dryRun false to apply. Rules are not stored; call once per rule.',
    access: 'write',
    overwrites: true,
    input: {
      match: z.object({
        nameContains: nameText.optional().describe('Name contains this text, ignoring case'),
        nameStartsWith: nameText.optional().describe('Name starts with this text, ignoring case'),
        nameEquals: nameText.optional().describe('Name is exactly this text, ignoring case'),
        minAmount: amount.optional(),
        maxAmount: amount.optional(),
        from: dayInput.optional().describe(`On or after this day: ${DAY}`),
        to: dayInput.optional().describe(`On or before this day: ${DAY}`),
        fromCategory: categoryRef.optional().describe('Only expenses currently in this category'),
        onlyUncategorized: z
          .boolean()
          .default(true)
          .describe(
            'True (default) looks only at expenses in Unknown. Set false to re-sort expenses that already have a category'
          ),
      }),
      category: categoryRef.describe('Where matching expenses go'),
      dryRun: z
        .boolean()
        .default(true)
        .describe('True (default) only previews. Set false to apply after the user agrees'),
    },
    run: async ({ match, category, dryRun }, { user }) => {
      const conditions = (
        [
          ['contains', match.nameContains],
          ['startsWith', match.nameStartsWith],
          ['equals', match.nameEquals],
        ] as const
      ).filter((entry): entry is [(typeof entry)[0], string] => entry[1] !== undefined)
      if (conditions.length !== 1) {
        throw new ToolError(
          'Give exactly one of nameContains, nameStartsWith, or nameEquals in match.'
        )
      }
      const [kind, text] = conditions[0]
      const needle = text.toLowerCase()
      const nameMatches = (name: string) => {
        const value = name.trim().toLowerCase()
        if (kind === 'contains') return value.includes(needle)
        return kind === 'startsWith' ? value.startsWith(needle) : value === needle
      }

      const categories = await loadCategories(user)
      const destination = findCategory(categories, category)
      let sourceId: string | undefined
      if (match.fromCategory) sourceId = findCategory(categories, match.fromCategory).id
      else if (match.onlyUncategorized) sourceId = unknownCategory(categories).id

      const hits: ExpenseResponse[] = []
      let truncated = false
      for (let page = 1; ; page += 1) {
        const data = await callRoute<PaginatedResponse<ExpenseResponse>>(user, listExpenses, {
          path: '/api/expenses',
          query: {
            search: text,
            categoryId: sourceId,
            startDate: resolveOptionalDay(match.from, user),
            endDate: resolveOptionalDay(match.to, user),
            sortBy: 'date',
            sortOrder: 'desc',
            page,
            pageSize: SCAN_PAGE_SIZE,
          },
        })
        for (const expense of data.items) {
          if (expense.categoryId === destination.id || !nameMatches(expense.name)) continue
          if (match.minAmount !== undefined && expense.amount < match.minAmount) continue
          if (match.maxAmount !== undefined && expense.amount > match.maxAmount) continue
          hits.push(expense)
        }
        if (!data.hasMore) break
        if (page >= SCAN_MAX_PAGES) {
          truncated = true
          break
        }
      }

      const notes = truncated && {
        truncated: true,
        note: `Stopped after reading ${SCAN_PAGE_SIZE * SCAN_MAX_PAGES} expenses; narrow the dates and run again for the rest.`,
      }
      if (dryRun) {
        return {
          dryRun: true,
          matched: hits.length,
          category: destination.name,
          sample: hits.slice(0, SAMPLE_SIZE).map((expense) => compactExpense(expense)),
          ...notes,
          next: 'Nothing was changed. Show this to the user, then call again with dryRun false to apply.',
        }
      }

      let moved = 0
      for (let start = 0; start < hits.length; start += BULK_CHUNK) {
        const ids = hits.slice(start, start + BULK_CHUNK).map((expense) => expense.id)
        const result = await callRoute<{ updated: number }>(user, patchBulk, {
          method: 'PATCH',
          path: '/api/expenses/bulk',
          body: { ids, categoryId: destination.id },
        })
        moved += result.updated
      }
      return { dryRun: false, moved, category: destination.name, ...notes }
    },
  }),
]
