// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { isAllowedRedirectUri, redirectHost, redirectUriMatches } from '@/lib/oauth/redirects'

describe('redirect URI allowlist', () => {
  afterEach(() => {
    delete process.env.MCP_EXTRA_REDIRECT_URIS
  })

  it('allows the Claude and ChatGPT callbacks', () => {
    expect(isAllowedRedirectUri('https://claude.ai/api/mcp/auth_callback')).toBe(true)
    expect(isAllowedRedirectUri('https://chatgpt.com/connector_platform_oauth_redirect')).toBe(true)
    expect(isAllowedRedirectUri('https://chatgpt.com/connector/oauth/cb_A1b2-C3')).toBe(true)
  })

  it('refuses other hosts and look-alike addresses', () => {
    expect(isAllowedRedirectUri('https://evil.example/api/mcp/auth_callback')).toBe(false)
    expect(isAllowedRedirectUri('https://claude.ai.evil.example/api/mcp/auth_callback')).toBe(false)
    expect(isAllowedRedirectUri('http://claude.ai/api/mcp/auth_callback')).toBe(false)
    expect(isAllowedRedirectUri('https://claude.ai/api/mcp/auth_callback/extra')).toBe(false)
    expect(isAllowedRedirectUri('https://chatgpt.com/connector/oauth/a/b')).toBe(false)
    expect(isAllowedRedirectUri('https://chatgpt.com/connector/oauth/')).toBe(false)
    expect(isAllowedRedirectUri('javascript:alert(1)')).toBe(false)
    expect(isAllowedRedirectUri('not a url')).toBe(false)
  })

  it('refuses fragments and credentials in the address', () => {
    expect(isAllowedRedirectUri('https://claude.ai/api/mcp/auth_callback#x')).toBe(false)
    expect(isAllowedRedirectUri('https://user:pw@claude.ai/api/mcp/auth_callback')).toBe(false)
    expect(isAllowedRedirectUri('http://user@localhost:3000/callback')).toBe(false)
  })

  it('allows loopback on any port, over http only', () => {
    expect(isAllowedRedirectUri('http://localhost:3118/callback')).toBe(true)
    expect(isAllowedRedirectUri('http://127.0.0.1:6274/oauth/callback')).toBe(true)
    expect(isAllowedRedirectUri('http://localhost/callback')).toBe(true)
    expect(isAllowedRedirectUri('http://localhost.evil.example/callback')).toBe(false)
    expect(isAllowedRedirectUri('http://192.168.1.10:3000/callback')).toBe(false)
  })

  it('adds exact entries from MCP_EXTRA_REDIRECT_URIS', () => {
    expect(isAllowedRedirectUri('https://vscode.dev/redirect')).toBe(false)
    process.env.MCP_EXTRA_REDIRECT_URIS =
      'https://vscode.dev/redirect, cursor://anysphere.cursor-mcp/oauth/callback'
    expect(isAllowedRedirectUri('https://vscode.dev/redirect')).toBe(true)
    expect(isAllowedRedirectUri('cursor://anysphere.cursor-mcp/oauth/callback')).toBe(true)
    expect(isAllowedRedirectUri('https://vscode.dev/redirect/other')).toBe(false)
  })
})

describe('matching a presented redirect URI to the registered ones', () => {
  it('requires an exact match for web addresses', () => {
    const registered = ['https://claude.ai/api/mcp/auth_callback']
    expect(redirectUriMatches(registered, 'https://claude.ai/api/mcp/auth_callback')).toBe(true)
    expect(redirectUriMatches(registered, 'https://claude.ai/api/mcp/auth_callback?x=1')).toBe(
      false
    )
    expect(
      redirectUriMatches(registered, 'https://chatgpt.com/connector_platform_oauth_redirect')
    ).toBe(false)
  })

  it('ignores the port for loopback addresses but not the host or path', () => {
    const registered = ['http://localhost/callback', 'http://127.0.0.1/callback']
    expect(redirectUriMatches(registered, 'http://localhost:3118/callback')).toBe(true)
    expect(redirectUriMatches(registered, 'http://127.0.0.1:52011/callback')).toBe(true)
    expect(redirectUriMatches(registered, 'http://localhost:3118/other')).toBe(false)
    expect(redirectUriMatches(['http://localhost/callback'], 'http://127.0.0.1:1/callback')).toBe(
      false
    )
  })
})

describe('redirectHost', () => {
  it('names where the browser will be sent', () => {
    expect(redirectHost('https://claude.ai/api/mcp/auth_callback')).toBe('claude.ai')
    expect(redirectHost('http://localhost:3118/callback')).toBe('localhost:3118')
  })
})
