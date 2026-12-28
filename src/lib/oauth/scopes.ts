/** Read tasks, notes, plans, goals, projects, inbox, and search. */
export const SCOPE_READ = 'nobrainy:read'
/** Create and change tasks, notes, plans, and captures. */
export const SCOPE_WRITE = 'nobrainy:write'

/** Every scope the MCP endpoint understands, in the order they are published. */
export const SUPPORTED_SCOPES = [SCOPE_READ, SCOPE_WRITE] as const

/**
 * Normalize a requested scope string. A missing scope means full access,
 * unknown scopes (such as `offline_access`) are dropped, and a request that
 * names only unknown scopes resolves to null so the caller can refuse it.
 */
export function resolveScope(raw: string | null | undefined): string | null {
  const requested = (raw ?? '').split(/\s+/).filter(Boolean)
  if (requested.length === 0) return SUPPORTED_SCOPES.join(' ')
  const granted = SUPPORTED_SCOPES.filter((scope) => requested.includes(scope))
  return granted.length > 0 ? granted.join(' ') : null
}

/** True when a granted scope string contains the needed scope. */
export function hasScope(granted: string, needed: string): boolean {
  return granted.split(/\s+/).includes(needed)
}
