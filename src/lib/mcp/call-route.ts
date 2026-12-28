import { NextRequest } from 'next/server'
import { runAsUser } from '@/lib/auth/principal'
import { publicOrigin } from '@/lib/oauth/urls'
import type { AuthUser } from '@/lib/types/auth'

/** A failure the assistant should read and can act on; becomes an `isError` tool result. */
export class ToolError extends Error {
  /** True when NoBrainy itself failed, so there is nothing for the assistant to correct. */
  readonly internal: boolean

  constructor(message: string, internal = false) {
    super(message)
    this.internal = internal
  }
}

type RouteHandler = (req: NextRequest) => Promise<Response> | Response

/** One in-process call to an API route handler. */
export interface RouteCall {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH'
  path: string
  query?: Record<string, string | number | boolean | null | undefined>
  body?: unknown
}

function detailText(details: unknown): string {
  if (!details || typeof details !== 'object') return ''
  const source =
    'fieldErrors' in details ? (details as { fieldErrors: unknown }).fieldErrors : details
  if (!source || typeof source !== 'object') return ''
  const parts = Object.entries(source as Record<string, unknown>)
    .filter(([, messages]) => Array.isArray(messages) && messages.length > 0)
    .map(([field, messages]) => `${field}: ${(messages as unknown[]).join(', ')}`)
  return parts.length > 0 ? ` (${parts.join('; ')})` : ''
}

function failureMessage(payload: unknown, status: number): string {
  const error = (payload as { error?: { message?: string; details?: unknown } } | null)?.error
  if (status >= 500 || !error?.message) {
    return 'NoBrainy could not complete this request. Try again.'
  }
  return `${error.message}${detailText(error.details)}`
}

/**
 * Call one of the app's own route handlers as `user` and return its `data`.
 * Tools go through the same handlers the web app uses, so every rule lives in
 * one place. A failed response is thrown as a `ToolError` carrying the route's
 * own message.
 */
export async function callRoute<T>(
  user: AuthUser,
  handler: RouteHandler,
  call: RouteCall
): Promise<T> {
  const url = new URL(call.path, publicOrigin())
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, String(value))
    }
  }
  const req = new NextRequest(url, {
    method: call.method ?? 'GET',
    ...(call.body !== undefined && {
      body: JSON.stringify(call.body),
      headers: { 'content-type': 'application/json' },
    }),
  })

  const res = await runAsUser(user, () => handler(req))
  let payload: unknown = null
  try {
    payload = await res.json()
  } catch {
    payload = null
  }
  const ok = res.ok && (payload as { success?: boolean } | null)?.success === true
  if (!ok) throw new ToolError(failureMessage(payload, res.status), res.status >= 500)
  return (payload as { data: T }).data
}
