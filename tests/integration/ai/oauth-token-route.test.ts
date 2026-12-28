// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { CLAUDE_CALLBACK, createOAuthDb, TEST_USER } from './oauth-db'

const db = createOAuthDb()
vi.mock('@/lib/prisma', () => ({ prisma: db }))

// RFC 7636 appendix B test vector.
const VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'
const CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
const RESOURCE = 'https://nobrainy.com/api/mcp'
const T0 = new Date('2026-12-28T06:00:00Z')

let clientId = ''
let code = ''

function token(params: Record<string, string>) {
  return new NextRequest('https://nobrainy.com/api/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  })
}

const exchange = (overrides: Record<string, string> = {}) =>
  token({
    grant_type: 'authorization_code',
    code,
    client_id: clientId,
    redirect_uri: CLAUDE_CALLBACK,
    code_verifier: VERIFIER,
    resource: RESOURCE,
    ...overrides,
  })

const refresh = (refreshToken: string, overrides: Record<string, string> = {}) =>
  token({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId,
    ...overrides,
  })

const advance = (seconds: number) => vi.setSystemTime(new Date(Date.now() + seconds * 1000))

describe('POST /api/oauth/token', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(T0)
    process.env.NEXTAUTH_URL = 'https://nobrainy.com'
    db.reset()
    await db.user.create({ data: { ...TEST_USER } })
    const client = await db.oAuthClient.create({
      data: { name: 'Claude', redirectUris: [CLAUDE_CALLBACK] },
    })
    clientId = client.id as string
    const { createAuthCode } = await import('@/lib/oauth/authorize')
    code = await createAuthCode(
      {
        client: { id: clientId, name: 'Claude' },
        redirectUri: CLAUDE_CALLBACK,
        scope: 'nobrainy:read nobrainy:write',
        state: 'xyz',
        codeChallenge: CHALLENGE,
        resource: RESOURCE,
      },
      TEST_USER.id
    )
  })
  afterEach(() => vi.useRealTimers())

  it('exchanges a code for an access token and a refresh token', async () => {
    const { POST } = await import('@/app/api/oauth/token/route')
    const res = await POST(exchange())
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const body = await res.json()
    expect(body).toMatchObject({
      token_type: 'Bearer',
      expires_in: 3600,
      scope: 'nobrainy:read nobrainy:write',
    })
    expect(body.access_token).toMatch(/^nb_at_/)
    expect(body.refresh_token).toMatch(/^nb_rt_/)

    expect(db.rows.oAuthGrant).toHaveLength(1)
    expect(db.rows.oAuthGrant[0]).toMatchObject({ userId: TEST_USER.id, clientId })
    expect(db.rows.oAuthToken).toHaveLength(2)
    const stored = JSON.stringify(db.rows.oAuthToken)
    expect(stored).not.toContain(body.access_token)
    expect(stored).not.toContain(body.refresh_token)

    const { verifyAccessToken } = await import('@/lib/oauth/tokens')
    const auth = await verifyAccessToken(body.access_token)
    expect(auth?.user.id).toBe(TEST_USER.id)
    expect(auth?.scope).toBe('nobrainy:read nobrainy:write')
  })

  it('refuses a wrong verifier, redirect URI, client, or resource', async () => {
    const { POST } = await import('@/app/api/oauth/token/route')
    const cases: [Record<string, string>, string][] = [
      [{ code_verifier: `${VERIFIER.slice(0, -1)}X` }, 'invalid_grant'],
      [{ redirect_uri: 'https://chatgpt.com/connector_platform_oauth_redirect' }, 'invalid_grant'],
      [{ client_id: 'someone-else' }, 'invalid_grant'],
      [{ resource: 'https://other.example/mcp' }, 'invalid_target'],
      [{ code: 'not-a-code' }, 'invalid_grant'],
    ]
    for (const [overrides, error] of cases) {
      const res = await POST(exchange(overrides))
      expect(res.status).toBe(400)
      expect((await res.json()).error).toBe(error)
    }
    expect(db.rows.oAuthToken).toHaveLength(0)
    expect(db.rows.oAuthGrant).toHaveLength(0)
  })

  it('refuses an expired code', async () => {
    const { POST } = await import('@/app/api/oauth/token/route')
    advance(5 * 60 + 1)
    const res = await POST(exchange())
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('invalid_grant')
  })

  it('refuses a reused code and revokes the connection it created', async () => {
    const { POST } = await import('@/app/api/oauth/token/route')
    const first = await (await POST(exchange())).json()
    const again = await POST(exchange())
    expect(again.status).toBe(400)
    expect((await again.json()).error).toBe('invalid_grant')
    expect(db.rows.oAuthGrant[0].revokedAt).toBeInstanceOf(Date)
    const { verifyAccessToken } = await import('@/lib/oauth/tokens')
    expect(await verifyAccessToken(first.access_token)).toBeNull()
  })

  it('rotates both tokens on refresh', async () => {
    const { POST } = await import('@/app/api/oauth/token/route')
    const first = await (await POST(exchange())).json()
    advance(30 * 60)
    const res = await POST(refresh(first.refresh_token))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const second = await res.json()
    expect(second.access_token).not.toBe(first.access_token)
    expect(second.refresh_token).not.toBe(first.refresh_token)
    expect(second.scope).toBe('nobrainy:read nobrainy:write')
    const { verifyAccessToken } = await import('@/lib/oauth/tokens')
    expect((await verifyAccessToken(second.access_token))?.user.id).toBe(TEST_USER.id)
  })

  it('lets a client retry a refresh inside the grace window', async () => {
    const { POST } = await import('@/app/api/oauth/token/route')
    const first = await (await POST(exchange())).json()
    expect((await POST(refresh(first.refresh_token))).status).toBe(200)
    advance(10)
    const retry = await POST(refresh(first.refresh_token))
    expect(retry.status).toBe(200)
    expect(db.rows.oAuthGrant[0].revokedAt ?? null).toBeNull()
  })

  it('revokes the connection when a used refresh token is replayed after the grace window', async () => {
    const { POST } = await import('@/app/api/oauth/token/route')
    const first = await (await POST(exchange())).json()
    const second = await (await POST(refresh(first.refresh_token))).json()
    advance(61)
    const replay = await POST(refresh(first.refresh_token))
    expect(replay.status).toBe(400)
    expect((await replay.json()).error).toBe('invalid_grant')
    expect(db.rows.oAuthGrant[0].revokedAt).toBeInstanceOf(Date)
    const after = await POST(refresh(second.refresh_token))
    expect(after.status).toBe(400)
    expect((await after.json()).error).toBe('invalid_grant')
  })

  it('refuses an expired refresh token and one presented by another client', async () => {
    const { POST } = await import('@/app/api/oauth/token/route')
    const first = await (await POST(exchange())).json()
    const other = await POST(refresh(first.refresh_token, { client_id: 'someone-else' }))
    expect(other.status).toBe(400)
    expect((await other.json()).error).toBe('invalid_grant')
    advance(90 * 24 * 60 * 60 + 1)
    const expired = await POST(refresh(first.refresh_token))
    expect(expired.status).toBe(400)
    expect((await expired.json()).error).toBe('invalid_grant')
  })

  it('refuses an access token once it has expired', async () => {
    const { POST } = await import('@/app/api/oauth/token/route')
    const first = await (await POST(exchange())).json()
    const { verifyAccessToken } = await import('@/lib/oauth/tokens')
    advance(3600 + 1)
    expect(await verifyAccessToken(first.access_token)).toBeNull()
    expect(await verifyAccessToken(first.refresh_token)).toBeNull()
  })

  it('refuses an unknown grant type', async () => {
    const { POST } = await import('@/app/api/oauth/token/route')
    const res = await POST(token({ grant_type: 'client_credentials', client_id: clientId }))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('unsupported_grant_type')
  })
})
