// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { monthInput, monthRange, resolveMonth } from '@/lib/mcp/dates'
import type { AuthUser } from '@/lib/types/auth'

const user = { timezone: 'Asia/Kolkata' } as AuthUser

describe('MCP month inputs', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // 01:30 on 1 January 2027 in Asia/Kolkata, still 31 December 2026 in UTC.
    vi.setSystemTime(new Date('2026-12-31T20:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('resolves this month and last month in the user’s timezone', () => {
    expect(resolveMonth('this_month', user)).toBe('2027-01')
    expect(resolveMonth('last_month', user)).toBe('2026-12')
    expect(resolveMonth('2026-03', user)).toBe('2026-03')
  })

  it('gives the first and last day of a month', () => {
    expect(monthRange('2026-12')).toEqual({ start: '2026-12-01', end: '2026-12-31' })
    expect(monthRange('2026-02')).toEqual({ start: '2026-02-01', end: '2026-02-28' })
    expect(monthRange('2028-02')).toEqual({ start: '2028-02-01', end: '2028-02-29' })
  })

  it('accepts a real month or a keyword and refuses anything else', () => {
    for (const value of ['2026-01', '2026-12', 'this_month', 'last_month']) {
      expect(monthInput.safeParse(value).success, value).toBe(true)
    }
    for (const value of ['2026-13', '2026-1', '2026-00', 'next_month', '2026-12-01']) {
      expect(monthInput.safeParse(value).success, value).toBe(false)
    }
  })
})
