import { NextRequest } from 'next/server'
import { registerClient } from '@/lib/oauth/clients'
import { oauthError, oauthJson, preflight } from '@/lib/oauth/http'

/** Dynamic client registration (RFC 7591). Public: assistants register themselves here. */
export async function POST(req: NextRequest) {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return oauthError('invalid_client_metadata', 'Request body must be JSON')
  }
  try {
    const result = await registerClient(body)
    if (!result.ok) return oauthError(result.error, result.description, result.status)
    return oauthJson(result.body, 201)
  } catch (error) {
    console.error('[oauth/register]', error)
    return oauthError('server_error', 'Could not register the client', 500)
  }
}

export function OPTIONS() {
  return preflight()
}
