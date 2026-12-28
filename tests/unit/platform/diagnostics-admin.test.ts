// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const findFirst = vi.fn()
vi.mock('@/lib/prisma', () => ({ prisma: { user: { findFirst: (a: unknown) => findFirst(a) } } }))
vi.mock('@/lib/auth/options', () => ({ auth: vi.fn(async () => null) }))

import { adminEmails, isAdmin } from '@/lib/diagnostics/admin'

const owner = { id: 'u1', email: 'owner@example.com' }
const other = { id: 'u2', email: 'other@example.com' }

describe('who may see diagnostics', () => {
  beforeEach(() => {
    findFirst.mockReset().mockResolvedValue({ id: 'u1' })
    delete process.env.ADMIN_EMAILS
  })
  afterEach(() => {
    delete process.env.ADMIN_EMAILS
  })

  it('reads the list from ADMIN_EMAILS, trimmed and lower-cased', () => {
    expect(adminEmails(' Owner@Example.com , second@example.com ,, ')).toEqual([
      'owner@example.com',
      'second@example.com',
    ])
    expect(adminEmails(undefined)).toEqual([])
    expect(adminEmails('  ')).toEqual([])
  })

  it('lets in the listed emails, whatever their case, and nobody else', async () => {
    process.env.ADMIN_EMAILS = 'Other@Example.com'
    expect(await isAdmin(other)).toBe(true)
    expect(await isAdmin({ id: 'u2', email: 'OTHER@example.COM' })).toBe(true)
    expect(await isAdmin(owner)).toBe(false)
    expect(findFirst).not.toHaveBeenCalled()
  })

  it('falls back to the first account created when the list is not set', async () => {
    expect(await isAdmin(owner)).toBe(true)
    expect(await isAdmin(other)).toBe(false)
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: { createdAt: 'asc' } })
    )
  })

  it('lets nobody in when there are no accounts', async () => {
    findFirst.mockResolvedValue(null)
    expect(await isAdmin(owner)).toBe(false)
  })
})
