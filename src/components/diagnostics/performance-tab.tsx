'use client'

import { useState } from 'react'
import { ApiTable } from '@/components/diagnostics/api-table'
import { RANGE_LABELS } from '@/components/diagnostics/diagnostics-format'
import { PagesTable } from '@/components/diagnostics/pages-table'
import { TrendChart } from '@/components/diagnostics/trend-chart'
import { VitalsTiles } from '@/components/diagnostics/vitals-tiles'
import { FadeIn } from '@/components/motion'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { usePerformance } from '@/hooks/use-diagnostics'
import type { DiagnosticsRange, VitalName } from '@/lib/types/diagnostics'
import { cn } from '@/lib/utils'

/**
 * Site-wide performance for the chosen period: Core Web Vitals tiles, the
 * trend of the selected one, pages, and API routes.
 */
export function PerformanceTab({ range }: { range: DiagnosticsRange }) {
  const [metric, setMetric] = useState<VitalName>('LCP')
  const { data, isLoading, isError, isPlaceholderData, refetch } = usePerformance(range, metric)

  if (!data) {
    return isLoading ? (
      <div className="space-y-4" aria-busy="true">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-28 w-full" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    ) : (
      <div className="flex items-center gap-3 rounded-lg border border-retro-dark/15 bg-card p-5 text-sm text-red-600">
        Could not load performance.
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          Retry
        </Button>
      </div>
    )
  }

  const isEmpty =
    data.pages.length === 0 &&
    data.apis.length === 0 &&
    data.vitals.every((vital) => vital.samples === 0)

  if (isEmpty) {
    return (
      <FadeIn
        rise={4}
        data-testid="diagnostics-performance-empty"
        className="rounded-lg border border-dashed border-retro-dark/20 p-8 text-center"
      >
        <p className="text-sm font-medium text-retro-dark">
          Nothing measured in the last {RANGE_LABELS[data.range]}
        </p>
        <p className="mx-auto mt-1 max-w-md text-sm text-retro-dark/60">
          Numbers appear as the app is used. Open a few pages, then come back; the first batch
          arrives within about 15 seconds.
        </p>
      </FadeIn>
    )
  }

  return (
    <FadeIn
      key={data.range}
      rise={4}
      className={cn('space-y-4 transition-opacity duration-200', isPlaceholderData && 'opacity-60')}
    >
      {isError && (
        <p className="text-xs text-retro-dark/60">
          Could not refresh. Showing the last numbers loaded.
        </p>
      )}
      <VitalsTiles vitals={data.vitals} range={data.range} selected={metric} onSelect={setMetric} />
      <TrendChart trend={data.trend} range={data.range} />
      {data.pages.length > 0 && <PagesTable pages={data.pages} />}
      {data.apis.length > 0 && <ApiTable apis={data.apis} />}
      <p className="text-xs text-retro-dark/50">
        Release answering now: <span className="font-mono">{data.release}</span>. Samples are kept
        for 30 days.
      </p>
    </FadeIn>
  )
}
