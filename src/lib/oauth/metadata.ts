import { SUPPORTED_SCOPES } from '@/lib/oauth/scopes'
import { issuerUrl, mcpResourceUrl, publicOrigin } from '@/lib/oauth/urls'

/** Protected-resource metadata for the MCP endpoint (RFC 9728). */
export function protectedResourceMetadata() {
  return {
    resource: mcpResourceUrl(),
    authorization_servers: [issuerUrl()],
    scopes_supported: [...SUPPORTED_SCOPES],
    bearer_methods_supported: ['header'],
    resource_name: 'NoBrainy',
  }
}

/** Authorization-server metadata (RFC 8414) for the OAuth server built into the app. */
export function authorizationServerMetadata() {
  const origin = publicOrigin()
  return {
    issuer: issuerUrl(),
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: [...SUPPORTED_SCOPES],
    authorization_response_iss_parameter_supported: true,
  }
}
