import type { McpToolErrorKind } from '@/lib/types/mcp'

/** A duration for people: whole milliseconds below a second, seconds to one decimal above. */
export function formatDuration(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`
}

/** A signed change such as "+20%", "−10%", or "+5 pts", with a real minus sign. */
export function formatChange(value: number, unit: '%' | ' pts'): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : ''
  return `${sign}${Math.abs(value).toLocaleString('en-IN')}${unit}`
}

/** "1 call", "20 calls". */
export function countLabel(count: number, noun: string): string {
  return `${count.toLocaleString('en-IN')} ${noun}${count === 1 ? '' : 's'}`
}

/** What each kind of failed call is called on screen. */
export const ERROR_LABELS: Record<McpToolErrorKind, string> = {
  validation: 'Invalid input',
  refused: 'Refused',
  scope: 'No write access',
  internal: 'NoBrainy error',
}
