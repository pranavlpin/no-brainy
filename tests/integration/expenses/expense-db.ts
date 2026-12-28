/**
 * In-memory stand-in for the `expense` and `expenseCategory` Prisma delegates,
 * covering the operations the expense routes use. Shared by the expense route
 * tests and the MCP expense tool tests.
 */
type Row = Record<string, any>

function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([key, cond]) => {
    const value = row[key]
    if (cond === undefined) return true
    if (cond === null || typeof cond !== 'object' || cond instanceof Date) return value === cond
    if ('in' in cond) return (cond.in as unknown[]).includes(value)
    if ('contains' in cond) {
      return String(value).toLowerCase().includes(String(cond.contains).toLowerCase())
    }
    if ('hasSome' in cond) return (cond.hasSome as string[]).some((tag) => value.includes(tag))
    if ('gte' in cond || 'lte' in cond) {
      const time = (value as Date).getTime()
      if (cond.gte && time < (cond.gte as Date).getTime()) return false
      if (cond.lte && time > (cond.lte as Date).getTime()) return false
      return true
    }
    return true
  })
}

export const CATEGORY_SEED = [
  { id: 'c-grocery', name: 'Grocery', slug: 'grocery' },
  { id: 'c-food', name: 'Food Order', slug: 'food-order' },
  { id: 'c-cabs', name: 'Cabs', slug: 'cabs' },
  { id: 'c-travel', name: 'Travel', slug: 'travel' },
  { id: 'c-shopping', name: 'Shopping', slug: 'shopping' },
  { id: 'c-unknown', name: 'Unknown', slug: 'unknown' },
]

/** Build a fresh in-memory expense store with its two delegates. */
export function createExpenseDb() {
  const rows = { category: [] as Row[], expense: [] as Row[] }
  let seq = 0
  const stamp = () => new Date()

  const withCategory = (row: Row, include?: Row) =>
    include?.category
      ? { ...row, category: rows.category.find((c) => c.id === row.categoryId) ?? null }
      : { ...row }

  const expenseCategory = {
    count: async ({ where }: Row = {}) => rows.category.filter((c) => matches(c, where)).length,
    createMany: async ({ data }: { data: Row[] }) => {
      for (const entry of data) {
        rows.category.push({
          id: `c-${entry.slug}`,
          createdAt: stamp(),
          updatedAt: stamp(),
          ...entry,
        })
      }
      return { count: data.length }
    },
    findMany: async ({ where, include }: Row = {}) =>
      rows.category
        .filter((c) => matches(c, where))
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((c) => ({
          ...c,
          ...(include?._count && {
            _count: { expenses: rows.expense.filter((e) => e.categoryId === c.id).length },
          }),
        })),
    findFirst: async ({ where }: Row = {}) => rows.category.find((c) => matches(c, where)) ?? null,
  }

  const expense = {
    findMany: async ({ where, orderBy, skip = 0, take, include }: Row = {}) => {
      const [[field, direction]] = Object.entries((orderBy ?? { date: 'desc' }) as Row)
      const sorted = rows.expense
        .filter((e) => matches(e, where))
        .sort((a, b) => {
          const left = a[field] instanceof Date ? a[field].getTime() : a[field]
          const right = b[field] instanceof Date ? b[field].getTime() : b[field]
          const order = left < right ? -1 : left > right ? 1 : 0
          return direction === 'asc' ? order : -order
        })
      return sorted
        .slice(skip, take === undefined ? undefined : skip + take)
        .map((e) => withCategory(e, include))
    },
    count: async ({ where }: Row = {}) => rows.expense.filter((e) => matches(e, where)).length,
    findFirst: async ({ where, include }: Row = {}) => {
      const found = rows.expense.find((e) => matches(e, where))
      return found ? withCategory(found, include) : null
    },
    create: async ({ data, include }: Row) => {
      seq += 1
      const row = {
        id: `e-new-${seq}`,
        tags: [],
        notes: null,
        source: 'manual',
        importRef: null,
        createdAt: stamp(),
        updatedAt: stamp(),
        ...data,
      }
      rows.expense.push(row)
      return withCategory(row, include)
    },
    createMany: async ({ data }: { data: Row[] }) => {
      for (const entry of data) await expense.create({ data: entry })
      return { count: data.length }
    },
    update: async ({ where, data }: Row) => {
      const row = rows.expense.find((e) => e.id === where.id)!
      for (const [key, value] of Object.entries(data as Row)) {
        if (value !== undefined) row[key] = value
      }
      row.updatedAt = stamp()
      return { ...row }
    },
    updateMany: async ({ where, data }: Row) => {
      const hit = rows.expense.filter((e) => matches(e, where))
      for (const row of hit) Object.assign(row, data)
      return { count: hit.length }
    },
    groupBy: async () => [],
  }

  return {
    expense,
    expenseCategory,
    rows,
    /** Clear everything and seed the owner's categories (and one for another user). */
    reset() {
      rows.expense.length = 0
      rows.category.length = 0
      seq = 0
      CATEGORY_SEED.forEach((category, index) => {
        rows.category.push({
          ...category,
          userId: 'u1',
          icon: 'tag',
          color: '#6B7280',
          isDefault: true,
          sortOrder: index,
          createdAt: new Date('2026-01-01T00:00:00Z'),
          updatedAt: new Date('2026-01-01T00:00:00Z'),
        })
      })
      rows.category.push({
        id: 'c-theirs',
        name: 'Private',
        slug: 'private',
        userId: 'u2',
        icon: 'tag',
        color: '#6B7280',
        isDefault: false,
        sortOrder: 0,
        createdAt: new Date('2026-01-01T00:00:00Z'),
        updatedAt: new Date('2026-01-01T00:00:00Z'),
      })
    },
    /** Add an expense row with sensible defaults. `date` is a `YYYY-MM-DD` key. */
    add(overrides: Row = {}) {
      const { date = '2026-12-10', ...rest } = overrides
      const row = {
        id: `e${rows.expense.length + 1}`,
        userId: 'u1',
        categoryId: 'c-unknown',
        name: 'Something',
        amount: 100,
        date: new Date(`${date}T00:00:00.000Z`),
        tags: [],
        notes: null,
        source: 'manual',
        importRef: null,
        createdAt: new Date('2026-12-10T05:00:00Z'),
        updatedAt: new Date('2026-12-10T05:00:00Z'),
        ...rest,
      }
      rows.expense.push(row)
      return row
    },
  }
}
