// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createOAuthDb } from './oauth-db'
import { callTool, connect, noteRow } from './mcp-client'

const db = createOAuthDb()
const note = {
  create: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
  findFirst: vi.fn(),
  update: vi.fn(),
}
const noteLink = { findMany: vi.fn() }
vi.mock('@/lib/prisma', () => ({ prisma: { ...db, note, noteLink } }))
vi.mock('@/lib/auth/options', () => ({ auth: vi.fn(async () => null) }))

let token = ''
const merge = async ({ data }: { data: Record<string, unknown> }) => ({ ...noteRow(), ...data })

describe('MCP note tools', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-28T06:00:00Z'))
    process.env.NEXTAUTH_URL = 'https://nobrainy.com'
    db.reset()
    for (const fn of Object.values(note)) fn.mockReset()
    noteLink.findMany.mockReset().mockResolvedValue([])
    token = (await connect(db)).token
  })
  afterEach(() => vi.useRealTimers())

  it('create_note saves under the token user and counts words through the shared route', async () => {
    note.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) =>
      noteRow({ id: 'n-new', ...data })
    )
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'create_note', {
      title: 'Meeting',
      contentMd: 'one two three',
      tags: ['work'],
    })
    expect(out.isError).toBe(false)
    expect(note.create.mock.calls[0][0].data).toMatchObject({
      userId: 'u1',
      title: 'Meeting',
      contentMd: 'one two three',
      tags: ['work'],
      wordCount: 3,
    })
    expect(out.data).toMatchObject({ id: 'n-new', title: 'Meeting', tags: ['work'], wordCount: 3 })
  })

  it('search_notes returns snippets, never whole bodies', async () => {
    const long = 'alpha '.repeat(200)
    note.findMany.mockResolvedValue([noteRow({ contentMd: long, wordCount: 200 })])
    note.count.mockResolvedValue(1)
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'search_notes', { query: 'alpha', tags: ['idea'] })
    expect(out.isError).toBe(false)
    const where = note.findMany.mock.calls[0][0].where
    expect(where).toMatchObject({ userId: 'u1', isDeleted: false, tags: { hasSome: ['idea'] } })
    expect(where.OR).toHaveLength(2)
    expect(out.data.total).toBe(1)
    expect(out.data.notes[0]).not.toHaveProperty('contentMd')
    expect(out.data.notes[0].snippet.length).toBeLessThan(260)
  })

  it('get_note returns the full Markdown', async () => {
    note.findFirst.mockResolvedValue({
      ...noteRow({ contentMd: '# Title\n\nBody' }),
      noteLinks: [],
    })
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'get_note', { id: 'n1' })
    expect(out.isError).toBe(false)
    expect(note.findFirst.mock.calls[0][0].where).toMatchObject({ id: 'n1', userId: 'u1' })
    expect(out.data.contentMd).toBe('# Title\n\nBody')
  })

  it('update_note with appendMd adds to the end of the stored note', async () => {
    note.findFirst.mockResolvedValue({ ...noteRow({ contentMd: 'Hello' }), noteLinks: [] })
    note.update.mockImplementation(merge)
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'update_note', { id: 'n1', appendMd: 'More thoughts' })
    expect(out.isError).toBe(false)
    const data = note.update.mock.calls[0][0].data
    expect(data.contentMd).toBe('Hello\n\nMore thoughts')
    expect(data.wordCount).toBe(3)
    expect(out.data).toMatchObject({ id: 'n1', wordCount: 3 })
    expect(out.data).not.toHaveProperty('contentMd')
  })

  it('update_note with appendMd fails cleanly when the note changed in between', async () => {
    note.findFirst
      .mockResolvedValueOnce({ ...noteRow(), noteLinks: [] })
      .mockResolvedValueOnce(noteRow({ updatedAt: new Date('2026-12-28T05:59:00Z') }))
    const { POST } = await import('@/app/api/mcp/route')
    const out = await callTool(POST, token, 'update_note', { id: 'n1', appendMd: 'More' })
    expect(out.isError).toBe(true)
    expect(out.text).toMatch(/changed elsewhere/i)
    expect(note.update).not.toHaveBeenCalled()
  })

  it('update_note replaces fields and refuses contentMd together with appendMd', async () => {
    note.findFirst.mockResolvedValue(noteRow())
    note.update.mockImplementation(merge)
    const { POST } = await import('@/app/api/mcp/route')
    const both = await callTool(POST, token, 'update_note', {
      id: 'n1',
      contentMd: 'New',
      appendMd: 'More',
    })
    expect(both.isError).toBe(true)
    expect(note.update).not.toHaveBeenCalled()

    const out = await callTool(POST, token, 'update_note', {
      id: 'n1',
      title: 'Renamed',
      pinned: true,
    })
    expect(out.isError).toBe(false)
    expect(note.update.mock.calls[0][0].data).toEqual({ title: 'Renamed', isPinned: true })
  })
})
