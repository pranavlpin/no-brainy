import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiClient = vi.fn()
vi.mock('@/lib/api-client', () => ({
  apiClient: (...args: unknown[]) => apiClient(...args),
}))

import { CrashesTab } from '@/components/diagnostics/crashes-tab'

const A = 'aaaaaaaaaaaaaaaa'
const B = 'bbbbbbbbbbbbbbbb'

interface Group {
  fingerprint: string
  message: string
  source: string
  kind: string
  route: string
  count: number
  sessions: number
  firstSeenAt: string
  lastSeenAt: string
  release: string
  resolved: boolean
  latestId: string
}

const group = (overrides: Partial<Group>): Group => ({
  fingerprint: A,
  message: 'x is undefined',
  source: 'client',
  kind: 'boundary',
  route: '/planner/[date]',
  count: 4,
  sessions: 2,
  firstSeenAt: '2026-12-20T10:00:00.000Z',
  lastSeenAt: '2026-12-28T10:00:00.000Z',
  release: 'nobrainy-00042',
  resolved: false,
  latestId: 'cr-1',
  ...overrides,
})

const detail = {
  id: 'cr-1',
  fingerprint: A,
  source: 'client',
  kind: 'boundary',
  message: 'x is undefined',
  stack: 'TypeError: x is undefined\n    at TaskList (app/page.js:1:1)',
  componentStack: '\n    at TaskList\n    at PlannerPage',
  route: '/planner/[date]',
  method: null,
  status: null,
  userAgent: 'TestBrowser/1.0',
  release: 'nobrainy-00042',
  sessionId: 's1',
  userId: 'u1',
  context: {
    breadcrumbs: [
      { type: 'view', route: '/planner/[date]', at: 1798452000000 },
      { type: 'api', route: '/api/tasks', method: 'GET', status: 500, at: 1798452001000 },
    ],
    viewport: { width: 1280, height: 720 },
  },
  resolvedAt: null,
  createdAt: '2026-12-28T10:00:00.000Z',
}

let groups: Group[]
let patch: () => Promise<unknown>

function listFor(url: string) {
  const params = new URL(url, 'https://nobrainy.com').searchParams
  const source = params.get('source')
  const state = params.get('state')
  return {
    success: true,
    data: {
      range: params.get('range'),
      open: groups.filter((g) => !g.resolved).length,
      resolved: groups.filter((g) => g.resolved).length,
      groups: groups.filter(
        (g) => (!source || g.source === source) && (!state || g.resolved === (state === 'resolved'))
      ),
    },
  }
}

function renderCrashes() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <CrashesTab range="7d" />
    </QueryClientProvider>
  )
}

const listCalls = () =>
  apiClient.mock.calls
    .filter(([url, init]) => String(url).startsWith('/api/diagnostics/crashes?') && !init)
    .map(([url]) => url as string)

describe('CrashesTab (site diagnostics page: crash reports)', () => {
  beforeEach(() => {
    groups = [
      group({}),
      group({
        fingerprint: B,
        message: 'db down',
        source: 'server',
        kind: 'console',
        route: '[tasks GET]',
        count: 1,
        sessions: 0,
        resolved: true,
        latestId: 'cr-2',
      }),
    ]
    patch = () => Promise.resolve({ success: true, data: {} })
    apiClient.mockReset()
    apiClient.mockImplementation((url: string, init?: { method?: string; body?: string }) => {
      if (init?.method === 'PATCH') {
        return patch().then((result) => {
          const body = JSON.parse(init.body!) as { fingerprint: string; resolved: boolean }
          groups = groups.map((g) =>
            g.fingerprint === body.fingerprint ? { ...g, resolved: body.resolved } : g
          )
          return result
        })
      }
      if (init?.method === 'DELETE') {
        const deleted = groups.length
        groups = []
        return Promise.resolve({ success: true, data: { deleted } })
      }
      if (url === '/api/diagnostics/crashes/cr-1') {
        return Promise.resolve({ success: true, data: detail })
      }
      if (url.startsWith('/api/diagnostics/crashes?')) return Promise.resolve(listFor(url))
      return Promise.reject(new Error(`unexpected ${url}`))
    })
  })

  it('lists open crash groups with where, how often, and on which release', async () => {
    renderCrashes()
    const row = await screen.findByTestId(`crash-group-${A}`)
    expect(apiClient).toHaveBeenCalledWith('/api/diagnostics/crashes?range=7d&state=open')
    expect(row).toHaveTextContent('x is undefined')
    expect(row).toHaveTextContent('Browser')
    expect(row).toHaveTextContent('/planner/[date]')
    expect(row).toHaveTextContent('4 times')
    expect(row).toHaveTextContent('2 sessions')
    expect(row).toHaveTextContent('nobrainy-00042')
    expect(row).toHaveTextContent('Open')
    expect(screen.queryByTestId(`crash-group-${B}`)).not.toBeInTheDocument()
  })

  it('filters by where the crash happened and by state', async () => {
    renderCrashes()
    await screen.findByTestId(`crash-group-${A}`)
    const state = screen.getByTestId('crashes-filter-state')
    expect(state).toHaveValue('open')
    expect(state).toHaveAccessibleName(/state/i)
    expect(within(state).getByRole('option', { name: 'Open (1)' })).toBeInTheDocument()
    expect(within(state).getByRole('option', { name: 'Resolved (1)' })).toBeInTheDocument()

    fireEvent.change(state, { target: { value: 'all' } })
    const server = await screen.findByTestId(`crash-group-${B}`)
    expect(listCalls()).toContain('/api/diagnostics/crashes?range=7d')
    expect(server).toHaveTextContent('Server')
    expect(server).toHaveTextContent('Resolved')
    expect(server).toHaveTextContent('1 time')
    expect(server).not.toHaveTextContent('sessions')

    const source = screen.getByTestId('crashes-filter-source')
    expect(source).toHaveAccessibleName(/source/i)
    fireEvent.change(source, { target: { value: 'server' } })
    await waitFor(() => expect(screen.queryByTestId(`crash-group-${A}`)).not.toBeInTheDocument())
    expect(listCalls()).toContain('/api/diagnostics/crashes?range=7d&source=server')
  })

  it('opens the latest occurrence in full: stack, component stack, breadcrumbs, browser', async () => {
    renderCrashes()
    const toggle = await screen.findByTestId(`crash-group-toggle-${A}`)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const panel = await screen.findByTestId('crash-detail')
    expect(apiClient).toHaveBeenCalledWith('/api/diagnostics/crashes/cr-1')
    const stack = await within(panel).findByTestId('crash-stack')
    expect(stack.tagName).toBe('PRE')
    expect(stack).toHaveTextContent('at TaskList (app/page.js:1:1)')
    expect(panel).toHaveTextContent('at PlannerPage')
    expect(panel).toHaveTextContent('TestBrowser/1.0')
    expect(panel).toHaveTextContent('1280 × 720')
    const crumbs = within(panel).getAllByRole('listitem')
    expect(crumbs).toHaveLength(2)
    expect(crumbs[0]).toHaveTextContent('/planner/[date]')
    expect(crumbs[1]).toHaveTextContent('GET')
    expect(crumbs[1]).toHaveTextContent('/api/tasks')
    expect(crumbs[1]).toHaveTextContent('500')
  })

  it('copies the report and offers the dump and the whole period as downloads', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    renderCrashes()
    fireEvent.click(await screen.findByTestId(`crash-group-toggle-${A}`))
    const copy = await screen.findByTestId('crash-copy')
    fireEvent.click(copy)
    await waitFor(() => expect(copy).toHaveTextContent(/copied/i))
    const copied = writeText.mock.calls[0][0] as string
    expect(copied).toContain('x is undefined')
    expect(copied).toContain('at TaskList (app/page.js:1:1)')
    expect(copied).toContain('nobrainy-00042')

    const dump = screen.getByTestId('crash-download')
    expect(dump).toHaveAttribute('href', `/api/diagnostics/crashes/export?fingerprint=${A}`)
    expect(dump).toHaveAttribute('download')
    const all = screen.getByTestId('crashes-download-all')
    expect(all).toHaveAttribute('href', '/api/diagnostics/crashes/export?range=7d')
    expect(all).toHaveAttribute('download')
  })

  it('marks a group resolved at once, and puts it back if that fails', async () => {
    let fail: (reason: unknown) => void = () => undefined
    patch = () =>
      new Promise((_resolve, reject) => {
        fail = reject
      })
    renderCrashes()
    fireEvent.click(await screen.findByTestId(`crash-group-resolve-${A}`))
    await waitFor(() => expect(screen.queryByTestId(`crash-group-${A}`)).not.toBeInTheDocument())
    expect(apiClient).toHaveBeenCalledWith('/api/diagnostics/crashes', {
      method: 'PATCH',
      body: JSON.stringify({ fingerprint: A, resolved: true }),
    })

    fail({ success: false, error: { code: 'INTERNAL_ERROR', message: 'nope' } })
    expect(await screen.findByTestId(`crash-group-${A}`)).toHaveTextContent('Open')
    expect(screen.getByRole('alert')).toHaveTextContent(/could not/i)
  })

  it('reopens a resolved group', async () => {
    renderCrashes()
    await screen.findByTestId(`crash-group-${A}`)
    fireEvent.change(screen.getByTestId('crashes-filter-state'), { target: { value: 'all' } })
    const reopen = await screen.findByTestId(`crash-group-resolve-${B}`)
    expect(reopen).toHaveTextContent(/reopen/i)
    expect(screen.getByTestId(`crash-group-resolve-${A}`)).toHaveTextContent(/mark resolved/i)
    fireEvent.click(reopen)
    await waitFor(() => expect(screen.getByTestId(`crash-group-${B}`)).toHaveTextContent('Open'))
    expect(apiClient).toHaveBeenCalledWith('/api/diagnostics/crashes', {
      method: 'PATCH',
      body: JSON.stringify({ fingerprint: B, resolved: false }),
    })
  })

  it('clears every report only after a confirm', async () => {
    renderCrashes()
    await screen.findByTestId(`crash-group-${A}`)
    fireEvent.click(screen.getByTestId('crashes-clear'))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(/cannot be undone/i)
    expect(apiClient.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)

    fireEvent.click(within(dialog).getByRole('button', { name: /delete reports/i }))
    await waitFor(() =>
      expect(apiClient).toHaveBeenCalledWith('/api/diagnostics/crashes', { method: 'DELETE' })
    )
    expect(await screen.findByTestId('diagnostics-crashes-empty')).toBeInTheDocument()
  })

  it('says so when there is nothing to show, and why', async () => {
    groups = groups.filter((g) => g.resolved)
    renderCrashes()
    const empty = await screen.findByTestId('diagnostics-crashes-empty')
    expect(empty).toHaveTextContent(/no open crashes/i)
    expect(screen.getByTestId('crashes-clear')).toBeEnabled()

    groups = []
    fireEvent.change(screen.getByTestId('crashes-filter-state'), { target: { value: 'all' } })
    await waitFor(() =>
      expect(screen.getByTestId('diagnostics-crashes-empty')).toHaveTextContent(
        /no crashes in the last 7 days/i
      )
    )
    await waitFor(() => expect(screen.getByTestId('crashes-clear')).toBeDisabled())
  })
})
