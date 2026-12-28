import { NextRequest, NextResponse } from 'next/server'
import { withAuth } from '@/lib/auth/middleware'
import { prisma } from '@/lib/prisma'
import type { AuthUser } from '@/lib/types/auth'

/** The administrator emails in `ADMIN_EMAILS` (comma-separated), trimmed and lower-cased. */
export function adminEmails(raw: string | undefined = process.env.ADMIN_EMAILS): string[] {
  return (raw ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
}

/**
 * Whether this account may see site-wide diagnostics: one of the emails in
 * `ADMIN_EMAILS`, or, when that is not set, the first account ever created.
 */
export async function isAdmin(user: { id: string; email: string }): Promise<boolean> {
  const emails = adminEmails()
  if (emails.length > 0) return emails.includes(user.email.trim().toLowerCase())
  const first = await prisma.user.findFirst({ orderBy: { createdAt: 'asc' }, select: { id: true } })
  return first?.id === user.id
}

/** `withAuth` for administrator-only routes: `401` signed out, `403` for any other account. */
export function withAdmin<Ctx = unknown>(
  handler: (req: NextRequest, user: AuthUser, ctx?: Ctx) => Promise<NextResponse>
) {
  return withAuth<Ctx>(async (req, user, ctx) => {
    if (!(await isAdmin(user))) {
      return NextResponse.json(
        {
          success: false,
          error: { code: 'FORBIDDEN', message: 'Diagnostics are for the site administrator' },
        },
        { status: 403 }
      )
    }
    return handler(req, user, ctx)
  })
}
