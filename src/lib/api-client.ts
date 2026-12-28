import { noteApiCall } from '@/lib/diagnostics/client'

/**
 * Call one of the app's own API routes and return its JSON. A response that
 * is not OK is thrown as its parsed body. Each call is timed for site
 * diagnostics: route pattern, method, status, and duration only.
 */
export async function apiClient<T>(url: string, options?: RequestInit): Promise<T> {
  const started = performance.now()
  let status = 0
  try {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...options?.headers },
      ...options,
    })
    status = res.status
    const data = await res.json()
    if (!res.ok) throw data
    return data
  } finally {
    noteApiCall(url, options?.method ?? 'GET', status, performance.now() - started)
  }
}
