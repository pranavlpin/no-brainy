/** Callbacks of the hosted assistants, matched exactly. */
const EXACT_REDIRECTS = [
  'https://claude.ai/api/mcp/auth_callback',
  'https://chatgpt.com/connector_platform_oauth_redirect',
]

/** ChatGPT's per-connector callback: https://chatgpt.com/connector/oauth/<callback id>. */
const CHATGPT_CALLBACK_RE = /^https:\/\/chatgpt\.com\/connector\/oauth\/[A-Za-z0-9_-]+$/

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1'])

function parse(uri: string): URL | null {
  try {
    return new URL(uri)
  } catch {
    return null
  }
}

function isLoopback(url: URL): boolean {
  return url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname)
}

function extraRedirects(): string[] {
  return (process.env.MCP_EXTRA_REDIRECT_URIS ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
}

/**
 * True when an OAuth client may register this redirect URI. Authorization
 * codes are only ever sent to Claude, ChatGPT, the user's own machine
 * (loopback, any port), or an address the operator added by environment
 * variable, so a registered client cannot collect codes anywhere else.
 */
export function isAllowedRedirectUri(uri: string): boolean {
  const url = parse(uri)
  if (!url || url.hash || url.username || url.password) return false
  if (extraRedirects().includes(uri)) return true
  if (isLoopback(url)) return true
  return EXACT_REDIRECTS.includes(uri) || CHATGPT_CALLBACK_RE.test(uri)
}

/**
 * True when the redirect URI on an authorization request is one the client
 * registered. Web addresses must match exactly; loopback addresses match with
 * the port ignored, because native clients listen on an ephemeral port.
 */
export function redirectUriMatches(registered: string[], presented: string): boolean {
  if (registered.includes(presented)) return true
  const url = parse(presented)
  if (!url || !isLoopback(url)) return false
  return registered.some((candidate) => {
    const other = parse(candidate)
    return (
      !!other &&
      isLoopback(other) &&
      other.hostname === url.hostname &&
      other.pathname === url.pathname &&
      other.search === url.search
    )
  })
}

/** Host (with port) the browser is sent to after consent; shown on the consent screen. */
export function redirectHost(uri: string): string {
  return parse(uri)?.host ?? uri
}
