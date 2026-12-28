import { ShieldCheck } from 'lucide-react'
import { FadeIn } from '@/components/motion'
import type { AuthorizeParams } from '@/lib/oauth/authorize'
import { hasScope, SCOPE_READ, SCOPE_WRITE } from '@/lib/oauth/scopes'

export interface OAuthConsentProps {
  /** Name the app registered with. Self-declared, so the redirect host is shown beside it. */
  clientName: string
  /** Host the browser is sent to after the decision; a client cannot fake this. */
  redirectHost: string
  userEmail: string
  /** Granted scope string, already validated. */
  scope: string
  /** The authorization request, posted back unchanged with the decision. */
  params: AuthorizeParams
}

const button =
  'flex flex-1 items-center justify-center border-2 border-retro-dark py-2.5 font-mono text-sm font-bold shadow-hard hover-shadow-grow'

/**
 * Consent screen for connecting an AI assistant. A plain form post, so the
 * decision works before hydration and never depends on client-side script.
 */
export function OAuthConsent({
  clientName,
  redirectHost,
  userEmail,
  scope,
  params,
}: OAuthConsentProps) {
  return (
    <FadeIn data-testid="oauth-consent" className="w-full space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="font-display text-2xl font-bold tracking-tight text-retro-dark">
          Connect to NoBrainy
        </h1>
        <p className="text-sm text-muted-foreground">
          <strong data-testid="oauth-consent-client" className="break-words text-retro-dark">
            {clientName}
          </strong>{' '}
          wants to use your workspace.
        </p>
      </div>

      <div className="border-2 border-retro-dark/15 bg-retro-blue/5 p-3 text-sm text-retro-dark/80">
        After you choose, your browser goes to{' '}
        <span data-testid="oauth-consent-redirect" className="font-mono font-bold text-retro-dark">
          {redirectHost}
        </span>
        . Continue only if you started this from that app.
      </div>

      <div className="space-y-2">
        <p className="font-mono text-xs uppercase tracking-wider text-retro-dark/70">
          It will be able to
        </p>
        <ul className="space-y-1.5 text-sm text-retro-dark">
          {hasScope(scope, SCOPE_READ) && (
            <li data-testid="oauth-consent-scope-read">
              Read your tasks, notes, plans, goals, projects, and inbox
            </li>
          )}
          {hasScope(scope, SCOPE_WRITE) && (
            <li data-testid="oauth-consent-scope-write">
              Create and change tasks, notes, today&apos;s plan, and inbox captures
            </li>
          )}
        </ul>
        <p className="flex items-start gap-2 text-sm text-retro-dark/60">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          It cannot delete anything, and you can disconnect it in Settings at any time.
        </p>
      </div>

      <form
        method="post"
        action="/api/oauth/authorize"
        aria-label={`Allow ${clientName} to use NoBrainy`}
        className="space-y-3"
      >
        {Object.entries(params).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <div className="flex gap-3">
          <button
            type="submit"
            name="decision"
            value="deny"
            data-testid="oauth-consent-deny"
            className={`${button} bg-white text-retro-dark`}
          >
            Deny
          </button>
          <button
            type="submit"
            name="decision"
            value="allow"
            data-testid="oauth-consent-allow"
            className={`${button} bg-retro-blue text-white`}
          >
            Allow
          </button>
        </div>
        <p className="text-center text-xs text-muted-foreground">Signed in as {userEmail}</p>
      </form>
    </FadeIn>
  )
}
