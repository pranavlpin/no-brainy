// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { isValidChallenge, verifyPkce } from '@/lib/oauth/pkce'

// RFC 7636 appendix B test vector.
const VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'
const CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'

describe('PKCE (S256)', () => {
  it('verifies a challenge against its verifier', () => {
    expect(verifyPkce(VERIFIER, CHALLENGE)).toBe(true)
  })

  it('refuses a wrong verifier', () => {
    expect(verifyPkce(`${VERIFIER.slice(0, -1)}X`, CHALLENGE)).toBe(false)
  })

  it('refuses a verifier outside the allowed length or alphabet', () => {
    expect(verifyPkce('short', CHALLENGE)).toBe(false)
    expect(verifyPkce(`${VERIFIER} `, CHALLENGE)).toBe(false)
    expect(verifyPkce('a'.repeat(129), CHALLENGE)).toBe(false)
  })

  it('accepts only a 43-character base64url challenge', () => {
    expect(isValidChallenge(CHALLENGE)).toBe(true)
    expect(isValidChallenge('')).toBe(false)
    expect(isValidChallenge(`${CHALLENGE}=`)).toBe(false)
    expect(isValidChallenge(CHALLENGE.replace('-', '+'))).toBe(false)
  })
})
