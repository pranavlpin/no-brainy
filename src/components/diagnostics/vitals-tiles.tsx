'use client'

import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import {
  formatPercentChange,
  RANGE_LABELS,
  VITAL_LABELS,
  VITAL_NAMES,
  vitalFormatter,
} from '@/components/diagnostics/diagnostics-format'
import { Rating } from '@/components/diagnostics/rating'
import { AnimatedNumber, StaggerBlock, StaggerGroup } from '@/components/motion'
import type { DiagnosticsRange, VitalName, VitalSummary } from '@/lib/types/diagnostics'
import { cn } from '@/lib/utils'

function Tile({
  vital,
  range,
  selected,
  onSelect,
}: {
  vital: VitalSummary
  range: DiagnosticsRange
  selected: boolean
  onSelect: () => void
}) {
  const { metric, p75, rating, change } = vital
  const Icon = change === null || change === 0 ? Minus : change > 0 ? ArrowUpRight : ArrowDownRight
  return (
    <StaggerBlock>
      <button
        type="button"
        data-testid={`vital-tile-${metric}`}
        aria-pressed={selected}
        onClick={onSelect}
        title={`${VITAL_NAMES[metric]}. Show its trend.`}
        className={cn(
          'flex h-full w-full flex-col rounded-lg border bg-card p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-retro-blue focus-visible:ring-offset-2',
          selected
            ? 'border-retro-blue ring-1 ring-retro-blue'
            : 'border-retro-dark/15 hover:border-retro-blue/50'
        )}
      >
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-medium text-retro-dark/60">{VITAL_LABELS[metric]}</span>
          <abbr title={VITAL_NAMES[metric]} className="text-[11px] text-retro-dark/50 no-underline">
            {metric}
          </abbr>
        </span>
        {p75 === null || rating === null ? (
          <>
            <span className="mt-1.5 text-2xl font-semibold text-retro-dark/40">—</span>
            <span className="mt-1 text-xs text-retro-dark/50">No data yet</span>
          </>
        ) : (
          <>
            <span className="mt-1.5 text-2xl font-semibold text-retro-dark">
              <AnimatedNumber value={p75} format={vitalFormatter(metric)} />
            </span>
            <Rating rating={rating} className="mt-1" />
            {change === null ? (
              <span className="mt-1.5 text-xs text-retro-dark/50">Nothing earlier to compare</span>
            ) : (
              <span className="mt-1.5 flex flex-wrap items-center gap-x-1 text-xs text-retro-dark/60">
                <span
                  className={cn(
                    'inline-flex items-center gap-0.5 font-medium',
                    change === 0 && 'text-retro-dark/80',
                    change < 0 && 'text-emerald-700 dark:text-emerald-400',
                    change > 0 && 'text-red-700 dark:text-red-400'
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {formatPercentChange(change)}
                </span>
                vs previous {RANGE_LABELS[range]}
              </span>
            )}
          </>
        )}
      </button>
    </StaggerBlock>
  )
}

/**
 * One tile per Core Web Vital: the 75th percentile, its rating in words, and
 * the change against the previous period (lower is better for all five).
 * Choosing a tile picks the metric the trend chart shows.
 */
export function VitalsTiles({
  vitals,
  range,
  selected,
  onSelect,
}: {
  vitals: VitalSummary[]
  range: DiagnosticsRange
  selected: VitalName
  onSelect: (metric: VitalName) => void
}) {
  return (
    <StaggerGroup
      role="group"
      aria-label="Core Web Vitals, 75th percentile"
      className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5"
    >
      {vitals.map((vital) => (
        <Tile
          key={vital.metric}
          vital={vital}
          range={range}
          selected={vital.metric === selected}
          onSelect={() => onSelect(vital.metric)}
        />
      ))}
    </StaggerGroup>
  )
}
