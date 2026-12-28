import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { OAuthConsent } from '@/components/ai/oauth-consent'

const params = {
  response_type: 'code',
  client_id: 'client_1',
  redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
  scope: 'nobrainy:read nobrainy:write',
  state: 'xyz',
  code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  code_challenge_method: 'S256',
  resource: 'https://nobrainy.com/api/mcp',
}

function renderConsent(scope = 'nobrainy:read nobrainy:write') {
  return render(
    <OAuthConsent
      clientName="Claude"
      redirectHost="claude.ai"
      userEmail="owner@example.com"
      scope={scope}
      params={params}
    />
  )
}

describe('OAuthConsent', () => {
  it('names the app, where the browser goes next, and who is signed in', () => {
    renderConsent()
    const consent = screen.getByTestId('oauth-consent')
    expect(screen.getByTestId('oauth-consent-client')).toHaveTextContent('Claude')
    expect(screen.getByTestId('oauth-consent-redirect')).toHaveTextContent('claude.ai')
    expect(consent).toHaveTextContent('owner@example.com')
    expect(consent).toHaveTextContent(/cannot delete/i)
  })

  it('lists write access only when it was requested', () => {
    renderConsent()
    expect(screen.getByTestId('oauth-consent-scope-read')).toBeInTheDocument()
    expect(screen.getByTestId('oauth-consent-scope-write')).toBeInTheDocument()
  })

  it('shows a read-only request as read-only', () => {
    renderConsent('nobrainy:read')
    expect(screen.getByTestId('oauth-consent-scope-read')).toBeInTheDocument()
    expect(screen.queryByTestId('oauth-consent-scope-write')).toBeNull()
  })

  it('posts every request parameter back to the decision endpoint', () => {
    renderConsent()
    const form = screen.getByRole('form', { name: /allow claude/i }) as HTMLFormElement
    expect(form.getAttribute('method')).toBe('post')
    expect(form.getAttribute('action')).toBe('/api/oauth/authorize')
    for (const [name, value] of Object.entries(params)) {
      const input = form.querySelector(`input[type="hidden"][name="${name}"]`) as HTMLInputElement
      expect(input, name).not.toBeNull()
      expect(input.value).toBe(value)
    }
  })

  it('offers Deny before Allow, each a submit button carrying its decision', () => {
    renderConsent()
    const form = screen.getByRole('form', { name: /allow claude/i })
    const deny = within(form).getByTestId('oauth-consent-deny') as HTMLButtonElement
    const allow = within(form).getByTestId('oauth-consent-allow') as HTMLButtonElement
    expect(deny.type).toBe('submit')
    expect(allow.type).toBe('submit')
    expect([deny.name, deny.value]).toEqual(['decision', 'deny'])
    expect([allow.name, allow.value]).toEqual(['decision', 'allow'])
    expect(deny.compareDocumentPosition(allow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
