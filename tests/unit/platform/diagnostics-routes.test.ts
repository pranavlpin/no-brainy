// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { routePattern } from '@/lib/diagnostics/routes'

describe('routePattern', () => {
  it('replaces record ids with a placeholder', () => {
    expect(routePattern('/api/tasks/cmy7x2k9d0001abcd1234efgh')).toBe('/api/tasks/[id]')
    expect(routePattern('/notes/550e8400-e29b-41d4-a716-446655440000')).toBe('/notes/[id]')
    expect(routePattern('/api/decks/42/cards/7')).toBe('/api/decks/[id]/cards/[id]')
    expect(routePattern('/share/V1StGXR8_Z5jdHi6B-myT')).toBe('/share/[id]')
  })

  it('replaces dates, months, and weeks', () => {
    expect(routePattern('/planner/2026-12-28')).toBe('/planner/[date]')
    expect(routePattern('/api/expenses/summary/2026-12')).toBe('/api/expenses/summary/[month]')
    expect(routePattern('/api/reviews/2026-W52')).toBe('/api/reviews/[week]')
  })

  it('drops the query string, the fragment, and the origin', () => {
    expect(routePattern('/api/tasks?status=open&search=my%20secret')).toBe('/api/tasks')
    expect(routePattern('https://nobrainy.com/notes/new#top')).toBe('/notes/new')
    expect(routePattern('/api/search?q=salary')).not.toContain('salary')
  })

  it('leaves ordinary paths alone', () => {
    expect(routePattern('/')).toBe('/')
    expect(routePattern('/settings/theme-builder')).toBe('/settings/theme-builder')
    expect(routePattern('/.well-known/oauth-authorization-server')).toBe(
      '/.well-known/oauth-authorization-server'
    )
    expect(routePattern('/api/expenses/summary/')).toBe('/api/expenses/summary')
  })

  it('never returns something long or empty', () => {
    expect(routePattern('')).toBe('/')
    expect(routePattern(`/${'a'.repeat(500)}/${'b'.repeat(500)}`).length).toBeLessThanOrEqual(200)
  })
})
