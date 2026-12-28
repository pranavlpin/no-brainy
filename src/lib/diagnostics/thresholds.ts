/** The Core Web Vitals NoBrainy records, in the order they are shown. */
export const VITALS = ['LCP', 'INP', 'CLS', 'FCP', 'TTFB'] as const

export type VitalName = (typeof VITALS)[number]
export type VitalRating = 'good' | 'needs-improvement' | 'poor'

/**
 * The standard web.dev limits: at or below `good` is good, above `poor` is
 * poor. Milliseconds, except CLS, which is a unitless score.
 */
export const VITAL_THRESHOLDS: Record<VitalName, { good: number; poor: number }> = {
  LCP: { good: 2500, poor: 4000 },
  INP: { good: 200, poor: 500 },
  CLS: { good: 0.1, poor: 0.25 },
  FCP: { good: 1800, poor: 3000 },
  TTFB: { good: 800, poor: 1800 },
}

/** True for the five metrics in `VITALS`; other reported metrics are ignored. */
export function isVital(name: string): name is VitalName {
  return (VITALS as readonly string[]).includes(name)
}

/** Rate a Core Web Vital value against its standard limits. */
export function rateVital(metric: VitalName, value: number): VitalRating {
  const { good, poor } = VITAL_THRESHOLDS[metric]
  if (value <= good) return 'good'
  return value <= poor ? 'needs-improvement' : 'poor'
}
