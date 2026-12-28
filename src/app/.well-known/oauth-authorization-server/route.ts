import { NextResponse } from 'next/server'
import { CORS_HEADERS, preflight } from '@/lib/oauth/http'
import { authorizationServerMetadata } from '@/lib/oauth/metadata'

// Reads NEXTAUTH_URL at request time; never prerender with build-time values.
export const dynamic = 'force-dynamic'

/** Authorization-server metadata (RFC 8414). */
export async function GET() {
  return NextResponse.json(authorizationServerMetadata(), {
    headers: { ...CORS_HEADERS, 'Cache-Control': 'public, max-age=300' },
  })
}

export function OPTIONS() {
  return preflight()
}
