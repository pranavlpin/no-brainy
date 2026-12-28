import { createHash, timingSafeEqual } from 'node:crypto'

const VERIFIER_RE = /^[A-Za-z0-9\-._~]{43,128}$/
const CHALLENGE_RE = /^[A-Za-z0-9_-]{43}$/

/** True for a well-formed S256 code challenge (base64url of a SHA-256 digest). */
export function isValidChallenge(challenge: string): boolean {
  return CHALLENGE_RE.test(challenge)
}

/** Check a PKCE code verifier against the S256 challenge stored with the code (RFC 7636). */
export function verifyPkce(verifier: string, challenge: string): boolean {
  if (!VERIFIER_RE.test(verifier) || !CHALLENGE_RE.test(challenge)) return false
  const computed = Buffer.from(createHash('sha256').update(verifier).digest('base64url'))
  const expected = Buffer.from(challenge)
  return computed.length === expected.length && timingSafeEqual(computed, expected)
}
