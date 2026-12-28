// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { issuerUrl, mcpResourceUrl, publicOrigin, resourceMetadataUrl } from '@/lib/oauth/urls'

const saved = process.env.NEXTAUTH_URL

describe('public OAuth addresses', () => {
  afterEach(() => {
    if (saved === undefined) delete process.env.NEXTAUTH_URL
    else process.env.NEXTAUTH_URL = saved
  })

  it('derives every address from NEXTAUTH_URL', () => {
    process.env.NEXTAUTH_URL = 'https://nobrainy.com'
    expect(publicOrigin()).toBe('https://nobrainy.com')
    expect(issuerUrl()).toBe('https://nobrainy.com')
    expect(mcpResourceUrl()).toBe('https://nobrainy.com/api/mcp')
    expect(resourceMetadataUrl()).toBe('https://nobrainy.com/.well-known/oauth-protected-resource')
  })

  it('ignores a trailing slash or a path on NEXTAUTH_URL', () => {
    process.env.NEXTAUTH_URL = 'https://nobrainy.com/'
    expect(publicOrigin()).toBe('https://nobrainy.com')
    process.env.NEXTAUTH_URL = 'https://nobrainy.com/api/auth'
    expect(mcpResourceUrl()).toBe('https://nobrainy.com/api/mcp')
  })

  it('falls back to the local dev server when unset', () => {
    delete process.env.NEXTAUTH_URL
    expect(publicOrigin()).toBe('http://localhost:3000')
  })
})
