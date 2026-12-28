// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { CLAUDE_CALLBACK, createOAuthDb, TEST_USER } from './oauth-db'

const db = createOAuthDb()
vi.mock('@/lib/prisma', () => ({ prisma: db }))
const session = vi.fn()
vi.mock('@/lib/auth/options', () => ({ auth: () => session() }))

const CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
let clientId = ''

function fields(overrides: Record<string, string | undefined> = {}) {
  const all: Record<string, string | undefined> = {
    response_type: 'code',
    client_id: clientId,
    redirect_uri: CLAUDE_CALLBACK,
    scope: 'nobrainy:read nobrainy:write',
    state: 'xyz',
    code_challenge: CHALLENGE,
    code_challenge_method: 'S256',
    resource: 'https://nobrainy.com/api/mcp',
    decision: 'allow',
    ...overrides,
  }
  const body = new URLSearchParams()
  for (const [key, value] of Object.entries(all)) if (value !== undefined) body.set(key, value)
  return body
}

function decide(
  overrides: Record<string, string | undefined> = {},
  origin = 'https://nobrainy.com'
) {
  return new NextRequest('https://nobrainy.com/api/oauth/authorize', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin },
    body: fields(overrides).toString(),
  })
}

describe('POST /api/oauth/authorize (the consent decision)', () => {
  beforeEach(async () => {
    process.env.NEXTAUTH_URL = 'https://nobrainy.com'
    db.reset()
    await db.user.create({ data: { ...TEST_USER } })
    const client = await db.oAuthClient.create({
      data: { name: 'Claude', redirectUris: [CLAUDE_CALLBACK] },
    })
    clientId = client.id as string
    session.mockReset().mockResolvedValue({ user: { id: TEST_USER.id } })
  })

  it('Allow redirects with code, state, and iss, and stores only the hash of the code', async () => {
    const { POST } = await import('@/app/api/oauth/authorize/route')
    const { hashToken } = await import('@/lib/oauth/tokens')
    const res = await POST(decide())
    expect(res.status).toBe(303)
    const location = new URL(res.headers.get('location')!)
    expect(`${location.origin}${location.pathname}`).toBe(CLAUDE_CALLBACK)
    const code = location.searchParams.get('code')!
    expect(code).toEqual(expect.any(String))
    expect(location.searchParams.get('state')).toBe('xyz')
    expect(location.searchParams.get('iss')).toBe('https://nobrainy.com')

    expect(db.rows.oAuthAuthCode).toHaveLength(1)
    const row = db.rows.oAuthAuthCode[0]
    expect(row.codeHash).toBe(hashToken(code))
    expect(JSON.stringify(row)).not.toContain(code)
    expect(row).toMatchObject({
      userId: TEST_USER.id,
      clientId,
      redirectUri: CLAUDE_CALLBACK,
      codeChallenge: CHALLENGE,
      scope: 'nobrainy:read nobrainy:write',
    })
    const ttlMs = (row.expiresAt as Date).getTime() - Date.now()
    expect(ttlMs).toBeGreaterThan(4 * 60 * 1000)
    expect(ttlMs).toBeLessThanOrEqual(5 * 60 * 1000)
  })

  it('Deny redirects with access_denied and issues no code', async () => {
    const { POST } = await import('@/app/api/oauth/authorize/route')
    const res = await POST(decide({ decision: 'deny' }))
    expect(res.status).toBe(303)
    const location = new URL(res.headers.get('location')!)
    expect(location.searchParams.get('error')).toBe('access_denied')
    expect(location.searchParams.get('state')).toBe('xyz')
    expect(location.searchParams.get('iss')).toBe('https://nobrainy.com')
    expect(location.searchParams.get('code')).toBeNull()
    expect(db.rows.oAuthAuthCode).toHaveLength(0)
  })

  it('sends a signed-out visitor to login and back to the consent page', async () => {
    session.mockResolvedValue(null)
    const { POST } = await import('@/app/api/oauth/authorize/route')
    const res = await POST(decide())
    expect(res.status).toBe(303)
    const location = new URL(res.headers.get('location')!)
    expect(`${location.origin}${location.pathname}`).toBe('https://nobrainy.com/login')
    const back = location.searchParams.get('callbackUrl')!
    expect(back.startsWith('/oauth/authorize?')).toBe(true)
    expect(back).toContain(`client_id=${clientId}`)
    expect(back).not.toContain('decision')
    expect(db.rows.oAuthAuthCode).toHaveLength(0)
  })

  it('never redirects for an unknown client or an unregistered redirect URI', async () => {
    const { POST } = await import('@/app/api/oauth/authorize/route')
    const unknown = await POST(decide({ client_id: 'nope' }))
    expect(unknown.status).toBe(400)
    expect(unknown.headers.get('location')).toBeNull()
    const foreign = await POST(
      decide({ redirect_uri: 'https://chatgpt.com/connector_platform_oauth_redirect' })
    )
    expect(foreign.status).toBe(400)
    expect(foreign.headers.get('location')).toBeNull()
    expect(db.rows.oAuthAuthCode).toHaveLength(0)
  })

  it('reports protocol errors to the client through the redirect', async () => {
    const { POST } = await import('@/app/api/oauth/authorize/route')
    const cases: [Record<string, string | undefined>, string][] = [
      [{ code_challenge: undefined }, 'invalid_request'],
      [{ code_challenge_method: 'plain' }, 'invalid_request'],
      [{ response_type: 'token' }, 'unsupported_response_type'],
      [{ scope: 'admin' }, 'invalid_scope'],
      [{ resource: 'https://other.example/mcp' }, 'invalid_target'],
    ]
    for (const [overrides, error] of cases) {
      const res = await POST(decide(overrides))
      expect(res.status).toBe(303)
      const location = new URL(res.headers.get('location')!)
      expect(location.searchParams.get('error')).toBe(error)
      expect(location.searchParams.get('state')).toBe('xyz')
      expect(location.searchParams.get('iss')).toBe('https://nobrainy.com')
    }
    expect(db.rows.oAuthAuthCode).toHaveLength(0)
  })

  it('refuses a decision posted from another site', async () => {
    const { POST } = await import('@/app/api/oauth/authorize/route')
    const res = await POST(decide({}, 'https://evil.example'))
    expect(res.status).toBe(403)
    expect(db.rows.oAuthAuthCode).toHaveLength(0)
  })
})
