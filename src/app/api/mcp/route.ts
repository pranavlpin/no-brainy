import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { NextRequest } from 'next/server'
import { WRITE_TOOL_NAMES } from '@/lib/mcp/registry'
import { buildServer } from '@/lib/mcp/server'
import { CORS_HEADERS, preflight } from '@/lib/oauth/http'
import { hasScope, SCOPE_WRITE, SUPPORTED_SCOPES } from '@/lib/oauth/scopes'
import { verifyAccessToken } from '@/lib/oauth/tokens'
import { resourceMetadataUrl } from '@/lib/oauth/urls'

export const dynamic = 'force-dynamic'

/** `WWW-Authenticate: Bearer ...` value; clients read it to find where to sign in (RFC 9728). */
function challenge(params: Record<string, string>): string {
  const all = {
    ...params,
    scope: SUPPORTED_SCOPES.join(' '),
    resource_metadata: resourceMetadataUrl(),
  }
  return `Bearer ${Object.entries(all)
    .map(([key, value]) => `${key}="${value}"`)
    .join(', ')}`
}

function rpcError(
  status: number,
  code: number,
  message: string,
  headers: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify({ jsonrpc: '2.0', error: { code, message }, id: null }), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', ...headers },
  })
}

/** Name of a write tool this request tries to call, if any. */
function requestedWriteTool(body: unknown): string | null {
  const messages = Array.isArray(body) ? body : [body]
  for (const message of messages) {
    const call = message as { method?: unknown; params?: { name?: unknown } } | null
    const name = call?.params?.name
    if (call?.method === 'tools/call' && typeof name === 'string' && WRITE_TOOL_NAMES.has(name)) {
      return name
    }
  }
  return null
}

/**
 * The MCP endpoint (Streamable HTTP, stateless). Assistants such as Claude
 * and ChatGPT call it with an OAuth bearer token issued by this app; the
 * session cookie is never accepted here.
 */
export async function POST(req: NextRequest) {
  const bearer = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get('authorization') ?? '')
  const auth = bearer ? await verifyAccessToken(bearer[1]) : null
  if (!auth) {
    return rpcError(401, -32001, 'Sign in to NoBrainy to use this connector.', {
      'WWW-Authenticate': challenge(
        bearer
          ? {
              error: 'invalid_token',
              error_description: 'The access token is expired, revoked, or unknown',
            }
          : {}
      ),
    })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return rpcError(400, -32700, 'Parse error: Invalid JSON')
  }

  const writeTool = requestedWriteTool(body)
  if (writeTool && !hasScope(auth.scope, SCOPE_WRITE)) {
    return rpcError(403, -32003, `Write access is needed to use ${writeTool}.`, {
      'WWW-Authenticate': challenge({
        error: 'insufficient_scope',
        error_description: `Write access is needed to use ${writeTool}`,
      }),
    })
  }

  const server = buildServer(auth)
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  try {
    await server.connect(transport)
    const res = await transport.handleRequest(req, { parsedBody: body })
    const headers = new Headers(res.headers)
    for (const [key, value] of Object.entries(CORS_HEADERS)) headers.set(key, value)
    return new Response(res.body, { status: res.status, headers })
  } catch (error) {
    console.error('[mcp]', error)
    return rpcError(500, -32603, 'Internal error')
  } finally {
    void server.close().catch(() => undefined)
  }
}

const methodNotAllowed = () =>
  rpcError(405, -32000, 'Method not allowed. This endpoint accepts POST only.', { Allow: 'POST' })

/** No server-initiated stream is offered; the spec answer for that is 405. */
export async function GET() {
  return methodNotAllowed()
}

/** Stateless: there is no session to end. */
export async function DELETE() {
  return methodNotAllowed()
}

export function OPTIONS() {
  return preflight()
}
