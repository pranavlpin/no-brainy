import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiClient = vi.fn()
vi.mock('@/lib/api-client', () => ({
  apiClient: (...args: unknown[]) => apiClient(...args),
}))

import { McpConnections } from '@/components/ai/mcp-connections'

const URL = 'https://nobrainy.com/api/mcp'
const listing = {
  success: true,
  data: {
    url: URL,
    connections: [
      {
        id: 'g1',
        clientName: 'Claude',
        canWrite: true,
        createdAt: '2026-12-20T05:00:00.000Z',
        lastUsedAt: '2026-12-27T05:00:00.000Z',
        status: 'active',
        revokedAt: null,
        disconnectedAt: null,
        calls30d: 12,
      },
      {
        id: 'g2',
        clientName: 'ChatGPT',
        canWrite: false,
        createdAt: '2026-12-22T05:00:00.000Z',
        lastUsedAt: null,
        status: 'never_used',
        revokedAt: null,
        disconnectedAt: null,
        calls30d: 0,
      },
    ],
  },
}

const disconnected = (id: string) => ({
  ...listing.data.connections[0],
  id,
  status: 'disconnected',
  revokedAt: '2026-12-26T05:00:00.000Z',
  disconnectedAt: '2026-12-26T05:00:00.000Z',
})

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <McpConnections />
    </QueryClientProvider>
  )
}

describe('McpConnections (Settings: Connect Claude or ChatGPT)', () => {
  beforeEach(() => {
    apiClient.mockReset()
  })

  it('shows the connector address with a working copy button', async () => {
    apiClient.mockResolvedValue(listing)
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderSection()
    expect(await screen.findByTestId('mcp-url')).toHaveTextContent(URL)
    fireEvent.click(screen.getByTestId('mcp-url-copy'))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(URL))
  })

  it('lists each connected app by id with its access and last use', async () => {
    apiClient.mockResolvedValue(listing)
    renderSection()
    const claude = await screen.findByTestId('mcp-connection-g1')
    expect(claude).toHaveTextContent('Claude')
    expect(claude).toHaveTextContent(/read and write/i)
    const chatgpt = screen.getByTestId('mcp-connection-g2')
    expect(chatgpt).toHaveTextContent('ChatGPT')
    expect(chatgpt).toHaveTextContent(/read only/i)
    expect(chatgpt).toHaveTextContent(/not used yet/i)
    expect(screen.getByTestId('mcp-connection-revoke-g1')).toHaveAccessibleName('Disconnect Claude')
  })

  it('shows a status for each app and how much it was used', async () => {
    apiClient.mockResolvedValue(listing)
    renderSection()
    expect(await screen.findByTestId('mcp-connection-status-g1')).toHaveTextContent('Active')
    expect(screen.getByTestId('mcp-connection-status-g2')).toHaveTextContent('Never used')
    expect(screen.getByTestId('mcp-connection-g1')).toHaveTextContent(
      /12 calls in the last 30 days/i
    )
  })

  it('lists a disconnected app as disconnected, with no Disconnect button', async () => {
    apiClient.mockResolvedValue({
      success: true,
      data: { url: URL, connections: [...listing.data.connections, disconnected('g3')] },
    })
    renderSection()
    expect(await screen.findByTestId('mcp-connection-status-g3')).toHaveTextContent('Disconnected')
    expect(screen.queryByTestId('mcp-connection-revoke-g3')).toBeNull()
    expect(screen.getByTestId('mcp-connection-revoke-g1')).toBeInTheDocument()
  })

  it('says so when nothing is connected', async () => {
    apiClient.mockResolvedValue({ success: true, data: { url: URL, connections: [] } })
    renderSection()
    expect(await screen.findByTestId('mcp-connections-empty')).toBeInTheDocument()
  })

  it('explains how to connect each assistant on demand', async () => {
    apiClient.mockResolvedValue(listing)
    renderSection()
    const toggle = await screen.findByTestId('mcp-howto-claude')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(await screen.findByTestId('mcp-howto-claude-steps')).toHaveTextContent(
      /custom connector/i
    )
  })

  it('marks a connection disconnected at once and restores it when the request fails', async () => {
    let failRevoke: (reason: unknown) => void = () => {}
    apiClient.mockImplementation((url: string, options?: { method?: string }) => {
      if (options?.method === 'DELETE') {
        return new Promise((_resolve, reject) => {
          failRevoke = reject
        })
      }
      return Promise.resolve(listing)
    })
    renderSection()
    fireEvent.click(await screen.findByTestId('mcp-connection-revoke-g1'))
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }))

    await waitFor(() =>
      expect(screen.getByTestId('mcp-connection-status-g1')).toHaveTextContent('Disconnected')
    )
    expect(screen.queryByTestId('mcp-connection-revoke-g1')).toBeNull()
    expect(apiClient).toHaveBeenCalledWith('/api/settings/mcp-connections/g1', { method: 'DELETE' })
    expect(screen.getByTestId('mcp-connection-g2')).toBeInTheDocument()

    failRevoke({ success: false, error: { code: 'INTERNAL_ERROR', message: 'nope' } })
    expect(await screen.findByTestId('mcp-connection-revoke-g1')).toBeInTheDocument()
    expect(screen.getByTestId('mcp-connection-status-g1')).toHaveTextContent('Active')
  })

  it('keeps a connection disconnected when the request succeeds', async () => {
    let current: unknown[] = listing.data.connections
    apiClient.mockImplementation((url: string, options?: { method?: string }) => {
      if (options?.method === 'DELETE') {
        current = [current[1], disconnected('g1')]
        return Promise.resolve({ success: true, data: { id: 'g1' } })
      }
      return Promise.resolve({ success: true, data: { url: URL, connections: current } })
    })
    renderSection()
    fireEvent.click(await screen.findByTestId('mcp-connection-revoke-g1'))
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }))
    await waitFor(() => expect(screen.queryByTestId('mcp-connection-revoke-g1')).toBeNull())
    expect(screen.getByTestId('mcp-connection-status-g1')).toHaveTextContent('Disconnected')
    expect(screen.getByTestId('mcp-connection-g2')).toBeInTheDocument()
  })
})
