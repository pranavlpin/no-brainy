// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { isVital, rateVital, VITALS } from '@/lib/diagnostics/thresholds'

describe('rateVital', () => {
  it.each([
    ['LCP', 2500, 4000],
    ['INP', 200, 500],
    ['CLS', 0.1, 0.25],
    ['FCP', 1800, 3000],
    ['TTFB', 800, 1800],
  ] as const)('rates %s at its standard boundaries', (metric, good, poor) => {
    expect(rateVital(metric, 0)).toBe('good')
    expect(rateVital(metric, good)).toBe('good')
    expect(rateVital(metric, good * 1.001)).toBe('needs-improvement')
    expect(rateVital(metric, poor)).toBe('needs-improvement')
    expect(rateVital(metric, poor * 1.001)).toBe('poor')
  })
})

describe('isVital', () => {
  it('knows the five Core Web Vitals and nothing else', () => {
    expect([...VITALS]).toEqual(['LCP', 'INP', 'CLS', 'FCP', 'TTFB'])
    expect(VITALS.every(isVital)).toBe(true)
    expect(isVital('Next.js-hydration')).toBe(false)
    expect(isVital('lcp')).toBe(false)
  })
})
