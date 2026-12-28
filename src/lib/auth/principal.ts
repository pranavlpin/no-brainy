import { AsyncLocalStorage } from 'node:async_hooks'
import type { AuthUser } from '@/lib/types/auth'

const storage = new AsyncLocalStorage<AuthUser>()

/**
 * Run `fn` with `user` as the authenticated principal. The MCP endpoint uses
 * this to call the app's own route handlers in-process on behalf of the user
 * its bearer token belongs to; nothing else sets a principal.
 */
export function runAsUser<T>(user: AuthUser, fn: () => T): T {
  return storage.run(user, fn)
}

/** The principal for the current call, when one was set by `runAsUser`. */
export function currentPrincipal(): AuthUser | undefined {
  return storage.getStore()
}
