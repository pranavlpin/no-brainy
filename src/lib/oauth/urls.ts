/** Path of the MCP endpoint. The connector address is the public origin plus this path. */
export const MCP_PATH = '/api/mcp'

/**
 * Public origin of the app, with no trailing slash. OAuth compares issuer and
 * resource strings exactly, so every published address derives from this one
 * value rather than from the incoming request's Host header.
 */
export function publicOrigin(): string {
  const raw = process.env.NEXTAUTH_URL || process.env.AUTH_URL || 'http://localhost:3000'
  try {
    return new URL(raw).origin
  } catch {
    return 'http://localhost:3000'
  }
}

/** OAuth issuer identifier (RFC 8414). */
export function issuerUrl(): string {
  return publicOrigin()
}

/** Canonical resource identifier of the MCP endpoint (RFC 8707, RFC 9728). */
export function mcpResourceUrl(): string {
  return `${publicOrigin()}${MCP_PATH}`
}

/** Where clients fetch the protected-resource metadata named in a 401 challenge. */
export function resourceMetadataUrl(): string {
  return `${publicOrigin()}/.well-known/oauth-protected-resource`
}

/** True when a client-supplied `resource` names the MCP endpoint. */
export function isMcpResource(resource: string): boolean {
  return resource.replace(/\/$/, '') === mcpResourceUrl()
}
