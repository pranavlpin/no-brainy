const MAX_LENGTH = 200
const MAX_SEGMENT = 60

function placeholder(segment: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(segment)) return '[date]'
  if (/^\d{4}-\d{2}$/.test(segment)) return '[month]'
  if (/^\d{4}-W\d{2}$/i.test(segment)) return '[week]'
  if (/^\d+$/.test(segment)) return '[id]'
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(segment)) return '[id]'
  if (/^c[a-z0-9]{20,}$/.test(segment)) return '[id]'
  // Any other long token that mixes in digits is an opaque id, such as a share link.
  if (segment.length >= 16 && /^[A-Za-z0-9_-]+$/.test(segment) && /\d/.test(segment)) return '[id]'
  return null
}

/**
 * Reduce a URL or path to the pattern it is an instance of, so measurements
 * group by page or route and never carry record ids or search text:
 * `/api/tasks/cmy7…?q=x` becomes `/api/tasks/[id]`. The query string, the
 * fragment, and the origin are dropped. Used in the browser and on the server.
 */
export function routePattern(input: string): string {
  const withoutQuery = input.split(/[?#]/, 1)[0] ?? ''
  const path = withoutQuery.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, '')
  const segments = path
    .split('/')
    .filter(Boolean)
    .map((segment) => placeholder(segment) ?? segment.slice(0, MAX_SEGMENT))
  return `/${segments.join('/')}`.slice(0, MAX_LENGTH)
}
