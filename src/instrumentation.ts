import type { Instrumentation } from 'next'

/**
 * Runs once when the server starts. Hooks `console.error` so an `Error`
 * logged by any route handler is also stored as a crash report.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { installConsoleHook } = await import('@/lib/diagnostics/server')
  installConsoleHook()
}

/** Called by Next.js for an error that escaped a route or a page. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  try {
    const { recordServerError } = await import('@/lib/diagnostics/server')
    const { routePattern } = await import('@/lib/diagnostics/routes')
    recordServerError(error, {
      kind: 'request',
      route: context.routePath || routePattern(request.path),
      method: request.method,
      status: 500,
    })
  } catch {
    // Diagnostics never get in the way of the error being handled.
  }
}
