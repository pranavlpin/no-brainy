import { NextRequest, NextResponse } from 'next/server'
import { getAuthUser } from '@/lib/auth/middleware'
import {
  authorizeRedirect,
  checkAuthorizeRequest,
  createAuthCode,
  pickAuthorizeParams,
} from '@/lib/oauth/authorize'
import { publicOrigin } from '@/lib/oauth/urls'

const text = (message: string, status: number) =>
  new NextResponse(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })

/**
 * The consent decision. Posted by the form on `/oauth/authorize` with the
 * user's session cookie; every request parameter is validated again here, so
 * nothing in the form's hidden fields is trusted.
 */
export async function POST(req: NextRequest) {
  // The session cookie is SameSite=Lax, so a cross-site post arrives signed
  // out; the Origin check refuses it outright as a second line of defense.
  const origin = req.headers.get('origin')
  if (origin && origin !== publicOrigin()) return text('Cross-site request refused.', 403)

  try {
    const form = await req.formData()
    const params = pickAuthorizeParams((name) => {
      const value = form.get(name)
      return typeof value === 'string' ? value : null
    })

    const user = await getAuthUser()
    if (!user) {
      const back = `/oauth/authorize?${new URLSearchParams(params).toString()}`
      const login = new URL('/login', publicOrigin())
      login.searchParams.set('callbackUrl', back)
      return NextResponse.redirect(login, 303)
    }

    const check = await checkAuthorizeRequest(params)
    if (!check.ok) {
      return 'redirectTo' in check
        ? NextResponse.redirect(check.redirectTo, 303)
        : text(check.message, 400)
    }
    const { request } = check

    if (form.get('decision') !== 'allow') {
      return NextResponse.redirect(
        authorizeRedirect(request.redirectUri, {
          error: 'access_denied',
          error_description: 'The request was denied',
          state: request.state,
        }),
        303
      )
    }

    const code = await createAuthCode(request, user.id)
    return NextResponse.redirect(
      authorizeRedirect(request.redirectUri, { code, state: request.state }),
      303
    )
  } catch (error) {
    console.error('[oauth/authorize]', error)
    return text('Something went wrong. Close this tab and try connecting again.', 500)
  }
}
