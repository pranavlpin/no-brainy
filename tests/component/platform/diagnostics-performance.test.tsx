import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiClient = vi.fn()
vi.mock('@/lib/api-client', () => ({
  apiClient: (...args: unknown[]) => apiClient(...args),
}))

import { Diagnostics } from '@/components/diagnostics/diagnostics'

const DAYS = [
  '2026-12-23',
  '2026-12-24',
  '2026-12-25',
  '2026-12-26',
  '2026-12-27',
  '2026-12-28',
  '2026-12-29',
]

const performance = (range: string, metric: string) => ({
  success: true,
  data: {
    range,
    release: 'nobrainy-00042',
    vitals: [
      { metric: 'LCP', p75: 2100, rating: 'good', samples: 40, previousP75: 2625, change: -20 },
      {
        metric: 'INP',
        p75: 350,
        rating: 'needs-improvement',
        samples: 22,
        previousP75: null,
        change: null,
      },
      { metric: 'CLS', p75: 0.312, rating: 'poor', samples: 40, previousP75: null, change: null },
      { metric: 'FCP', p75: null, rating: null, samples: 0, previousP75: null, change: null },
      { metric: 'TTFB', p75: 420, rating: 'good', samples: 40, previousP75: 400, change: 5 },
    ],
    pages: [
      { route: '/notes/[id]', views: 12, lcp: 3900, inp: 260, cls: 0.146 },
      { route: '/tasks', views: 50, lcp: 1501, inp: 90, cls: 0.02 },
      { route: '/settings', views: 3, lcp: null, inp: null, cls: null },
    ],
    apis: [
      {
        method: 'POST',
        route: '/api/stash/upload',
        calls: 10,
        errorRate: 10,
        serverMedian: null,
        serverP95: null,
        clientMedian: 800,
        clientP95: 2401,
      },
      {
        method: 'GET',
        route: '/api/tasks',
        calls: 200,
        errorRate: 1,
        serverMedian: 40,
        serverP95: 120,
        clientMedian: 95,
        clientP95: 400,
      },
    ],
    trend: {
      metric,
      unit: range === '24h' ? 'hour' : 'day',
      points: DAYS.map((bucket, index) => ({
        bucket,
        samples: index === 4 ? 12 : index === 6 ? 5 : 0,
        p75: index === 4 ? 2300 : index === 6 ? 1900 : null,
      })),
      releases: [
        {
          release: 'nobrainy-00042',
          bucket: '2026-12-27',
          firstSeenAt: '2026-12-27T08:00:00.000Z',
        },
      ],
    },
  },
})

const nothing = (range: string, metric: string) => ({
  success: true,
  data: {
    range,
    release: 'dev',
    vitals: ['LCP', 'INP', 'CLS', 'FCP', 'TTFB'].map((name) => ({
      metric: name,
      p75: null,
      rating: null,
      samples: 0,
      previousP75: null,
      change: null,
    })),
    pages: [],
    apis: [],
    trend: {
      metric,
      unit: 'day',
      points: DAYS.map((bucket) => ({ bucket, samples: 0, p75: null })),
      releases: [],
    },
  },
})

const paramsOf = (url: string) => new URL(url, 'https://nobrainy.com').searchParams

function answerWith(build: typeof performance) {
  apiClient.mockImplementation((url: string) => {
    if (url.startsWith('/api/diagnostics/access')) {
      return Promise.resolve({ success: true, data: { admin: true, openCrashGroups: 2 } })
    }
    if (url.startsWith('/api/diagnostics/performance')) {
      const params = paramsOf(url)
      return Promise.resolve(build(params.get('range')!, params.get('metric')!))
    }
    if (url.startsWith('/api/diagnostics/crashes')) {
      return Promise.resolve({
        success: true,
        data: { range: '7d', open: 0, resolved: 0, groups: [] },
      })
    }
    return Promise.reject(new Error(`unexpected ${url}`))
  })
}

function renderDiagnostics() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Diagnostics />
    </QueryClientProvider>
  )
}

describe('Diagnostics (site diagnostics page: performance)', () => {
  beforeEach(() => {
    apiClient.mockReset()
    answerWith(performance)
  })

  it('rates each Core Web Vital at its 75th percentile, in words, against the previous period', async () => {
    renderDiagnostics()
    const lcp = await screen.findByTestId('vital-tile-LCP')
    expect(lcp).toHaveTextContent('2.1 s')
    expect(lcp).toHaveTextContent('Good')
    expect(lcp).toHaveTextContent('−20%')
    expect(lcp).toHaveTextContent(/previous 7 days/i)
    const inp = screen.getByTestId('vital-tile-INP')
    expect(inp).toHaveTextContent('350 ms')
    expect(inp).toHaveTextContent('Needs improvement')
    expect(inp).toHaveTextContent(/nothing earlier to compare/i)
    const cls = screen.getByTestId('vital-tile-CLS')
    expect(cls).toHaveTextContent('0.31')
    expect(cls).toHaveTextContent('Poor')
    expect(screen.getByTestId('vital-tile-FCP')).toHaveTextContent(/no data yet/i)
    const ttfb = screen.getByTestId('vital-tile-TTFB')
    expect(ttfb).toHaveTextContent('420 ms')
    expect(ttfb).toHaveTextContent('+5%')
  })

  it('starts on 7 days and refetches when the range changes', async () => {
    renderDiagnostics()
    await screen.findByTestId('vital-tile-LCP')
    expect(apiClient).toHaveBeenCalledWith('/api/diagnostics/performance?range=7d&metric=LCP')
    const group = screen.getByRole('radiogroup', { name: /time range/i })
    expect(within(group).getAllByRole('radio')).toHaveLength(3)
    expect(screen.getByTestId('diagnostics-range-7d')).toBeChecked()

    fireEvent.click(screen.getByTestId('diagnostics-range-24h'))
    await waitFor(() =>
      expect(apiClient).toHaveBeenCalledWith('/api/diagnostics/performance?range=24h&metric=LCP')
    )
    await waitFor(() =>
      expect(screen.getByTestId('vital-tile-LCP')).toHaveTextContent(/previous 24 hours/i)
    )
  })

  it('charts the metric of the chosen tile, with release markers and the same numbers as a table', async () => {
    renderDiagnostics()
    const lcp = await screen.findByTestId('vital-tile-LCP')
    expect(lcp).toHaveAttribute('aria-pressed', 'true')
    const trend = screen.getByTestId('perf-trend')
    expect(trend).toHaveTextContent(/LCP/)
    expect(trend).toHaveTextContent('nobrainy-00042')
    const rows = within(trend).getAllByRole('row')
    expect(rows).toHaveLength(DAYS.length + 1)
    expect(rows[5]).toHaveTextContent('2.3 s')
    expect(rows[5]).toHaveTextContent('12')
    expect(rows[6]).toHaveTextContent(/no data/i)

    fireEvent.click(screen.getByTestId('vital-tile-INP'))
    await waitFor(() =>
      expect(apiClient).toHaveBeenCalledWith('/api/diagnostics/performance?range=7d&metric=INP')
    )
    await waitFor(() => expect(screen.getByTestId('perf-trend')).toHaveTextContent(/INP/))
    expect(screen.getByTestId('vital-tile-INP')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('vital-tile-LCP')).toHaveAttribute('aria-pressed', 'false')
  })

  it('reads out a point of the trend from the keyboard', async () => {
    renderDiagnostics()
    const trend = await screen.findByTestId('perf-trend')
    const plot = within(trend).getByRole('group')
    fireEvent.focus(plot)
    const tooltip = await within(trend).findByRole('status')
    expect(tooltip).toHaveTextContent('1.9 s')
    fireEvent.keyDown(plot, { key: 'ArrowLeft' })
    expect(within(trend).getByRole('status')).toHaveTextContent(/no data/i)
    fireEvent.keyDown(plot, { key: 'ArrowLeft' })
    expect(within(trend).getByRole('status')).toHaveTextContent('2.3 s')
    expect(within(trend).getByRole('status')).toHaveTextContent('nobrainy-00042')
  })

  it('lists pages with views and their vitals', async () => {
    renderDiagnostics()
    const slow = await screen.findByTestId('perf-page-row-/notes/[id]')
    expect(slow).toHaveTextContent('/notes/[id]')
    expect(slow).toHaveTextContent('12')
    expect(slow).toHaveTextContent('3.9 s')
    expect(slow).toHaveTextContent('260 ms')
    expect(slow).toHaveTextContent('0.15')
    expect(slow).toHaveTextContent(/needs improvement/i)
    const unmeasured = screen.getByTestId('perf-page-row-/settings')
    expect(within(unmeasured).getAllByText('—')).toHaveLength(3)
    const table = slow.closest('table')!
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent)
    ).toEqual(['Page', 'Views', 'LCP', 'INP', 'CLS'])
  })

  it('lists API routes with server time beside browser time', async () => {
    renderDiagnostics()
    const tasks = await screen.findByTestId('perf-api-row-GET-/api/tasks')
    expect(tasks).toHaveTextContent('GET')
    expect(tasks).toHaveTextContent('200')
    expect(tasks).toHaveTextContent('1%')
    expect(tasks).toHaveTextContent('40 ms')
    expect(tasks).toHaveTextContent('120 ms')
    expect(tasks).toHaveTextContent('95 ms')
    expect(tasks).toHaveTextContent('400 ms')
    const upload = screen.getByTestId('perf-api-row-POST-/api/stash/upload')
    expect(upload).toHaveTextContent('10%')
    expect(upload).toHaveTextContent('2.4 s')
    expect(within(upload).getAllByText('—')).toHaveLength(2)
  })

  it('says so when nothing has been measured yet', async () => {
    answerWith(nothing)
    renderDiagnostics()
    expect(await screen.findByTestId('diagnostics-performance-empty')).toHaveTextContent(
      /nothing measured/i
    )
    expect(screen.queryByTestId('perf-trend')).not.toBeInTheDocument()
  })

  it('offers Retry when the numbers cannot be loaded', async () => {
    apiClient.mockImplementation((url: string) =>
      url.startsWith('/api/diagnostics/access')
        ? Promise.resolve({ success: true, data: { admin: true, openCrashGroups: 0 } })
        : Promise.reject({ success: false, error: { code: 'INTERNAL_ERROR', message: 'x' } })
    )
    renderDiagnostics()
    fireEvent.click(await screen.findByRole('button', { name: /retry/i }))
    await waitFor(() =>
      expect(
        apiClient.mock.calls.filter(([url]) => String(url).includes('/performance')).length
      ).toBeGreaterThan(1)
    )
  })

  it('has two tabs, moved between with the arrow keys, and shows how many crash groups are open', async () => {
    renderDiagnostics()
    await screen.findByTestId('vital-tile-LCP')
    const tabs = within(screen.getByRole('tablist')).getAllByRole('tab')
    expect(tabs).toHaveLength(2)
    const performanceTab = screen.getByTestId('diagnostics-tab-performance')
    const crashesTab = screen.getByTestId('diagnostics-tab-crashes')
    expect(performanceTab).toHaveAttribute('aria-selected', 'true')
    await waitFor(() => expect(crashesTab).toHaveTextContent('2'))

    fireEvent.keyDown(performanceTab, { key: 'ArrowRight' })
    expect(crashesTab).toHaveAttribute('aria-selected', 'true')
    expect(crashesTab).toHaveFocus()
    expect(await screen.findByTestId('diagnostics-crashes-empty')).toBeInTheDocument()
    expect(screen.queryByTestId('vital-tile-LCP')).not.toBeInTheDocument()
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', crashesTab.id)
  })
})
