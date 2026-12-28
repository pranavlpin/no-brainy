'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { useReportWebVitals } from 'next/web-vitals'
import { notePageView, noteVital, startDiagnostics } from '@/lib/diagnostics/client'

/** Kept at module level: a new function on every render would re-report every metric. */
const onVital = (metric: { name: string; value: number }) => noteVital(metric.name, metric.value)

/**
 * Collects this tab's Core Web Vitals, page views, API timings, and crashes
 * for site diagnostics. Mounted once for the whole app; renders nothing.
 */
export function DiagnosticsReporter() {
  const pathname = usePathname()

  useEffect(() => startDiagnostics(), [])

  useEffect(() => {
    if (pathname) notePageView(pathname)
  }, [pathname])

  useReportWebVitals(onVital)

  return null
}
