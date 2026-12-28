// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { CLAUDE_CALLBACK, createOAuthDb } from './oauth-db'

const db = createOAuthDb()
vi.mock('@/lib/prisma', () => ({ prisma: db }))

function register(body: unknown) {
  return new NextRequest('https://nobrainy.com/api/oauth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

describe('POST /api/oauth/register', () => {
  beforeEach(() => {
    process.env.NEXTAUTH_URL = 'https://nobrainy.com'
    db.reset()
  })

  it('creates a public client for allowed redirect URIs', async () => {
    const { POST } = await import('@/app/api/oauth/register/route')
    const res = await POST(
      register({
        client_name: 'Claude',
        redirect_uris: [CLAUDE_CALLBACK],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      })
    )
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.client_id).toEqual(expect.any(String))
    expect(body.client_secret).toBeUndefined()
    expect(body).toMatchObject({
      client_name: 'Claude',
      redirect_uris: [CLAUDE_CALLBACK],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    })
    expect(db.rows.oAuthClient).toHaveLength(1)
    expect(db.rows.oAuthClient[0]).toMatchObject({ id: body.client_id, name: 'Claude' })
  })

  it('registers a client that asked for a secret as a public client anyway', async () => {
    const { POST } = await import('@/app/api/oauth/register/route')
    const res = await POST(
      register({
        redirect_uris: [CLAUDE_CALLBACK],
        token_endpoint_auth_method: 'client_secret_post',
      })
    )
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.token_endpoint_auth_method).toBe('none')
    expect(body.client_secret).toBeUndefined()
    expect(body.client_name).toBe('AI assistant')
  })

  it('refuses a redirect URI that is not on the allowlist', async () => {
    const { POST } = await import('@/app/api/oauth/register/route')
    const res = await POST(
      register({ client_name: 'Evil', redirect_uris: [CLAUDE_CALLBACK, 'https://evil.example/cb'] })
    )
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('invalid_redirect_uri')
    expect(db.rows.oAuthClient).toHaveLength(0)
  })

  it('refuses an empty redirect list and a malformed body', async () => {
    const { POST } = await import('@/app/api/oauth/register/route')
    const empty = await POST(register({ client_name: 'X', redirect_uris: [] }))
    expect(empty.status).toBe(400)
    expect((await empty.json()).error).toBe('invalid_client_metadata')
    const broken = await POST(register('{not json'))
    expect(broken.status).toBe(400)
    expect((await broken.json()).error).toBe('invalid_client_metadata')
    expect(db.rows.oAuthClient).toHaveLength(0)
  })

  it('answers 429 once the hourly registration cap is reached', async () => {
    const { POST } = await import('@/app/api/oauth/register/route')
    for (let i = 0; i < 30; i++) {
      await db.oAuthClient.create({ data: { name: `c${i}`, redirectUris: [CLAUDE_CALLBACK] } })
    }
    const res = await POST(register({ redirect_uris: [CLAUDE_CALLBACK] }))
    expect(res.status).toBe(429)
    expect(db.rows.oAuthClient).toHaveLength(30)
  })
})
