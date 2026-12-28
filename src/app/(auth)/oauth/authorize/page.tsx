import { redirect } from 'next/navigation'
import { OAuthConsent } from '@/components/ai/oauth-consent'
import { getCurrentUser } from '@/lib/auth/session'
import { checkAuthorizeRequest, pickAuthorizeParams } from '@/lib/oauth/authorize'
import { redirectHost } from '@/lib/oauth/redirects'

export const metadata = {
  title: 'Connect an app - NoBrainy',
}

export const dynamic = 'force-dynamic'

type Search = Record<string, string | string[] | undefined>

/**
 * OAuth authorization endpoint. Checks the request, sends signed-out visitors
 * through login and back, then asks the user to allow or deny the assistant.
 */
export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams
  const params = pickAuthorizeParams((name) => {
    const value = search[name]
    return Array.isArray(value) ? value[0] : value
  })

  const check = await checkAuthorizeRequest(params)
  if (!check.ok) {
    if ('redirectTo' in check) redirect(check.redirectTo)
    return (
      <div data-testid="oauth-problem" className="w-full space-y-3 text-center">
        <h1 className="font-display text-2xl font-bold tracking-tight text-retro-dark">
          This connection can&apos;t continue
        </h1>
        <p className="text-sm text-muted-foreground">{check.message}</p>
        <p className="text-sm text-muted-foreground">
          Close this tab and start again from the app you were connecting.
        </p>
      </div>
    )
  }

  const user = await getCurrentUser()
  if (!user) {
    const back = `/oauth/authorize?${new URLSearchParams(params).toString()}`
    redirect(`/login?callbackUrl=${encodeURIComponent(back)}`)
  }

  const { request } = check
  return (
    <OAuthConsent
      clientName={request.client.name}
      redirectHost={redirectHost(request.redirectUri)}
      userEmail={user.email}
      scope={request.scope}
      params={params}
    />
  )
}
