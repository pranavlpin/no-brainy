import { prisma } from '@/lib/prisma'
import { verifyPkce } from '@/lib/oauth/pkce'
import {
  hashToken,
  issueTokenPair,
  pruneExpired,
  REFRESH_REUSE_GRACE_S,
  revokeGrant,
  type TokenResponse,
} from '@/lib/oauth/tokens'
import { isMcpResource, mcpResourceUrl } from '@/lib/oauth/urls'

/** Outcome of a token request: a token response, or an RFC 6749 error code. */
export type GrantResult =
  { ok: true; body: TokenResponse } | { ok: false; error: string; description: string }

const fail = (error: string, description: string): GrantResult => ({
  ok: false,
  error,
  description,
})

/** Exchange an authorization code for tokens (authorization_code grant with PKCE). */
export async function exchangeAuthCode(
  input: {
    code?: string
    clientId?: string
    redirectUri?: string
    codeVerifier?: string
    resource?: string
  },
  now: Date = new Date()
): Promise<GrantResult> {
  const { code, clientId, redirectUri, codeVerifier, resource } = input
  if (!code || !clientId || !redirectUri || !codeVerifier) {
    return fail('invalid_request', 'code, client_id, redirect_uri, and code_verifier are required')
  }
  const row = await prisma.oAuthAuthCode.findUnique({ where: { codeHash: hashToken(code) } })
  if (!row) return fail('invalid_grant', 'Unknown authorization code')
  if (row.consumedAt) {
    // A code presented twice may have been stolen: undo what the first use granted.
    if (row.grantId) await revokeGrant(row.grantId, now)
    return fail('invalid_grant', 'Authorization code was already used')
  }
  if (row.expiresAt <= now) return fail('invalid_grant', 'Authorization code expired')
  if (row.clientId !== clientId) {
    return fail('invalid_grant', 'Authorization code was issued to another client')
  }
  if (row.redirectUri !== redirectUri) {
    return fail('invalid_grant', 'redirect_uri does not match the authorization request')
  }
  if (!verifyPkce(codeVerifier, row.codeChallenge)) {
    return fail('invalid_grant', 'PKCE verification failed')
  }
  if (resource && !isMcpResource(resource)) {
    return fail('invalid_target', `resource must be ${mcpResourceUrl()}`)
  }

  const claimed = await prisma.oAuthAuthCode.updateMany({
    where: { id: row.id, consumedAt: null },
    data: { consumedAt: now },
  })
  if (claimed.count !== 1) return fail('invalid_grant', 'Authorization code was already used')

  const grant = await prisma.oAuthGrant.create({
    data: { userId: row.userId, clientId: row.clientId, scope: row.scope },
  })
  await prisma.oAuthAuthCode.update({ where: { id: row.id }, data: { grantId: grant.id } })
  const body = await issueTokenPair(grant.id, grant.scope, now)
  await pruneExpired(now)
  return { ok: true, body }
}

/**
 * Rotate a refresh token. A token already used is accepted again only inside
 * a short grace window (a retried request); after that, presenting it revokes
 * the whole connection, because one of the two holders is not the real client.
 */
export async function exchangeRefreshToken(
  input: { refreshToken?: string; clientId?: string },
  now: Date = new Date()
): Promise<GrantResult> {
  if (!input.refreshToken) return fail('invalid_request', 'refresh_token is required')
  const row = await prisma.oAuthToken.findUnique({
    where: { tokenHash: hashToken(input.refreshToken) },
    include: { grant: true },
  })
  if (!row || row.kind !== 'refresh') return fail('invalid_grant', 'Unknown refresh token')
  if (row.grant.revokedAt) return fail('invalid_grant', 'This connection was revoked')
  if (input.clientId && input.clientId !== row.grant.clientId) {
    return fail('invalid_grant', 'Refresh token was issued to another client')
  }
  if (row.expiresAt <= now) return fail('invalid_grant', 'Refresh token expired')

  if (row.consumedAt) {
    const ageMs = now.getTime() - row.consumedAt.getTime()
    if (ageMs > REFRESH_REUSE_GRACE_S * 1000) {
      await revokeGrant(row.grantId, now)
      return fail('invalid_grant', 'Refresh token was already used')
    }
  } else {
    await prisma.oAuthToken.updateMany({
      where: { id: row.id, consumedAt: null },
      data: { consumedAt: now },
    })
  }

  const body = await issueTokenPair(row.grantId, row.grant.scope, now)
  return { ok: true, body }
}
