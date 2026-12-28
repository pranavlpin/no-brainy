import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { GET as listInbox, POST as postCapture } from '@/app/api/inbox/route'
import { callRoute } from '@/lib/mcp/call-route'
import { compactCapture } from '@/lib/mcp/shape'
import { defineTool } from '@/lib/mcp/tool'
import type { PaginatedResponse } from '@/lib/types/api'
import type { CaptureResponse } from '@/lib/types/inbox'

/** Tools for the inbox: quick capture now, sorting later in the app. */
export const captureTools = [
  defineTool({
    name: 'capture',
    title: 'Capture to inbox',
    description:
      "Drop a raw thought, link, or reminder into the user's inbox to sort later in NoBrainy. Use this when the user says to remember or save something without saying what kind of item it is; use create_task or create_note when the kind is clear.",
    access: 'write',
    input: {
      content: z.string().trim().min(1).max(30000),
      sourceUrl: z.string().url().optional().describe('A web link the capture is about'),
      requestId: z
        .string()
        .uuid()
        .optional()
        .describe('Reuse the same UUID when retrying, so the capture is saved once'),
    },
    run: async (args, { user }) => {
      const capture = await callRoute<CaptureResponse>(user, postCapture, {
        method: 'POST',
        path: '/api/inbox',
        body: {
          content: args.content,
          clientRequestId: args.requestId ?? randomUUID(),
          sourceUrl: args.sourceUrl,
        },
      })
      return compactCapture(capture)
    },
  }),

  defineTool({
    name: 'list_inbox',
    title: 'List inbox captures',
    description:
      "List captures waiting in the user's inbox (default), or those set aside as someday, processed, or archived. Use this to review what was captured before turning items into tasks or notes.",
    access: 'read',
    input: {
      state: z.enum(['inbox', 'someday', 'processed', 'archived', 'all']).default('inbox'),
      search: z.string().max(500).optional(),
      page: z.number().int().min(1).default(1),
      pageSize: z.number().int().min(1).max(100).default(30),
    },
    run: async (args, { user }) => {
      const data = await callRoute<PaginatedResponse<CaptureResponse>>(user, listInbox, {
        path: '/api/inbox',
        query: args,
      })
      return {
        items: data.items.map(compactCapture),
        total: data.total,
        page: data.page,
        hasMore: data.hasMore,
      }
    },
  }),
]
