// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { hasScope, resolveScope, SCOPE_READ, SCOPE_WRITE } from '@/lib/oauth/scopes'

describe('OAuth scopes', () => {
  it('treats a missing scope as full access', () => {
    expect(resolveScope(undefined)).toBe('nobrainy:read nobrainy:write')
    expect(resolveScope('  ')).toBe('nobrainy:read nobrainy:write')
  })

  it('keeps known scopes in a stable order and drops unknown ones', () => {
    expect(resolveScope('nobrainy:write offline_access nobrainy:read')).toBe(
      'nobrainy:read nobrainy:write'
    )
    expect(resolveScope('nobrainy:read')).toBe('nobrainy:read')
  })

  it('refuses a request that names only unknown scopes', () => {
    expect(resolveScope('admin')).toBeNull()
  })

  it('checks a granted scope string for one scope', () => {
    expect(hasScope('nobrainy:read nobrainy:write', SCOPE_WRITE)).toBe(true)
    expect(hasScope('nobrainy:read', SCOPE_WRITE)).toBe(false)
    expect(hasScope('nobrainy:read', SCOPE_READ)).toBe(true)
  })
})
