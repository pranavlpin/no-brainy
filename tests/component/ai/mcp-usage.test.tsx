import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiClient = vi.fn()
vi.mock('@/lib/api-client', () => ({
  apiClient: (...args: unknown[]) => apiClient(...args),
}))

import { McpUsage } from '@/components/ai/mcp-usage'

const DAYS = [
  '2026-12-23',
  '2026-12-24',
  '2026-12-25',
  '2026-12-26',
  '2026-12-27',
  '2026-12-28',
  '2026-12-29',
]

const usage = (days: number) => ({
  success: true,
  data: {
    days,
    totals: { calls: 120, failures: 6, successRate: 95, medianMs: 180, p95Ms: 1250 },
    previous: { calls: 100, failures: 10, successRate: 90, medianMs: 200, p95Ms: 1000 },
    change: { calls: 20, successRate: 5, medianMs: -10, p95Ms: 25 },
    byDay: DAYS.map((date, index) => ({
      date,
      calls: index === 2 ? 100 : index === 6 ? 20 : 0,
      failures: index === 2 ? 5 : index === 6 ? 1 : 0,
    })),
    byTool: [
      { tool: 'add_expense', calls: 80, failures: 6, medianMs: 210 },
      { tool: 'get_today', calls: 40, failures: 0, medianMs: 90 },
    ],
    byConnection: [
      {
        id: 'g1',
        clientName: 'Claude',
        calls: 100,
        failures: 6,
        lastCallAt: '2026-12-28T19:58:00.000Z',
      },
      {
        id: 'g2',
        clientName: 'ChatGPT',
        calls: 20,
        failures: 0,
        lastCallAt: '2026-12-27T10:00:00.000Z',
      },
    ],
    recent: [
      {
        id: 'c2',
        at: '2026-12-28T19:30:00.000Z',
        connectionId: 'g2',
        clientName: 'ChatGPT',
        tool: 'get_today',
        ok: true,
        errorKind: null,
        durationMs: 50,
      },
      {
        id: 'c1',
        at: '2026-12-28T19:00:00.000Z',
        connectionId: 'g1',
        clientName: 'Claude',
        tool: 'add_expense',
        ok: false,
        errorKind: 'refused',
        durationMs: 31,
      },
    ],
  },
})

const empty = (days: number) => ({
  success: true,
  data: {
    days,
    totals: { calls: 0, failures: 0, successRate: null, medianMs: null, p95Ms: null },
    previous: { calls: 0, failures: 0, successRate: null, medianMs: null, p95Ms: null },
    change: { calls: null, successRate: null, medianMs: null, p95Ms: null },
    byDay: DAYS.map((date) => ({ date, calls: 0, failures: 0 })),
    byTool: [],
    byConnection: [],
    recent: [],
  },
})

const daysOf = (url: string) =>
  Number(new URL(url, 'https://nobrainy.com').searchParams.get('days'))

function renderUsage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <McpUsage />
    </QueryClientProvider>
  )
}

describe('McpUsage (AI assistants page: usage)', () => {
  beforeEach(() => {
    apiClient.mockReset()
    apiClient.mockImplementation((url: string) => Promise.resolve(usage(daysOf(url))))
  })

  it('shows calls, success rate, and response times with the change on the previous period', async () => {
    renderUsage()
    const calls = await screen.findByTestId('mcp-usage-tile-calls')
    expect(calls).toHaveTextContent('120')
    expect(calls).toHaveTextContent('+20%')
    const success = screen.getByTestId('mcp-usage-tile-success')
    expect(success).toHaveTextContent('95%')
    expect(success).toHaveTextContent('+5 pts')
    const median = screen.getByTestId('mcp-usage-tile-median')
    expect(median).toHaveTextContent('180 ms')
    expect(median).toHaveTextContent('−10%')
    const p95 = screen.getByTestId('mcp-usage-tile-p95')
    expect(p95).toHaveTextContent('1.3 s')
    expect(p95).toHaveTextContent('+25%')
    expect(calls).toHaveTextContent(/previous 30 days/i)
  })

  it('starts on 30 days and refetches when the range changes', async () => {
    renderUsage()
    await screen.findByTestId('mcp-usage-tile-calls')
    expect(apiClient).toHaveBeenCalledWith('/api/settings/mcp-usage?days=30')
    const group = screen.getByRole('radiogroup', { name: /time range/i })
    expect(within(group).getAllByRole('radio')).toHaveLength(3)
    expect(screen.getByTestId('mcp-usage-range-30')).toBeChecked()

    fireEvent.click(screen.getByTestId('mcp-usage-range-7'))
    await waitFor(() => expect(apiClient).toHaveBeenCalledWith('/api/settings/mcp-usage?days=7'))
    expect(screen.getByTestId('mcp-usage-range-7')).toBeChecked()
    await waitFor(() =>
      expect(screen.getByTestId('mcp-usage-tile-calls')).toHaveTextContent(/previous 7 days/i)
    )
  })

  it('charts calls per day with a legend and the same numbers as a table', async () => {
    renderUsage()
    const chart = await screen.findByTestId('mcp-usage-by-day')
    expect(chart).toHaveTextContent('Succeeded')
    expect(chart).toHaveTextContent('Failed')
    const rows = within(chart).getAllByRole('row')
    expect(rows).toHaveLength(DAYS.length + 1)
    expect(rows[3]).toHaveTextContent('100')
    expect(rows[3]).toHaveTextContent('5')
  })

  it('reads out a day from the keyboard', async () => {
    renderUsage()
    const chart = await screen.findByTestId('mcp-usage-by-day')
    const plot = within(chart).getByRole('group', { name: /calls per day/i })
    fireEvent.focus(plot)
    const tip = await screen.findByTestId('mcp-usage-by-day-tooltip')
    expect(tip).toHaveTextContent('20 calls')
    expect(tip).toHaveTextContent('1 failed')
    fireEvent.keyDown(plot, { key: 'ArrowLeft' })
    await waitFor(() =>
      expect(screen.getByTestId('mcp-usage-by-day-tooltip')).toHaveTextContent('0 calls')
    )
    fireEvent.keyDown(plot, { key: 'Home' })
    await waitFor(() =>
      expect(screen.getByTestId('mcp-usage-by-day-tooltip')).toHaveTextContent(/23 Dec/)
    )
  })

  it('ranks tools with their calls and failures', async () => {
    renderUsage()
    const expense = await screen.findByTestId('mcp-usage-tool-add_expense')
    expect(expense).toHaveTextContent('add_expense')
    expect(expense).toHaveTextContent('80')
    expect(expense).toHaveTextContent('6 failed')
    const today = screen.getByTestId('mcp-usage-tool-get_today')
    expect(today).toHaveTextContent('40')
    expect(today).not.toHaveTextContent(/failed/i)
    const tools = screen.getAllByTestId(/^mcp-usage-tool-/)
    expect(tools.map((el) => el.getAttribute('data-testid'))).toEqual([
      'mcp-usage-tool-add_expense',
      'mcp-usage-tool-get_today',
    ])
  })

  it('lists recent calls and filters them by connection', async () => {
    renderUsage()
    const failed = await screen.findByTestId('mcp-usage-activity-row-c1')
    expect(failed).toHaveTextContent('Claude')
    expect(failed).toHaveTextContent('add_expense')
    expect(failed).toHaveTextContent('Refused')
    expect(failed).toHaveTextContent('31 ms')
    expect(screen.getByTestId('mcp-usage-activity-row-c2')).toHaveTextContent('OK')

    fireEvent.change(screen.getByLabelText(/show calls from/i), { target: { value: 'g1' } })
    expect(screen.queryByTestId('mcp-usage-activity-row-c2')).toBeNull()
    expect(screen.getByTestId('mcp-usage-activity-row-c1')).toBeInTheDocument()
  })

  it('says so when nothing has been called, and keeps the range switch', async () => {
    apiClient.mockImplementation((url: string) => Promise.resolve(empty(daysOf(url))))
    renderUsage()
    expect(await screen.findByTestId('mcp-usage-empty')).toBeInTheDocument()
    expect(screen.queryByTestId('mcp-usage-tile-calls')).toBeNull()
    expect(screen.queryByTestId('mcp-usage-activity')).toBeNull()
    expect(screen.getByTestId('mcp-usage-range-90')).toBeInTheDocument()
  })

  it('offers a retry when usage cannot be loaded', async () => {
    apiClient.mockRejectedValueOnce({ success: false, error: { code: 'X', message: 'nope' } })
    renderUsage()
    fireEvent.click(await screen.findByRole('button', { name: /retry/i }))
    expect(await screen.findByTestId('mcp-usage-tile-calls')).toHaveTextContent('120')
  })
})
