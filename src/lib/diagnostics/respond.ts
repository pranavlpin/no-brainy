import { NextResponse } from 'next/server'

/** A failed API answer in the app's standard shape. */
export function fail(status: number, code: string, message: string): NextResponse {
  return NextResponse.json({ success: false, error: { code, message } }, { status })
}

/** Log a route failure and answer `500`, as the app's other routes do. */
export function internalError(label: string, error: unknown): NextResponse {
  console.error(label, error)
  return fail(500, 'INTERNAL_ERROR', 'An unexpected error occurred')
}
