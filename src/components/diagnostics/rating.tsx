import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'
import { RATING_LABELS } from '@/components/diagnostics/diagnostics-format'
import type { VitalRating } from '@/lib/types/diagnostics'
import { cn } from '@/lib/utils'

const ICONS = {
  good: CheckCircle2,
  'needs-improvement': AlertTriangle,
  poor: XCircle,
} as const

const TONES: Record<VitalRating, string> = {
  good: 'text-emerald-700 dark:text-emerald-400',
  'needs-improvement': 'text-amber-700 dark:text-amber-400',
  poor: 'text-red-700 dark:text-red-400',
}

/**
 * A Core Web Vital rating as an icon and a word, so it never depends on
 * colour alone. With `compact`, the word is kept for screen readers only.
 */
export function Rating({
  rating,
  compact = false,
  className,
}: {
  rating: VitalRating
  compact?: boolean
  className?: string
}) {
  const Icon = ICONS[rating]
  return (
    <span
      className={cn('inline-flex items-center gap-1 text-xs font-medium', TONES[rating], className)}
      title={compact ? RATING_LABELS[rating] : undefined}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className={cn(compact && 'sr-only')}>{RATING_LABELS[rating]}</span>
    </span>
  )
}
