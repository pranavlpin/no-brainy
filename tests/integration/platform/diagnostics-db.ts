/** Shared mocks for the administrator-only diagnostics routes. */
import { vi } from 'vitest'

export const OWNER = {
  id: 'u1',
  email: 'owner@example.com',
  name: 'Owner',
  avatarUrl: null,
  provider: 'email',
  timezone: 'Asia/Kolkata',
  preferences: {},
  createdAt: new Date('2026-01-01T00:00:00Z'),
  lastActiveAt: new Date('2026-01-01T00:00:00Z'),
}
export const GUEST = { ...OWNER, id: 'u2', email: 'guest@example.com' }

/** Build the mocked Prisma client; the first account (the administrator) is the owner. */
export function createDiagnosticsDb() {
  const queryRaw = vi.fn()
  const crashReport = {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    findFirst: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
    groupBy: vi.fn(),
    create: vi.fn(),
  }
  const users = new Map([
    [OWNER.id, OWNER],
    [GUEST.id, GUEST],
  ])
  const prisma = {
    user: {
      findUnique: vi.fn(
        async ({ where }: { where: { id: string } }) => users.get(where.id) ?? null
      ),
      findFirst: vi.fn(async () => ({ id: OWNER.id })),
    },
    perfSample: { createMany: vi.fn(async () => ({ count: 0 })), deleteMany: vi.fn() },
    crashReport,
    $queryRaw: (...args: unknown[]) => queryRaw(...args),
  }
  /** Answer each raw query from the first fragment its SQL contains. */
  const answer = (answers: [string, unknown[]][]) => {
    queryRaw.mockReset().mockImplementation(async (...args: unknown[]) => {
      const sql = (args[0] as readonly string[]).join('?')
      const match = answers.find(([fragment]) => sql.includes(fragment))
      if (!match) throw new Error(`unexpected query: ${sql}`)
      return match[1]
    })
  }
  const sqlOf = (call: unknown[]) => (call[0] as readonly string[]).join('?')
  return { prisma, queryRaw, crashReport, answer, sqlOf }
}
