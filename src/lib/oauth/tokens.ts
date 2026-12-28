import { createHash, randomBytes } from 'node:crypto'
import type { User } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import type { AuthUser } from '@/lib/types/auth'

/** Access tokens are short-lived; clients refresh them silently. */
export const ACCESS_TOKEN_TTL_S = 60 * 60
/** Refresh tokens slide: each use issues a new one valid for this long. */
export const REFRESH_TOKEN_TTL_S = 90 * 24 * 60 * 60
/** Authorization codes are single-use and expire quickly. */
export const AUTH_CODE_TTL_S = 5 * 60
/** A just-rotated refresh token is still accepted this long, so a lost response can be retried. */
export const REFRESH_REUSE_GRACE_S = 60

const ACCESS_PREFIX = 'nb_at_'
const REFRESH_PREFIX = 'nb_rt_'
const LAST_USED_WRITE_INTERVAL_MS = 5 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

/** A new opaque token: the prefix plus 256 bits of randomness. */
export function generateToken(prefix: string): string {
  return `${prefix}${randomBytes(32).toString('base64url')}`
}

/** SHA-256 hex digest of a token or code; the only form that is ever stored. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/** Successful token response body (RFC 6749 section 5.1). */
export interface TokenResponse {
  access_token: string
  token_type: 'Bearer'
  expires_in: number
  refresh_token: string
  scope: string
}

/** Who an MCP request is acting for, resolved from its bearer token. */
export interface McpAuth {
  user: AuthUser
  scope: string
  grantId: string
  clientName: string
}

function toAuthUser(user: User): AuthUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    provider: user.provider,
    timezone: user.timezone,
    preferences: user.preferences as Record<string, unknown>,
    createdAt: user.createdAt.toISOString(),
    lastActiveAt: user.lastActiveAt.toISOString(),
  }
}

/** Issue a fresh access and refresh token for a connection and store their hashes. */
export async function issueTokenPair(
  grantId: string,
  scope: string,
  now: Date = new Date()
): Promise<TokenResponse> {
  const accessToken = generateToken(ACCESS_PREFIX)
  const refreshToken = generateToken(REFRESH_PREFIX)
  await prisma.oAuthToken.createMany({
    data: [
      {
        grantId,
        kind: 'access',
        tokenHash: hashToken(accessToken),
        expiresAt: new Date(now.getTime() + ACCESS_TOKEN_TTL_S * 1000),
      },
      {
        grantId,
        kind: 'refresh',
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_S * 1000),
      },
    ],
  })
  return {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: ACCESS_TOKEN_TTL_S,
    refresh_token: refreshToken,
    scope,
  }
}

/**
 * Resolve a bearer access token to its user and scope. Returns null for an
 * unknown, expired, or refresh token, and for a revoked connection.
 */
export async function verifyAccessToken(
  token: string,
  now: Date = new Date()
): Promise<McpAuth | null> {
  if (!token.startsWith(ACCESS_PREFIX)) return null
  const row = await prisma.oAuthToken.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { grant: { include: { user: true, client: true } } },
  })
  if (!row || row.kind !== 'access' || row.expiresAt <= now || row.grant.revokedAt) return null

  const lastUsed = row.grant.lastUsedAt?.getTime() ?? 0
  if (now.getTime() - lastUsed > LAST_USED_WRITE_INTERVAL_MS) {
    await prisma.oAuthGrant
      .updateMany({ where: { id: row.grantId }, data: { lastUsedAt: now } })
      .catch(() => undefined)
  }

  return {
    user: toAuthUser(row.grant.user),
    scope: row.grant.scope,
    grantId: row.grantId,
    clientName: row.grant.client.name,
  }
}

/** Revoke a connection: mark it revoked and delete every token issued for it. */
export async function revokeGrant(grantId: string, now: Date = new Date()): Promise<void> {
  await prisma.oAuthGrant.updateMany({
    where: { id: grantId, revokedAt: null },
    data: { revokedAt: now },
  })
  await prisma.oAuthToken.deleteMany({ where: { grantId } })
}

/**
 * Best-effort cleanup run when tokens are issued: expired tokens, stale
 * authorization codes, and clients that registered but never connected.
 */
export async function pruneExpired(now: Date = new Date()): Promise<void> {
  const dayAgo = new Date(now.getTime() - DAY_MS)
  try {
    await prisma.oAuthToken.deleteMany({ where: { expiresAt: { lt: now } } })
    await prisma.oAuthAuthCode.deleteMany({ where: { expiresAt: { lt: dayAgo } } })
    await prisma.oAuthClient.deleteMany({
      where: { createdAt: { lt: dayAgo }, grants: { none: {} } },
    })
  } catch (error) {
    console.error('[oauth] prune failed', error)
  }
}
