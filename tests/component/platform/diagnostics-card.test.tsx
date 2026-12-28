import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiClient = vi.fn()
vi.mock('@/lib/api-client', () => ({
  apiClient: (...args: unknown[]) => apiClient(...args),
}))

import { DiagnosticsCard } from '@/components/diagnostics/diagnostics-card'

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <DiagnosticsCard />
    </QueryClientProvider>
  )
}

describe('DiagnosticsCard (Settings link to site diagnostics)', () => {
  beforeEach(() => {
    apiClient.mockReset()
  })

  it('links the administrator to the page and says how many crash groups are open', async () => {
    apiClient.mockResolvedValue({ success: true, data: { admin: true, openCrashGroups: 3 } })
    renderCard()
    const card = await screen.findByTestId('diagnostics-card')
    expect(apiClient).toHaveBeenCalledWith('/api/diagnostics/access')
    expect(card).toHaveAttribute('href', '/settings/diagnostics')
    expect(card).toHaveTextContent('3 open crash groups')
    expect(screen.getByRole('heading', { name: /diagnostics/i })).toBeInTheDocument()
  })

  it('says so when nothing is open, in the singular when one is', async () => {
    apiClient.mockResolvedValue({ success: true, data: { admin: true, openCrashGroups: 0 } })
    const first = renderCard()
    expect(await screen.findByTestId('diagnostics-card')).toHaveTextContent(/no open crashes/i)
    first.unmount()
    apiClient.mockResolvedValue({ success: true, data: { admin: true, openCrashGroups: 1 } })
    renderCard()
    expect(await screen.findByTestId('diagnostics-card')).toHaveTextContent('1 open crash group')
    expect(screen.getByTestId('diagnostics-card')).not.toHaveTextContent('groups')
  })

  it('shows nothing at all to an account that is not the administrator', async () => {
    apiClient.mockResolvedValue({ success: true, data: { admin: false } })
    const { container } = renderCard()
    await waitFor(() => expect(apiClient).toHaveBeenCalled())
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })

  it('shows nothing when access cannot be checked', async () => {
    apiClient.mockImplementation(() =>
      Promise.reject({ success: false, error: { code: 'INTERNAL_ERROR', message: '' } })
    )
    const { container } = renderCard()
    await waitFor(() => expect(apiClient).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})
