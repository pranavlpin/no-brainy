'use client'

import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { CrashesTab } from '@/components/diagnostics/crashes-tab'
import { RANGE_LABELS } from '@/components/diagnostics/diagnostics-format'
import { PerformanceTab } from '@/components/diagnostics/performance-tab'
import { FadeIn } from '@/components/motion'
import { useDiagnosticsAccess } from '@/hooks/use-diagnostics'
import type { DiagnosticsRange } from '@/lib/types/diagnostics'
import { cn } from '@/lib/utils'

const RANGES: readonly DiagnosticsRange[] = ['24h', '7d', '30d']
const TABS = [
  { key: 'performance', label: 'Performance' },
  { key: 'crashes', label: 'Crash reports' },
] as const
type TabKey = (typeof TABS)[number]['key']

function RangeSwitch({
  value,
  onChange,
}: {
  value: DiagnosticsRange
  onChange: (range: DiagnosticsRange) => void
}) {
  const name = useId()
  return (
    <div
      role="radiogroup"
      aria-label="Time range"
      className="inline-flex rounded-lg border border-retro-dark/15 bg-card p-0.5"
    >
      {RANGES.map((range) => (
        <label
          key={range}
          className={cn(
            'cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-retro-blue',
            value === range
              ? 'bg-retro-blue/10 text-retro-dark'
              : 'text-retro-dark/60 hover:text-retro-dark'
          )}
        >
          <input
            type="radio"
            name={name}
            value={range}
            checked={value === range}
            onChange={() => onChange(range)}
            data-testid={`diagnostics-range-${range}`}
            className="sr-only"
          />
          {RANGE_LABELS[range]}
        </label>
      ))}
    </div>
  )
}

/**
 * Site diagnostics: a Performance tab and a Crash reports tab over one
 * shared period (24 hours, 7 days, or 30 days). The crash tab carries the
 * number of open crash groups.
 */
export function Diagnostics() {
  const baseId = useId()
  const [tab, setTab] = useState<TabKey>('performance')
  const [range, setRange] = useState<DiagnosticsRange>('7d')
  const tabRefs = useRef<Partial<Record<TabKey, HTMLButtonElement | null>>>({})
  const { data: access } = useDiagnosticsAccess()
  const openCrashes = access?.openCrashGroups ?? 0
  const tabId = (key: TabKey) => `${baseId}-tab-${key}`
  const panelId = `${baseId}-panel`

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const at = TABS.findIndex((entry) => entry.key === tab)
    const to =
      event.key === 'ArrowRight'
        ? (at + 1) % TABS.length
        : event.key === 'ArrowLeft'
          ? (at - 1 + TABS.length) % TABS.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? TABS.length - 1
              : null
    if (to === null) return
    event.preventDefault()
    const next = TABS[to].key
    setTab(next)
    tabRefs.current[next]?.focus()
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Site diagnostics"
          className="inline-flex gap-1 border-b border-retro-dark/15"
        >
          {TABS.map(({ key, label }) => (
            <button
              key={key}
              ref={(node) => {
                tabRefs.current[key] = node
              }}
              type="button"
              role="tab"
              id={tabId(key)}
              data-testid={`diagnostics-tab-${key}`}
              aria-selected={tab === key}
              aria-controls={panelId}
              tabIndex={tab === key ? 0 : -1}
              onClick={() => setTab(key)}
              onKeyDown={onKeyDown}
              className={cn(
                '-mb-px inline-flex items-center gap-2 rounded-t-md border-b-2 px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-retro-blue',
                tab === key
                  ? 'border-retro-blue text-retro-dark'
                  : 'border-transparent text-retro-dark/60 hover:text-retro-dark'
              )}
            >
              {label}
              {key === 'crashes' && openCrashes > 0 && (
                <span className="rounded-full bg-red-600 px-1.5 py-px text-[11px] font-semibold leading-4 text-white">
                  {openCrashes}
                  <span className="sr-only"> open</span>
                </span>
              )}
            </button>
          ))}
        </div>
        <RangeSwitch value={range} onChange={setRange} />
      </div>

      <FadeIn key={tab} rise={4} role="tabpanel" id={panelId} aria-labelledby={tabId(tab)}>
        {tab === 'performance' ? <PerformanceTab range={range} /> : <CrashesTab range={range} />}
      </FadeIn>
    </div>
  )
}
