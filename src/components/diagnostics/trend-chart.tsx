'use client'

import { useId, useState, type KeyboardEvent } from 'react'
import {
  formatVital,
  longBucket,
  RANGE_LABELS,
  shortBucket,
  VITAL_NAMES,
} from '@/components/diagnostics/diagnostics-format'
import { VITAL_THRESHOLDS } from '@/lib/diagnostics/thresholds'
import type { DiagnosticsRange, PerformanceTrend } from '@/lib/types/diagnostics'
import { cn } from '@/lib/utils'

const CARD = 'rounded-lg border border-retro-dark/15 bg-card p-5'

/** Round a value up to a tidy axis maximum. */
function axisMax(value: number): number {
  if (value <= 0) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  const scaled = value / power
  return (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 2.5 ? 2.5 : scaled <= 5 ? 5 : 10) * power
}

/**
 * The 75th percentile of one Core Web Vital per day (or per hour for the
 * last 24 hours): a line with a dot on every measured bucket, the "good"
 * limit as a reference line, and a marker where a new release first appears.
 * Buckets with no data leave a gap rather than a zero. Hovering or the arrow
 * keys read out one bucket; the same numbers follow as a table.
 */
export function TrendChart({ trend, range }: { trend: PerformanceTrend; range: DiagnosticsRange }) {
  const titleId = useId()
  const [active, setActive] = useState<number | null>(null)
  const [focused, setFocused] = useState(false)
  const { metric, unit, points, releases } = trend
  const last = points.length - 1
  const limits = VITAL_THRESHOLDS[metric]
  const peak = Math.max(0, ...points.map((point) => point.p75 ?? 0))
  const max = axisMax(Math.max(peak, limits.good * 1.2))
  const x = (index: number) => ((index + 0.5) / points.length) * 100
  const y = (value: number) => 100 - (value / max) * 100
  const releasesAt = (bucket: string) => releases.filter((release) => release.bucket === bucket)

  const segments: string[] = []
  let open = false
  points.forEach((point, index) => {
    if (point.p75 === null) {
      open = false
      return
    }
    const at = `${x(index).toFixed(2)} ${y(point.p75).toFixed(2)}`
    if (open) segments[segments.length - 1] += ` L ${at}`
    else segments.push(`M ${at}`)
    open = true
  })

  const tickEvery = Math.max(1, Math.ceil(points.length / 6))
  const point = active === null ? null : (points[active] ?? null)
  const position = active === null ? 50 : x(active)

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const at = active ?? last
    const to =
      event.key === 'ArrowLeft'
        ? at - 1
        : event.key === 'ArrowRight'
          ? at + 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null
    if (to === null) return
    event.preventDefault()
    setActive(Math.min(last, Math.max(0, to)))
  }

  return (
    <section data-testid="perf-trend" aria-labelledby={titleId} className={CARD}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={titleId} className="text-sm font-semibold text-retro-dark">
          {metric} over the last {RANGE_LABELS[range]}
        </h3>
        <p className="text-xs text-retro-dark/60">
          {VITAL_NAMES[metric]}, 75th percentile per {unit}. Lower is better.
        </p>
      </div>

      <div className="mt-8 flex gap-2">
        <div
          aria-hidden="true"
          className="relative h-44 w-12 shrink-0 text-right text-[10px] tabular-nums text-retro-dark/50"
        >
          {[max, max / 2, 0].map((tick, index) => (
            <span
              key={tick}
              className="absolute right-0 -translate-y-1/2 whitespace-nowrap"
              style={{ top: `${index * 50}%` }}
            >
              {formatVital(metric, tick)}
            </span>
          ))}
        </div>

        <div className="relative min-w-0 flex-1">
          <div
            role="group"
            tabIndex={0}
            aria-label={`${metric}, 75th percentile per ${unit}, last ${RANGE_LABELS[range]}. Use the left and right arrow keys to read each ${unit}.`}
            onFocus={() => {
              setFocused(true)
              setActive((current) => current ?? last)
            }}
            onBlur={() => {
              setFocused(false)
              setActive(null)
            }}
            onPointerLeave={() => {
              if (!focused) setActive(null)
            }}
            onKeyDown={onKeyDown}
            className="relative h-44 border-b border-retro-dark/25 outline-none focus-visible:ring-2 focus-visible:ring-retro-blue focus-visible:ring-offset-2"
          >
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              <div className="absolute inset-x-0 top-0 border-t border-retro-dark/10" />
              <div className="absolute inset-x-0 top-1/2 border-t border-retro-dark/10" />
              <div
                className="absolute inset-x-0 border-t border-dashed border-retro-dark/35"
                style={{ top: `${y(limits.good)}%` }}
              >
                <span className="absolute right-0 -translate-y-full bg-card pl-1 text-[10px] text-retro-dark/60">
                  Good up to {formatVital(metric, limits.good)}
                </span>
              </div>
              {points.map((entry, index) =>
                releasesAt(entry.bucket).length === 0 ? null : (
                  <div
                    key={entry.bucket}
                    className="absolute inset-y-0 border-l border-dashed border-retro-dark/40"
                    style={{ left: `${x(index)}%` }}
                  >
                    <span
                      className={cn(
                        'absolute bottom-full mb-1 max-w-[9rem] truncate whitespace-nowrap text-[10px] text-retro-dark/70',
                        x(index) > 70 ? 'right-0' : 'left-0'
                      )}
                    >
                      {releasesAt(entry.bucket)
                        .map((release) => release.release)
                        .join(', ')}
                    </span>
                  </div>
                )
              )}
              {point && (
                <div
                  className="absolute inset-y-0 border-l border-retro-dark/40"
                  style={{ left: `${position}%` }}
                />
              )}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 h-full w-full overflow-visible text-primary"
              >
                {segments.map((d) => (
                  <path
                    key={d}
                    d={d}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </svg>
              {points.map((entry, index) =>
                entry.p75 === null ? null : (
                  <span
                    key={entry.bucket}
                    className={cn(
                      'absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary ring-2 ring-card',
                      active === index ? 'h-3 w-3' : 'h-2 w-2'
                    )}
                    style={{ left: `${x(index)}%`, top: `${y(entry.p75)}%` }}
                  />
                )
              )}
            </div>
            <div aria-hidden="true" className="absolute inset-0 flex items-stretch">
              {points.map((entry, index) => (
                <div
                  key={entry.bucket}
                  onPointerEnter={() => setActive(index)}
                  className="min-w-0 flex-1"
                />
              ))}
            </div>
            {point && (
              <div
                role="status"
                className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-md border border-retro-dark/15 bg-card px-2.5 py-1.5 text-xs shadow-md"
                style={
                  position > 50
                    ? { right: `calc(${100 - position}% + 10px)` }
                    : { left: `calc(${position}% + 10px)` }
                }
              >
                <p className="text-retro-dark/60">{longBucket(point.bucket, unit)}</p>
                {point.p75 === null ? (
                  <p className="mt-0.5 font-medium text-retro-dark/70">No data</p>
                ) : (
                  <>
                    <p className="mt-0.5 font-semibold text-retro-dark">
                      {formatVital(metric, point.p75)}
                    </p>
                    <p className="text-retro-dark/70">
                      {point.samples.toLocaleString('en-IN')}{' '}
                      {point.samples === 1 ? 'sample' : 'samples'}
                    </p>
                  </>
                )}
                {releasesAt(point.bucket).map((release) => (
                  <p key={release.release} className="text-retro-dark/70">
                    New release {release.release}
                  </p>
                ))}
              </div>
            )}
          </div>

          <div aria-hidden="true" className="relative mt-1.5 h-4 text-[10px] text-retro-dark/50">
            {points.map((entry, index) => {
              const isEdge = index === 0 || index === last
              const isTick = index % tickEvery === 0 && last - index >= tickEvery / 2
              if (!isEdge && !isTick) return null
              return (
                <span
                  key={entry.bucket}
                  className={cn(
                    'absolute whitespace-nowrap',
                    index === 0 ? 'left-0' : index === last ? 'right-0' : '-translate-x-1/2'
                  )}
                  style={isEdge ? undefined : { left: `${x(index)}%` }}
                >
                  {shortBucket(entry.bucket, unit)}
                </span>
              )
            })}
          </div>
        </div>
      </div>

      <table className="sr-only">
        <caption>
          {metric}, 75th percentile per {unit}, last {RANGE_LABELS[range]}
        </caption>
        <thead>
          <tr>
            <th scope="col">{unit === 'hour' ? 'Hour' : 'Day'}</th>
            <th scope="col">{metric}</th>
            <th scope="col">Samples</th>
            <th scope="col">New release</th>
          </tr>
        </thead>
        <tbody>
          {points.map((entry) => (
            <tr key={entry.bucket}>
              <th scope="row">{longBucket(entry.bucket, unit)}</th>
              <td>{entry.p75 === null ? 'No data' : formatVital(metric, entry.p75)}</td>
              <td>{entry.samples}</td>
              <td>
                {releasesAt(entry.bucket)
                  .map((release) => release.release)
                  .join(', ')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
