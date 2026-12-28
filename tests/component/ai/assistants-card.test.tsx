import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiClient = vi.fn()
vi.mock('@/lib/api-client', () => ({
  apiClient: (...args: unknown[]) => apiClient(...args),
}))

import { AssistantsCard } from '@/components/ai/assistants-card'

const connection = (id: string, status: string) => ({
  id,
  clientName: id,
  canWrite: true,
  createdAt: '2026-12-20T05:00:00.000Z',
  lastUsedAt: null,
  status,
  revokedAt: null,
  disconnectedAt: null,
  calls30d: 0,
})

const listing = (connections: unknown[]) => ({
  success: true,
  data: { url: 'https://nobrainy.com/api/mcp', connections },
})

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AssistantsCard />
    </QueryClientProvider>
  )
}

describe('AssistantsCard (Settings: link to the AI assistants page)', () => {
  beforeEach(() => {
    apiClient.mockReset()
  })

  it('links to the assistants page', async () => {
    apiClient.mockResolvedValue(listing([]))
    renderCard()
    const card = await screen.findByTestId('assistants-card')
    expect(card).toHaveAttribute('href', '/settings/assistants')
  })

  it('counts the apps that are connected, leaving out disconnected ones', async () => {
    apiClient.mockResolvedValue(
      listing([
        connection('g1', 'active'),
        connection('g2', 'never_used'),
        connection('g3', 'disconnected'),
      ])
    )
    renderCard()
    expect(await screen.findByText('2 apps connected')).toBeInTheDocument()
  })

  it('uses the singular for one app', async () => {
    apiClient.mockResolvedValue(listing([connection('g1', 'connected')]))
    renderCard()
    expect(await screen.findByText('1 app connected')).toBeInTheDocument()
  })

  it('says when nothing is connected yet', async () => {
    apiClient.mockResolvedValue(listing([connection('g3', 'disconnected')]))
    renderCard()
    expect(await screen.findByText('Nothing connected yet')).toBeInTheDocument()
  })
})
