import { NextResponse } from 'next/server'
import { CORS_HEADERS, preflight } from '@/lib/oauth/http'
import { protectedResourceMetadata } from '@/lib/oauth/metadata'

// Reads NEXTAUTH_URL at request time; never prerender with build-time values.
export const dynamic = 'force-dynamic'

/**
 * Protected-resource metadata (RFC 9728). The optional catch-all also answers
 * the `/api/mcp` path variant that clients probe before the root document.
 */
export async function GET() {
  return NextResponse.json(protectedResourceMetadata(), {
    headers: { ...CORS_HEADERS, 'Cache-Control': 'public, max-age=300' },
  })
}

export function OPTIONS() {
  return preflight()
}
