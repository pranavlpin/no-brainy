// @vitest-environment node
import path from 'node:path'
import { describe, expect, it } from 'vitest'

interface HeaderRule {
  source: string
  headers: { key: string; value: string }[]
}

describe('next.config.js headers', () => {
  it('forbids framing of the OAuth consent page', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const config = require(path.resolve(process.cwd(), 'next.config.js')) as {
      headers?: () => Promise<HeaderRule[]>
    }
    const rules = (await config.headers?.()) ?? []
    const rule = rules.find((r) => r.source === '/oauth/authorize')
    expect(rule).toBeDefined()
    const byKey = Object.fromEntries(rule!.headers.map((h) => [h.key.toLowerCase(), h.value]))
    expect(byKey['x-frame-options']).toBe('DENY')
    expect(byKey['content-security-policy']).toContain("frame-ancestors 'none'")
  })
})
