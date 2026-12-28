import { prisma } from '@/lib/prisma'
import { isValidChallenge } from '@/lib/oauth/pkce'
import { redirectUriMatches } from '@/lib/oauth/redirects'
import { resolveScope } from '@/lib/oauth/scopes'
import { AUTH_CODE_TTL_S, generateToken, hashToken } from '@/lib/oauth/tokens'
import { isMcpResource, issuerUrl, mcpResourceUrl } from '@/lib/oauth/urls'

/** Authorization request parameters that travel from the consent page to the decision. */
export const AUTHORIZE_PARAM_NAMES = [
  'response_type',
  'client_id',
  'redirect_uri',
  'scope',
  'state',
  'code_challenge',
  'code_challenge_method',
  'resource',
] as const

export type AuthorizeParams = Partial<Record<(typeof AUTHORIZE_PARAM_NAMES)[number], string>>

/** An authorization request that passed every check. */
export interface AuthorizeRequest {
  client: { id: string; name: string }
  redirectUri: string
  scope: string
  state?: string
  codeChallenge: string
  resource?: string
}

/**
 * Result of checking an authorization request. A bad client or redirect URI
 * must be shown to the user (`message`), never redirected; any other problem
 * is reported back to the client through its redirect URI (`redirectTo`).
 */
export type AuthorizeCheck =
  | { ok: true; request: AuthorizeRequest }
  | { ok: false; redirectTo: string }
  | { ok: false; message: string }

/** Keep only the known authorization parameters from a query or form. */
export function pickAuthorizeParams(
  source: (name: string) => string | null | undefined
): AuthorizeParams {
  const params: AuthorizeParams = {}
  for (const name of AUTHORIZE_PARAM_NAMES) {
    const value = source(name)
    if (typeof value === 'string' && value !== '') params[name] = value
  }
  return params
}

/**
 * Build the redirect back to the client. Every authorization response carries
 * `iss` (RFC 9207), including errors, as the server metadata promises.
 */
export function authorizeRedirect(
  redirectUri: string,
  params: Record<string, string | undefined>
): string {
  const url = new URL(redirectUri)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, value)
  }
  url.searchParams.set('iss', issuerUrl())
  return url.toString()
}

/** Validate an authorization request against the registered client (OAuth 2.1 with PKCE). */
export async function checkAuthorizeRequest(params: AuthorizeParams): Promise<AuthorizeCheck> {
  if (!params.client_id) return { ok: false, message: 'This request is missing its client id.' }
  const client = await prisma.oAuthClient.findUnique({ where: { id: params.client_id } })
  if (!client) {
    return {
      ok: false,
      message: 'This app is not registered with NoBrainy. Remove the connector and add it again.',
    }
  }
  const redirectUri = params.redirect_uri
  if (!redirectUri || !redirectUriMatches(client.redirectUris, redirectUri)) {
    return {
      ok: false,
      message: 'This request asks to return to an address the app did not register.',
    }
  }

  const fail = (error: string, description: string): AuthorizeCheck => ({
    ok: false,
    redirectTo: authorizeRedirect(redirectUri, {
      error,
      error_description: description,
      state: params.state,
    }),
  })

  if (params.response_type !== 'code') {
    return fail('unsupported_response_type', 'Only response_type=code is supported')
  }
  if (!params.code_challenge || !isValidChallenge(params.code_challenge)) {
    return fail('invalid_request', 'A PKCE code_challenge is required')
  }
  if (params.code_challenge_method !== 'S256') {
    return fail('invalid_request', 'code_challenge_method must be S256')
  }
  const scope = resolveScope(params.scope)
  if (!scope) return fail('invalid_scope', 'None of the requested scopes are supported')
  if (params.resource && !isMcpResource(params.resource)) {
    return fail('invalid_target', `resource must be ${mcpResourceUrl()}`)
  }

  return {
    ok: true,
    request: {
      client: { id: client.id, name: client.name },
      redirectUri,
      scope,
      state: params.state,
      codeChallenge: params.code_challenge,
      resource: params.resource,
    },
  }
}

/** Create a single-use authorization code for an approved request and return it. */
export async function createAuthCode(
  request: AuthorizeRequest,
  userId: string,
  now: Date = new Date()
): Promise<string> {
  const code = generateToken('nb_ac_')
  await prisma.oAuthAuthCode.create({
    data: {
      codeHash: hashToken(code),
      clientId: request.client.id,
      userId,
      redirectUri: request.redirectUri,
      codeChallenge: request.codeChallenge,
      scope: request.scope,
      resource: request.resource ?? null,
      expiresAt: new Date(now.getTime() + AUTH_CODE_TTL_S * 1000),
    },
  })
  return code
}
