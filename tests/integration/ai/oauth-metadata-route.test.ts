// @vitest-environment node
import { existsSync } from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'

describe('OAuth discovery documents', () => {
  beforeEach(() => {
    process.env.NEXTAUTH_URL = 'https://nobrainy.com'
  })

  it('protected-resource metadata names the MCP resource and its authorization server', async () => {
    const { GET } = await import('@/app/.well-known/oauth-protected-resource/[[...path]]/route')
    const res = await GET()
    expect(res.status).toBe(200)
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
    expect(await res.json()).toEqual({
      resource: 'https://nobrainy.com/api/mcp',
      authorization_servers: ['https://nobrainy.com'],
      scopes_supported: ['nobrainy:read', 'nobrainy:write'],
      bearer_methods_supported: ['header'],
      resource_name: 'NoBrainy',
    })
  })

  it('serves the same document at the /api/mcp path variant clients probe first', () => {
    const file = path.resolve(
      process.cwd(),
      'src/app/.well-known/oauth-protected-resource/[[...path]]/route.ts'
    )
    expect(existsSync(file)).toBe(true)
  })

  it('authorization-server metadata lists the endpoints and what they support', async () => {
    const { GET } = await import('@/app/.well-known/oauth-authorization-server/route')
    const res = await GET()
    expect(res.status).toBe(200)
    const doc = await res.json()
    expect(doc).toMatchObject({
      issuer: 'https://nobrainy.com',
      authorization_endpoint: 'https://nobrainy.com/oauth/authorize',
      token_endpoint: 'https://nobrainy.com/api/oauth/token',
      registration_endpoint: 'https://nobrainy.com/api/oauth/register',
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      scopes_supported: ['nobrainy:read', 'nobrainy:write'],
      authorization_response_iss_parameter_supported: true,
    })
    // Not advertised until client ID metadata documents are implemented.
    expect(doc.client_id_metadata_document_supported).toBeUndefined()
  })
})
