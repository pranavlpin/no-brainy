import { NextRequest } from 'next/server'
import { exchangeAuthCode, exchangeRefreshToken } from '@/lib/oauth/grants'
import { oauthError, oauthJson, preflight } from '@/lib/oauth/http'

/** Read token request parameters; clients send them form-encoded (RFC 6749 section 4.1.3). */
async function readParams(req: NextRequest): Promise<Record<string, string>> {
  const params: Record<string, string> = {}
  if ((req.headers.get('content-type') ?? '').includes('application/json')) {
    const body = (await req.json()) as Record<string, unknown>
    for (const [key, value] of Object.entries(body ?? {})) {
      if (typeof value === 'string') params[key] = value
    }
    return params
  }
  const form = await req.formData()
  form.forEach((value, key) => {
    if (typeof value === 'string') params[key] = value
  })
  return params
}

/** Token endpoint: exchanges an authorization code or rotates a refresh token. */
export async function POST(req: NextRequest) {
  let params: Record<string, string>
  try {
    params = await readParams(req)
  } catch {
    return oauthError('invalid_request', 'Request body could not be read')
  }

  try {
    if (params.grant_type === 'authorization_code') {
      const result = await exchangeAuthCode({
        code: params.code,
        clientId: params.client_id,
        redirectUri: params.redirect_uri,
        codeVerifier: params.code_verifier,
        resource: params.resource,
      })
      return result.ok ? oauthJson(result.body) : oauthError(result.error, result.description)
    }
    if (params.grant_type === 'refresh_token') {
      const result = await exchangeRefreshToken({
        refreshToken: params.refresh_token,
        clientId: params.client_id,
      })
      return result.ok ? oauthJson(result.body) : oauthError(result.error, result.description)
    }
    return oauthError(
      'unsupported_grant_type',
      'Supported grant types: authorization_code, refresh_token'
    )
  } catch (error) {
    console.error('[oauth/token]', error)
    return oauthError('server_error', 'Could not issue tokens', 500)
  }
}

export function OPTIONS() {
  return preflight()
}
