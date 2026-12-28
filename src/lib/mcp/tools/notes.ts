import { z } from 'zod'
import { GET as getNote, PUT as putNote } from '@/app/api/notes/[id]/route'
import { GET as listNotes, POST as postNote } from '@/app/api/notes/route'
import { callRoute, ToolError } from '@/lib/mcp/call-route'
import { compactNote } from '@/lib/mcp/shape'
import { defineTool } from '@/lib/mcp/tool'
import type { PaginatedResponse } from '@/lib/types/api'
import type { NoteResponse } from '@/lib/types/notes'

const notePath = (id: string) => `/api/notes/${encodeURIComponent(id)}`

/** Tools for reading and changing notes. */
export const noteTools = [
  defineTool({
    name: 'search_notes',
    title: 'Search notes',
    description:
      'Find notes by text in the title or body, by tags, or list the most recently updated notes when no filter is given. Returns a short snippet of each note; call get_note for the full text.',
    access: 'read',
    input: {
      query: z.string().optional().describe('Text to find in titles and bodies'),
      tags: z.array(z.string()).optional().describe('Notes carrying any of these tags'),
      pinnedOnly: z.boolean().optional().describe('True to list only pinned notes'),
      page: z.number().int().min(1).default(1),
      pageSize: z.number().int().min(1).max(50).default(20),
    },
    run: async (args, { user }) => {
      const data = await callRoute<PaginatedResponse<NoteResponse>>(user, listNotes, {
        path: '/api/notes',
        query: {
          search: args.query,
          tags: args.tags?.join(','),
          isPinned: args.pinnedOnly ? 'true' : undefined,
          page: args.page,
          pageSize: args.pageSize,
        },
      })
      return {
        notes: data.items.map((note) => compactNote(note)),
        total: data.total,
        page: data.page,
        hasMore: data.hasMore,
      }
    },
  }),

  defineTool({
    name: 'get_note',
    title: 'Get a note',
    description:
      'Get one note by id with its full Markdown body. Use search_notes or search to find the id first.',
    access: 'read',
    input: { id: z.string().min(1) },
    run: async ({ id }, { user }) => {
      const note = await callRoute<NoteResponse>(user, getNote, { path: notePath(id) })
      return compactNote(note, true)
    },
  }),

  defineTool({
    name: 'create_note',
    title: 'Create a note',
    description:
      'Save a new note. The body is Markdown. Use this for reference material, meeting notes, summaries, and anything the user wants to keep; use capture instead for a raw thought to sort later.',
    access: 'write',
    input: {
      title: z.string().trim().max(500).optional(),
      contentMd: z.string().optional().describe('Markdown body'),
      tags: z.array(z.string()).optional(),
      pinned: z.boolean().optional(),
    },
    run: async (args, { user }) => {
      if (!args.title && !args.contentMd?.trim()) {
        throw new ToolError('A note needs a title or some content.')
      }
      const note = await callRoute<NoteResponse>(user, postNote, {
        method: 'POST',
        path: '/api/notes',
        body: {
          title: args.title,
          contentMd: args.contentMd,
          tags: args.tags,
          isPinned: args.pinned,
        },
      })
      return compactNote(note)
    },
  }),

  defineTool({
    name: 'update_note',
    title: 'Update a note',
    description:
      'Change a note. To add to a note, send appendMd: it is added to the end and the existing text is kept. Send contentMd only to replace the whole body, after reading it with get_note. title, tags, and pinned change only when sent.',
    access: 'write',
    overwrites: true,
    input: {
      id: z.string().min(1),
      title: z.string().trim().max(500).optional(),
      contentMd: z.string().optional().describe('Replaces the whole Markdown body'),
      appendMd: z.string().min(1).optional().describe('Markdown added to the end of the note'),
      tags: z.array(z.string()).optional().describe('Replaces all tags'),
      pinned: z.boolean().optional(),
    },
    run: async ({ id, appendMd, pinned, ...fields }, { user }) => {
      if (appendMd !== undefined && fields.contentMd !== undefined) {
        throw new ToolError(
          'Send either contentMd (replace) or appendMd (add to the end), not both.'
        )
      }
      const body: Record<string, unknown> = { ...fields, isPinned: pinned }
      if (appendMd !== undefined) {
        const existing = await callRoute<NoteResponse>(user, getNote, { path: notePath(id) })
        const before = existing.contentMd.trimEnd()
        body.contentMd = before ? `${before}\n\n${appendMd}` : appendMd
        // Refuse to overwrite an edit made between the read and this write.
        body.expectedUpdatedAt = existing.updatedAt
      }
      if (Object.values(body).every((value) => value === undefined)) {
        throw new ToolError('Nothing to change: send at least one field besides id.')
      }
      const note = await callRoute<NoteResponse>(user, putNote, {
        method: 'PUT',
        path: notePath(id),
        body,
      })
      return compactNote(note)
    },
  }),
]
