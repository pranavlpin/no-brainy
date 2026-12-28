// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { generateToken, hashToken } from '@/lib/oauth/tokens'

describe('OAuth tokens', () => {
  it('generates random, prefixed tokens', () => {
    const a = generateToken('nb_at_')
    const b = generateToken('nb_at_')
    expect(a).toMatch(/^nb_at_[A-Za-z0-9_-]{43}$/)
    expect(a).not.toBe(b)
  })

  it('hashes to a stable SHA-256 hex digest that does not contain the token', () => {
    const token = generateToken('nb_rt_')
    const hash = hashToken(token)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hashToken(token)).toBe(hash)
    expect(hash).not.toContain(token.slice(6))
    expect(hashToken(`${token}x`)).not.toBe(hash)
  })
})
