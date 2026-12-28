'use client'

import { useId, useState, type KeyboardEvent } from 'react'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import { McpUsageActivity } from '@/components/ai/mcp-usage-activity'
import { countLabel, formatChange, formatDuration } from '@/components/ai/mcp-usage-format'
import { AnimatedNumber, FadeIn, StaggerBlock, StaggerGroup } from '@/components/motion'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useMcpUsage } from '@/hooks/use-mcp-usage'
import { formatDateKey } from '@/lib/dates'
import type { McpUsageDay, McpUsageRange, McpUsageTool } from '@/lib/types/mcp'
import { cn } from '@/lib/utils'

const RANGES: readonly McpUsageRange[] = [7, 30, 90]
const CARD = 'rounded-lg border border-retro-dark/15 bg-card p-5'
/** Series colours, checked for colour-vision separation on the light and dark card surfaces. */
const OK_FILL = 'bg-primary'
const FAILED_FILL = 'bg-red-600 dark:bg-red-500'

const formatPercent = (value: number) => `${Math.round(value * 10) / 10}%`

function RangeSwitch({
  value,
  onChange,
}: {
  value: McpUsageRange
  onChange: (days: McpUsageRange) => void
}) {
  const name = useId()
  return (
    <div
      role="radiogroup"
      aria-label="Time range"
      className="inline-flex rounded-lg border border-retro-dark/15 bg-card p-0.5"
    >
      {RANGES.map((days) => (
        <label
          key={days}
          className={cn(
            'cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-retro-blue',
            value === days
              ? 'bg-retro-blue/10 text-retro-dark'
              : 'text-retro-dark/60 hover:text-retro-dark'
          )}
        >
          <input
            type="radio"
            name={name}
            value={days}
            checked={value === days}
            onChange={() => onChange(days)}
            data-testid={`mcp-usage-range-${days}`}
            className="sr-only"
          />
          {days} days
        </label>
      ))}
    </div>
  )
}

/** Whether a rise in the number is good news, bad news, or neither. */
type Sense = 'up-good' | 'down-good' | 'neutral'

function Tile({
  id,
  label,
  value,
  format,
  change,
  unit,
  sense,
  days,
}: {
  id: string
  label: string
  value: number
  format?: (value: number) => string
  change: number | null
  unit: '%' | ' pts'
  sense: Sense
  days: number
}) {
  const good =
    change === null || change === 0 || sense === 'neutral'
      ? null
      : change > 0 === (sense === 'up-good')
  const Icon = change === null || change === 0 ? Minus : change > 0 ? ArrowUpRight : ArrowDownRight
  return (
    <StaggerBlock
      data-testid={`mcp-usage-tile-${id}`}
      className="rounded-lg border border-retro-dark/15 bg-card p-4"
    >
      <p className="text-xs font-medium text-retro-dark/60">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold text-retro-dark">
        <AnimatedNumber value={value} format={format} />
      </p>
      {change === null ? (
        <p className="mt-1 text-xs text-retro-dark/50">Nothing earlier to compare</p>
      ) : (
        <p className="mt-1 flex flex-wrap items-center gap-x-1 text-xs text-retro-dark/60">
          <span
            className={cn(
              'inline-flex items-center gap-0.5 font-medium',
              good === null && 'text-retro-dark/80',
              good === true && 'text-emerald-700 dark:text-emerald-400',
              good === false && 'text-red-700 dark:text-red-400'
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {formatChange(change, unit)}
          </span>
          vs previous {days} days
        </p>
      )}
    </StaggerBlock>
  )
}

/** Round the tallest value up to a tidy axis maximum. */
function axisMax(value: number): number {
  if (value <= 4) return 4
  const power = 10 ** Math.floor(Math.log10(value))
  const scaled = value / power
  return (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10) * power
}

const shortDay = (date: string) => formatDateKey(date, { day: 'numeric', month: 'short' })

function ByDay({ days, data }: { days: number; data: McpUsageDay[] }) {
  const titleId = useId()
  const [active, setActive] = useState<number | null>(null)
  const [focused, setFocused] = useState(false)
  const last = data.length - 1
  const max = axisMax(Math.max(0, ...data.map((day) => day.calls)))
  const tickEvery = Math.max(1, Math.ceil(data.length / 6))
  const day = active === null ? null : (data[active] ?? null)
  const position = active === null || last <= 0 ? 50 : ((active + 0.5) / data.length) * 100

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
    <section data-testid="mcp-usage-by-day" aria-labelledby={titleId} className={CARD}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={titleId} className="text-sm font-semibold text-retro-dark">
          Calls per day
        </h3>
        <ul className="flex items-center gap-4 text-xs text-retro-dark/70">
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn('h-2.5 w-2.5 rounded-sm', OK_FILL)} />
            Succeeded
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn('h-2.5 w-2.5 rounded-sm', FAILED_FILL)} />
            Failed
          </li>
        </ul>
      </div>

      <div className="mt-4 flex gap-2">
        <div
          aria-hidden="true"
          className="relative h-40 w-8 shrink-0 text-right text-[10px] tabular-nums text-retro-dark/50"
        >
          {[max, max / 2, 0].map((tick, index) => (
            <span
              key={tick}
              className="absolute right-0 -translate-y-1/2"
              style={{ top: `${index * 50}%` }}
            >
              {tick.toLocaleString('en-IN')}
            </span>
          ))}
        </div>

        <div className="relative min-w-0 flex-1">
          <div
            role="group"
            tabIndex={0}
            aria-label={`Calls per day, last ${days} days. Use the left and right arrow keys to read each day.`}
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
            className="relative h-40 border-b border-retro-dark/25 outline-none focus-visible:ring-2 focus-visible:ring-retro-blue focus-visible:ring-offset-2"
          >
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              <div className="absolute inset-x-0 top-0 border-t border-retro-dark/10" />
              <div className="absolute inset-x-0 top-1/2 border-t border-retro-dark/10" />
            </div>
            <div aria-hidden="true" className="absolute inset-0 flex items-stretch">
              {data.map((entry, index) => {
                const succeeded = entry.calls - entry.failures
                return (
                  <div
                    key={entry.date}
                    onPointerEnter={() => setActive(index)}
                    className={cn(
                      'flex min-w-0 flex-1 flex-col-reverse items-center gap-0.5 transition-colors',
                      active === index && 'bg-retro-dark/5'
                    )}
                  >
                    {succeeded > 0 && (
                      <div
                        className={cn(
                          'w-[70%] max-w-6',
                          OK_FILL,
                          entry.failures === 0 && 'rounded-t'
                        )}
                        style={{ height: `${(succeeded / max) * 100}%`, minHeight: 2 }}
                      />
                    )}
                    {entry.failures > 0 && (
                      <div
                        className={cn('w-[70%] max-w-6 rounded-t', FAILED_FILL)}
                        style={{ height: `${(entry.failures / max) * 100}%`, minHeight: 2 }}
                      />
                    )}
                  </div>
                )
              })}
            </div>
            {day && (
              <div
                role="status"
                data-testid="mcp-usage-by-day-tooltip"
                className="pointer-events-none absolute bottom-full z-10 mb-2 whitespace-nowrap rounded-md border border-retro-dark/15 bg-card px-2.5 py-1.5 text-xs shadow-md"
                style={{ left: `${position}%`, transform: `translateX(-${position}%)` }}
              >
                <p className="text-retro-dark/60">
                  {formatDateKey(day.date, { weekday: 'short', day: 'numeric', month: 'short' })}
                </p>
                <p className="mt-0.5 font-semibold text-retro-dark">
                  {countLabel(day.calls, 'call')}
                </p>
                {day.failures > 0 && (
                  <p className="flex items-center gap-1.5 text-retro-dark/80">
                    <span aria-hidden="true" className={cn('h-0.5 w-3 rounded', FAILED_FILL)} />
                    {day.failures.toLocaleString('en-IN')} failed
                  </p>
                )}
              </div>
            )}
          </div>

          <div aria-hidden="true" className="relative mt-1.5 h-4 text-[10px] text-retro-dark/50">
            {data.map((entry, index) => {
              const isEdge = index === 0 || index === last
              const isTick = index % tickEvery === 0 && last - index >= tickEvery / 2
              if (!isEdge && !isTick) return null
              return (
                <span
                  key={entry.date}
                  className={cn(
                    'absolute whitespace-nowrap',
                    index === 0 ? 'left-0' : index === last ? 'right-0' : '-translate-x-1/2'
                  )}
                  style={isEdge ? undefined : { left: `${((index + 0.5) / data.length) * 100}%` }}
                >
                  {shortDay(entry.date)}
                </span>
              )
            })}
          </div>
        </div>
      </div>

      <table className="sr-only">
        <caption>Calls per day, last {days} days</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Calls</th>
            <th scope="col">Failed</th>
          </tr>
        </thead>
        <tbody>
          {data.map((entry) => (
            <tr key={entry.date}>
              <th scope="row">
                {formatDateKey(entry.date, { day: 'numeric', month: 'short', year: 'numeric' })}
              </th>
              <td>{entry.calls}</td>
              <td>{entry.failures}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function Tools({ tools }: { tools: McpUsageTool[] }) {
  const titleId = useId()
  const max = Math.max(1, ...tools.map((tool) => tool.calls))
  return (
    <section aria-labelledby={titleId} className={CARD}>
      <h3 id={titleId} className="text-sm font-semibold text-retro-dark">
        Tools, most used first
      </h3>
      <ul className="mt-4 space-y-3">
        {tools.map((tool) => {
          const succeeded = tool.calls - tool.failures
          return (
            <li key={tool.tool} data-testid={`mcp-usage-tool-${tool.tool}`}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate font-mono text-[13px] text-retro-dark">{tool.tool}</span>
                <span className="shrink-0 text-xs text-retro-dark/60">
                  <span className="font-semibold tabular-nums text-retro-dark">
                    {tool.calls.toLocaleString('en-IN')}
                  </span>{' '}
                  {tool.calls === 1 ? 'call' : 'calls'}
                  {tool.failures > 0 && ` · ${tool.failures.toLocaleString('en-IN')} failed`}
                  {tool.medianMs !== null && ` · ${formatDuration(tool.medianMs)} median`}
                </span>
              </div>
              <div
                aria-hidden="true"
                className="mt-1.5 flex h-2.5 gap-0.5"
                style={{ width: `${Math.max((tool.calls / max) * 100, 1.5)}%` }}
              >
                {succeeded > 0 && (
                  <div
                    className={cn('h-full min-w-0.5', OK_FILL, tool.failures === 0 && 'rounded-r')}
                    style={{ flex: `${succeeded} 1 0%` }}
                  />
                )}
                {tool.failures > 0 && (
                  <div
                    className={cn('h-full min-w-0.5 rounded-r', FAILED_FILL)}
                    style={{ flex: `${tool.failures} 1 0%` }}
                  />
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/**
 * Usage of NoBrainy by connected AI assistants over 7, 30, or 90 days: calls,
 * success rate, and response times against the previous period, calls per
 * day, tools ranked by use, and the most recent calls.
 */
export function McpUsage() {
  const [days, setDays] = useState<McpUsageRange>(30)
  const { data, isLoading, isError, isPlaceholderData, refetch } = useMcpUsage(days)
  const isEmpty = data ? data.totals.calls === 0 && data.recent.length === 0 : false

  return (
    <div data-testid="mcp-usage" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <RangeSwitch value={days} onChange={setDays} />
        <p className="text-xs text-retro-dark/50">
          {isError && data
            ? 'Could not refresh. Showing the last numbers loaded.'
            : 'Refreshes every 30 seconds'}
        </p>
      </div>

      {!data ? (
        isLoading ? (
          <div className="space-y-4" aria-busy="true">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {RANGES.concat(90).map((_, index) => (
                <Skeleton key={index} className="h-24 w-full" />
              ))}
            </div>
            <Skeleton className="h-56 w-full" />
          </div>
        ) : (
          <div className={cn(CARD, 'flex items-center gap-3 text-sm text-red-600')}>
            Could not load usage.
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Retry
            </Button>
          </div>
        )
      ) : isEmpty ? (
        <FadeIn
          rise={4}
          data-testid="mcp-usage-empty"
          className="rounded-lg border border-dashed border-retro-dark/20 p-8 text-center"
        >
          <p className="text-sm font-medium text-retro-dark">
            No calls in the last {data.days} days
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-retro-dark/60">
            Connect Claude or ChatGPT with the steps above, then ask it to add a task or log an
            expense. Every call it makes shows up here.
          </p>
        </FadeIn>
      ) : (
        <FadeIn
          key={data.days}
          rise={4}
          className={cn(
            'space-y-4 transition-opacity duration-200',
            isPlaceholderData && 'opacity-60'
          )}
        >
          <StaggerGroup className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile
              id="calls"
              label="Calls"
              value={data.totals.calls}
              change={data.change.calls}
              unit="%"
              sense="neutral"
              days={data.days}
            />
            <Tile
              id="success"
              label="Success rate"
              value={data.totals.successRate ?? 0}
              format={formatPercent}
              change={data.change.successRate}
              unit=" pts"
              sense="up-good"
              days={data.days}
            />
            <Tile
              id="median"
              label="Median response time"
              value={data.totals.medianMs ?? 0}
              format={formatDuration}
              change={data.change.medianMs}
              unit="%"
              sense="down-good"
              days={data.days}
            />
            <Tile
              id="p95"
              label="95th percentile response time"
              value={data.totals.p95Ms ?? 0}
              format={formatDuration}
              change={data.change.p95Ms}
              unit="%"
              sense="down-good"
              days={data.days}
            />
          </StaggerGroup>
          <ByDay days={data.days} data={data.byDay} />
          {data.byTool.length > 0 && <Tools tools={data.byTool} />}
          <McpUsageActivity calls={data.recent} connections={data.byConnection} />
        </FadeIn>
      )}
    </div>
  )
}
