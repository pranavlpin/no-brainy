import { formatDateKey } from '@/lib/dates'
import type { DiagnosticsRange, VitalName, VitalRating } from '@/lib/types/diagnostics'

/** What each Core Web Vital measures, in plain words. */
export const VITAL_LABELS: Record<VitalName, string> = {
  LCP: 'Loading',
  INP: 'Responsiveness',
  CLS: 'Layout shift',
  FCP: 'First paint',
  TTFB: 'Server response',
}

/** The full name behind each abbreviation. */
export const VITAL_NAMES: Record<VitalName, string> = {
  LCP: 'Largest Contentful Paint',
  INP: 'Interaction to Next Paint',
  CLS: 'Cumulative Layout Shift',
  FCP: 'First Contentful Paint',
  TTFB: 'Time to First Byte',
}

/** The word shown for each rating. */
export const RATING_LABELS: Record<VitalRating, string> = {
  good: 'Good',
  'needs-improvement': 'Needs improvement',
  poor: 'Poor',
}

/** How each range reads in a sentence: "the last 7 days". */
export const RANGE_LABELS: Record<DiagnosticsRange, string> = {
  '24h': '24 hours',
  '7d': '7 days',
  '30d': '30 days',
}

/** A time for people: whole milliseconds below a second, seconds to one decimal above. */
export function formatMs(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`
}

/** A Core Web Vital value for people: a time, or the CLS score to two places. */
export function formatVital(metric: VitalName, value: number): string {
  return metric === 'CLS' ? value.toFixed(2) : formatMs(value)
}

const VITAL_FORMATTERS: Record<VitalName, (value: number) => string> = {
  LCP: (value) => formatVital('LCP', value),
  INP: (value) => formatVital('INP', value),
  CLS: (value) => formatVital('CLS', value),
  FCP: (value) => formatVital('FCP', value),
  TTFB: (value) => formatVital('TTFB', value),
}

/** A stable formatter per metric, for components that compare function identity. */
export function vitalFormatter(metric: VitalName): (value: number) => string {
  return VITAL_FORMATTERS[metric]
}

/** A signed percent change such as "+5%" or "−20%", with a real minus sign. */
export function formatPercentChange(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : ''
  return `${sign}${Math.abs(value).toLocaleString('en-IN')}%`
}

/** "1 time", "4 times". */
export function countLabel(count: number, noun: string): string {
  return `${count.toLocaleString('en-IN')} ${noun}${count === 1 ? '' : 's'}`
}

/** A trend bucket for an axis: "27 Dec", or "14:00" for an hourly bucket. */
export function shortBucket(bucket: string, unit: 'hour' | 'day'): string {
  if (unit === 'hour') return bucket.slice(11)
  return formatDateKey(bucket, { day: 'numeric', month: 'short' })
}

/** A trend bucket in full: "Sun, 27 Dec", or "Sun, 27 Dec, 14:00". */
export function longBucket(bucket: string, unit: 'hour' | 'day'): string {
  const day = formatDateKey(bucket.slice(0, 10), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
  return unit === 'hour' ? `${day}, ${bucket.slice(11)}` : day
}

/** An instant as a local date and time: "28 Dec 2026, 3:30 pm". */
export function formatInstant(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}
