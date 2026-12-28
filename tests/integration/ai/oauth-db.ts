/**
 * In-memory stand-in for the Prisma delegates the OAuth and MCP code uses.
 * It implements only the query shapes that code relies on: equality and
 * range filters, `include` for to-one relations, `none` and `some` for
 * to-many, and `groupBy` with a row count.
 */
type Row = Record<string, unknown>
type Where = Record<string, unknown>

interface ToOne {
  table: string
  fk: string
}
interface ToMany {
  table: string
  fk: string
}
interface TableConfig {
  one?: Record<string, ToOne>
  many?: Record<string, ToMany>
}

const CONFIG: Record<string, TableConfig> = {
  user: {},
  oAuthClient: { many: { grants: { table: 'oAuthGrant', fk: 'clientId' } } },
  oAuthAuthCode: { one: { client: { table: 'oAuthClient', fk: 'clientId' } } },
  oAuthGrant: {
    one: {
      user: { table: 'user', fk: 'userId' },
      client: { table: 'oAuthClient', fk: 'clientId' },
    },
    many: { tokens: { table: 'oAuthToken', fk: 'grantId' } },
  },
  oAuthToken: { one: { grant: { table: 'oAuthGrant', fk: 'grantId' } } },
  mcpToolCall: { one: { grant: { table: 'oAuthGrant', fk: 'grantId' } } },
}

const comparable = (value: unknown) => (value instanceof Date ? value.getTime() : value)
const same = (a: unknown, b: unknown) =>
  (a ?? null) === (b ?? null) || comparable(a) === comparable(b)

/** Build a fresh in-memory database with the OAuth tables and a `user` table. */
export function createOAuthDb() {
  const rows: Record<string, Row[]> = {}
  let counter = 0
  for (const name of Object.keys(CONFIG)) rows[name] = []

  function matches(table: string, row: Row, where: Where = {}): boolean {
    return Object.entries(where).every(([key, cond]) => {
      if (cond === undefined) return true
      const many = CONFIG[table].many?.[key]
      if (many) {
        const related = rows[many.table].filter((r) => r[many.fk] === row.id)
        const filter = cond as { none?: Where; some?: Where }
        if (filter.none && related.some((r) => matches(many.table, r, filter.none))) return false
        if (filter.some && !related.some((r) => matches(many.table, r, filter.some))) return false
        return true
      }
      const value = row[key]
      if (cond === null || typeof cond !== 'object' || cond instanceof Date)
        return same(value, cond)
      return Object.entries(cond as Record<string, unknown>).every(([op, arg]) => {
        const left = comparable(value) as number
        const right = comparable(arg) as number
        if (op === 'equals') return same(value, arg)
        if (op === 'not') return !same(value, arg)
        if (op === 'in') return (arg as unknown[]).some((a) => same(value, a))
        if (value == null) return false
        if (op === 'lt') return left < right
        if (op === 'lte') return left <= right
        if (op === 'gt') return left > right
        if (op === 'gte') return left >= right
        throw new Error(`oauth-db: unsupported operator ${op}`)
      })
    })
  }

  function withIncludes(table: string, row: Row, include?: Record<string, unknown>): Row {
    if (!include) return { ...row }
    const out: Row = { ...row }
    for (const [name, spec] of Object.entries(include)) {
      if (!spec) continue
      const one = CONFIG[table].one?.[name]
      if (!one) throw new Error(`oauth-db: unsupported include ${table}.${name}`)
      const target = rows[one.table].find((r) => r.id === row[one.fk])
      const nested = typeof spec === 'object' ? (spec as { include?: Record<string, unknown> }) : {}
      out[name] = target ? withIncludes(one.table, target, nested.include) : null
    }
    return out
  }

  function delegate(table: string) {
    const find = (where?: Where) => rows[table].filter((r) => matches(table, r, where))
    const insert = (data: Row) => {
      const row: Row = { id: `${table}_${++counter}`, createdAt: new Date(), ...data }
      rows[table].push(row)
      return row
    }
    return {
      create: async ({ data }: { data: Row }) => ({ ...insert(data) }),
      createMany: async ({ data }: { data: Row[] }) => ({ count: data.map(insert).length }),
      findUnique: async ({
        where,
        include,
      }: {
        where: Where
        include?: Record<string, unknown>
      }) => {
        const row = find(where)[0]
        return row ? withIncludes(table, row, include) : null
      },
      findFirst: async ({
        where,
        include,
      }: {
        where?: Where
        include?: Record<string, unknown>
      }) => {
        const row = find(where)[0]
        return row ? withIncludes(table, row, include) : null
      },
      findMany: async (
        args: {
          where?: Where
          include?: Record<string, unknown>
          orderBy?: Record<string, 'asc' | 'desc'>
          take?: number
        } = {}
      ) => {
        const found = find(args.where).map((r) => withIncludes(table, r, args.include))
        const [field, dir] = Object.entries(args.orderBy ?? {})[0] ?? []
        if (field) {
          found.sort((a, b) => {
            const diff = (comparable(a[field]) as number) - (comparable(b[field]) as number)
            return dir === 'desc' ? -diff : diff
          })
        }
        return args.take === undefined ? found : found.slice(0, args.take)
      },
      groupBy: async ({ by, where }: { by: string[]; where?: Where; _count?: unknown }) => {
        const groups = new Map<string, Row>()
        for (const row of find(where)) {
          const key = JSON.stringify(by.map((field) => row[field]))
          const group = groups.get(key) ?? {
            ...Object.fromEntries(by.map((field) => [field, row[field]])),
            _count: { _all: 0 },
          }
          ;(group._count as { _all: number })._all += 1
          groups.set(key, group)
        }
        return [...groups.values()]
      },
      count: async ({ where }: { where?: Where } = {}) => find(where).length,
      update: async ({ where, data }: { where: Where; data: Row }) => {
        const row = find(where)[0]
        if (!row) throw new Error(`oauth-db: ${table} row not found`)
        Object.assign(row, data)
        return { ...row }
      },
      updateMany: async ({ where, data }: { where?: Where; data: Row }) => {
        const found = find(where)
        for (const row of found) Object.assign(row, data)
        return { count: found.length }
      },
      deleteMany: async ({ where }: { where?: Where } = {}) => {
        const doomed = new Set(find(where))
        rows[table] = rows[table].filter((r) => !doomed.has(r))
        return { count: doomed.size }
      },
    }
  }

  const db = {
    user: delegate('user'),
    oAuthClient: delegate('oAuthClient'),
    oAuthAuthCode: delegate('oAuthAuthCode'),
    oAuthGrant: delegate('oAuthGrant'),
    oAuthToken: delegate('oAuthToken'),
    mcpToolCall: delegate('mcpToolCall'),
    $transaction: async (arg: unknown) =>
      typeof arg === 'function'
        ? (arg as (tx: unknown) => Promise<unknown>)(db)
        : Promise.all(arg as Promise<unknown>[]),
    /** Raw rows, for assertions. */
    rows,
    /** Empty every table. */
    reset() {
      for (const name of Object.keys(rows)) rows[name] = []
      counter = 0
    },
  }
  return db
}

export type OAuthDb = ReturnType<typeof createOAuthDb>

export const TEST_USER = {
  id: 'u1',
  email: 'owner@example.com',
  name: 'Owner',
  avatarUrl: null,
  provider: 'email',
  passwordHash: null,
  timezone: 'Asia/Kolkata',
  preferences: {},
  createdAt: new Date('2026-01-01T00:00:00Z'),
  lastActiveAt: new Date('2026-01-01T00:00:00Z'),
}

export const CLAUDE_CALLBACK = 'https://claude.ai/api/mcp/auth_callback'

/** Seed the owner, a registered client, and a live connection for it. */
export async function seedConnection(db: OAuthDb, scope = 'nobrainy:read nobrainy:write') {
  await db.user.create({ data: { ...TEST_USER } })
  const client = await db.oAuthClient.create({
    data: { name: 'Claude', redirectUris: [CLAUDE_CALLBACK] },
  })
  const grant = await db.oAuthGrant.create({
    data: { userId: TEST_USER.id, clientId: client.id, scope, lastUsedAt: null, revokedAt: null },
  })
  return { client, grant }
}
