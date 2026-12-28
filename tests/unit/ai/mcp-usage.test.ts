// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { ToolError } from '@/lib/mcp/call-route'
import {
  compareTotals,
  connectionStatus,
  errorKindOf,
  fillDays,
  settleCalls,
  successRate,
  toTotals,
  usagePeriod,
} from '@/lib/mcp/usage'

const TZ = 'Asia/Kolkata'
// 01:30 on 2026-12-29 in Asia/Kolkata, still 2026-12-28 in UTC.
const NOW = new Date('2026-12-28T20:00:00Z')

describe('usagePeriod', () => {
  it('ends on today in the user’s timezone and starts at that zone’s midnight', () => {
    const period = usagePeriod(7, TZ, NOW)
    expect(period.days).toEqual([
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
      '2026-12-28',
      '2026-12-29',
    ])
    expect(period.start.toISOString()).toBe('2026-12-22T18:30:00.000Z')
    expect(period.end.toISOString()).toBe(NOW.toISOString())
  })

  it('gives a previous period of the same length, ending where this one starts', () => {
    const period = usagePeriod(30, TZ, NOW)
    expect(period.days).toHaveLength(30)
    expect(period.days[0]).toBe('2026-11-30')
    expect(period.start.toISOString()).toBe('2026-11-29T18:30:00.000Z')
    expect(period.previousStart.toISOString()).toBe('2026-10-30T18:30:00.000Z')
  })
})

describe('fillDays', () => {
  it('returns one entry per day in order, with zeros for days without calls', () => {
    const days = ['2026-12-27', '2026-12-28', '2026-12-29']
    const rows = [
      { date: '2026-12-29', calls: 4, failures: 1 },
      { date: '2026-12-27', calls: 2, failures: 0 },
      { date: '2026-12-01', calls: 9, failures: 9 },
    ]
    expect(fillDays(days, rows)).toEqual([
      { date: '2026-12-27', calls: 2, failures: 0 },
      { date: '2026-12-28', calls: 0, failures: 0 },
      { date: '2026-12-29', calls: 4, failures: 1 },
    ])
  })
})

describe('successRate and toTotals', () => {
  it('is the share of calls that did not fail, to one decimal', () => {
    expect(successRate(200, 3)).toBe(98.5)
    expect(successRate(4, 4)).toBe(0)
    expect(successRate(3, 0)).toBe(100)
  })

  it('is unknown when there were no calls', () => {
    expect(successRate(0, 0)).toBeNull()
  })

  it('rounds timings to whole milliseconds and treats a missing row as no calls', () => {
    expect(toTotals({ calls: 120, failures: 6, medianMs: 180.4, p95Ms: 949.6 })).toEqual({
      calls: 120,
      failures: 6,
      successRate: 95,
      medianMs: 180,
      p95Ms: 950,
    })
    expect(toTotals(undefined)).toEqual({
      calls: 0,
      failures: 0,
      successRate: null,
      medianMs: null,
      p95Ms: null,
    })
  })
})

describe('compareTotals', () => {
  const current = toTotals({ calls: 120, failures: 6, medianMs: 180, p95Ms: 950 })
  const previous = toTotals({ calls: 100, failures: 10, medianMs: 200, p95Ms: 1000 })

  it('gives counts and timings as a percentage change and the success rate in points', () => {
    expect(compareTotals(current, previous)).toEqual({
      calls: 20,
      successRate: 5,
      medianMs: -10,
      p95Ms: -5,
    })
  })

  it('has nothing to compare with when the previous period was empty', () => {
    expect(compareTotals(current, toTotals(undefined))).toEqual({
      calls: null,
      successRate: null,
      medianMs: null,
      p95Ms: null,
    })
  })
})

describe('errorKindOf', () => {
  it('calls a failure the assistant can correct refused', () => {
    expect(errorKindOf(new ToolError('There is no expense category called "Pets".'))).toBe(
      'refused'
    )
  })

  it('calls a failure inside NoBrainy internal', () => {
    expect(errorKindOf(new ToolError('NoBrainy could not complete this request.', true))).toBe(
      'internal'
    )
    expect(errorKindOf(new TypeError('boom'))).toBe('internal')
    expect(errorKindOf('boom')).toBe('internal')
  })
})

describe('settleCalls', () => {
  it('keeps the outcome of every call that reached its tool', () => {
    const outcomes = [
      { tool: 'add_task', ok: true, durationMs: 40 },
      { tool: 'add_expense', ok: false, errorKind: 'refused' as const, durationMs: 12 },
    ]
    expect(settleCalls(['add_task', 'add_expense'], outcomes, 80)).toEqual(outcomes)
  })

  it('records a call that never reached its tool as a validation failure', () => {
    expect(settleCalls(['add_expense'], [], 7)).toEqual([
      { tool: 'add_expense', ok: false, errorKind: 'validation', durationMs: 7 },
    ])
  })

  it('pairs repeated calls to one tool in order', () => {
    const reached = [{ tool: 'add_task', ok: true, durationMs: 30 }]
    expect(settleCalls(['add_task', 'add_task'], reached, 50)).toEqual([
      { tool: 'add_task', ok: true, durationMs: 30 },
      { tool: 'add_task', ok: false, errorKind: 'validation', durationMs: 50 },
    ])
  })
})

describe('connectionStatus', () => {
  const now = new Date('2026-12-28T06:00:00Z')
  const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000)

  it('is active when used in the last five minutes', () => {
    expect(
      connectionStatus({ revokedAt: null, lastUsedAt: minutesAgo(2), usable: true }, now)
    ).toBe('active')
  })

  it('is connected when used earlier than that', () => {
    expect(
      connectionStatus({ revokedAt: null, lastUsedAt: minutesAgo(120), usable: true }, now)
    ).toBe('connected')
  })

  it('is never used when it has not made a call', () => {
    expect(connectionStatus({ revokedAt: null, lastUsedAt: null, usable: true }, now)).toBe(
      'never_used'
    )
  })

  it('is disconnected when revoked, however recently it was used', () => {
    expect(
      connectionStatus({ revokedAt: minutesAgo(1), lastUsedAt: minutesAgo(2), usable: false }, now)
    ).toBe('disconnected')
  })

  it('is disconnected when its tokens have lapsed', () => {
    expect(
      connectionStatus({ revokedAt: null, lastUsedAt: minutesAgo(2), usable: false }, now)
    ).toBe('disconnected')
  })
})
