/** Shared helpers for driving `POST /api/mcp` in tests the way an assistant would. */
import { NextRequest } from 'next/server'
import { seedConnection, type OAuthDb } from './oauth-db'

type PostHandler = (req: NextRequest) => Promise<Response>

/** A JSON-RPC request to the MCP endpoint, optionally with a bearer token. */
export function mcpRequest(body: unknown, token?: string, headers: Record<string, string> = {}) {
  return new NextRequest('https://nobrainy.com/api/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: JSON.stringify(body),
  })
}

/** Send one JSON-RPC call and parse the JSON response body. */
export async function rpc(
  POST: PostHandler,
  token: string | undefined,
  method: string,
  params?: unknown
) {
  const res = await POST(mcpRequest({ jsonrpc: '2.0', id: 1, method, params }, token))
  const text = await res.text()
  return { res, body: text ? JSON.parse(text) : null }
}

/** Call a tool and unwrap its single text result (parsed as JSON when it is JSON). */
export async function callTool(
  POST: PostHandler,
  token: string,
  name: string,
  args: Record<string, unknown> = {}
) {
  const { res, body } = await rpc(POST, token, 'tools/call', { name, arguments: args })
  const result = body?.result
  const text: string = result?.content?.[0]?.text ?? ''
  let data: any
  try {
    data = JSON.parse(text)
  } catch {
    data = undefined
  }
  return { status: res.status, isError: Boolean(result?.isError), text, data, body }
}

/** Seed the owner with a live connection and return a valid access token for it. */
export async function connect(db: OAuthDb, scope = 'nobrainy:read nobrainy:write') {
  const { grant } = await seedConnection(db, scope)
  const { issueTokenPair } = await import('@/lib/oauth/tokens')
  const pair = await issueTokenPair(grant.id as string, scope)
  return { token: pair.access_token, grantId: grant.id as string }
}

/** A full Prisma task row with sensible defaults. */
export function taskRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 't1',
    userId: 'u1',
    parentTaskId: null,
    goalId: null,
    projectId: null,
    title: 'Write report',
    descriptionMd: '',
    priority: 'medium',
    status: 'pending',
    tags: [],
    dueDate: null,
    completedAt: null,
    isRecurring: false,
    rrule: null,
    quadrant: null,
    orderIndex: 0,
    plannedDate: null,
    estimatedMinutes: null,
    effort: null,
    context: null,
    priorityRank: 2,
    createdAt: new Date('2026-12-20T05:00:00Z'),
    updatedAt: new Date('2026-12-21T05:00:00Z'),
    ...overrides,
  }
}

/** A full Prisma note row with sensible defaults. */
export function noteRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'n1',
    userId: 'u1',
    title: 'Alpha notes',
    contentMd: 'Hello',
    tags: [],
    isPinned: false,
    isPublic: false,
    shareId: null,
    isDeleted: false,
    deletedAt: null,
    wordCount: 1,
    createdAt: new Date('2026-12-20T05:00:00Z'),
    updatedAt: new Date('2026-12-21T05:00:00Z'),
    ...overrides,
  }
}
