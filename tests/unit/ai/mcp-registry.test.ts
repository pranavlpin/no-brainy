// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/auth/options', () => ({ auth: vi.fn(async () => null) }))

import { ALL_TOOLS } from '@/lib/mcp/registry'

const READ = [
  'get_today',
  'list_tasks',
  'get_task',
  'search_notes',
  'get_note',
  'list_goals',
  'list_projects',
  'list_inbox',
  'search',
  'list_expense_categories',
  'list_expenses',
  'get_expense_summary',
]
const WRITE = [
  'create_task',
  'update_task',
  'create_note',
  'update_note',
  'plan_today',
  'triage_task',
  'capture',
  'add_expense',
  'add_expenses',
  'update_expense',
  'set_expenses_category',
  'categorize_expenses',
]

describe('MCP tool registry', () => {
  it('registers exactly the 24 planned tools, each once', () => {
    const names = ALL_TOOLS.map((tool) => tool.name)
    expect([...names].sort()).toEqual([...READ, ...WRITE].sort())
    expect(new Set(names).size).toBe(24)
  })

  it('marks every tool as read or write, matching the plan', () => {
    const byName = new Map(ALL_TOOLS.map((tool) => [tool.name, tool]))
    for (const name of READ) expect(byName.get(name)?.access, name).toBe('read')
    for (const name of WRITE) expect(byName.get(name)?.access, name).toBe('write')
  })

  it('gives every tool a snake_case name, a title, a real description, and an input shape', () => {
    for (const tool of ALL_TOOLS) {
      expect(tool.name).toMatch(/^[a-z]+(_[a-z]+)*$/)
      expect(tool.title.length, tool.name).toBeGreaterThan(2)
      expect(tool.description.length, tool.name).toBeGreaterThan(30)
      expect(typeof tool.input, tool.name).toBe('object')
      expect(typeof tool.run, tool.name).toBe('function')
    }
  })

  it('exposes nothing that deletes', () => {
    for (const tool of ALL_TOOLS) {
      expect(tool.name).not.toMatch(/delete|remove|destroy/)
    }
  })
})
