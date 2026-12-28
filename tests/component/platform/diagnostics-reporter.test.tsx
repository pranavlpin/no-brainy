import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: string[] = []
const stop = vi.fn(() => calls.push('stop'))
const startDiagnostics = vi.fn(() => {
  calls.push('start')
  return stop
})
const notePageView = vi.fn((path: string) => calls.push(`view ${path}`))
const noteVital = vi.fn()
vi.mock('@/lib/diagnostics/client', () => ({
  startDiagnostics: () => startDiagnostics(),
  notePageView: (path: string) => notePageView(path),
  noteVital: (name: string, value: number) => noteVital(name, value),
}))

let pathname = '/tasks'
vi.mock('next/navigation', () => ({ usePathname: () => pathname }))

let report: ((metric: { name: string; value: number }) => void) | null = null
vi.mock('next/web-vitals', () => ({
  useReportWebVitals: (callback: (metric: { name: string; value: number }) => void) => {
    report = callback
  },
}))

import { DiagnosticsReporter } from '@/components/diagnostics/diagnostics-reporter'

describe('DiagnosticsReporter', () => {
  beforeEach(() => {
    calls.length = 0
    pathname = '/tasks'
    report = null
    startDiagnostics.mockClear()
    notePageView.mockClear()
    noteVital.mockClear()
    stop.mockClear()
  })

  it('starts collecting before it notes the first page, and renders nothing', () => {
    const { container } = render(<DiagnosticsReporter />)
    expect(container).toBeEmptyDOMElement()
    expect(calls).toEqual(['start', 'view /tasks'])
  })

  it('notes each page the user moves to, once', () => {
    const { rerender } = render(<DiagnosticsReporter />)
    rerender(<DiagnosticsReporter />)
    expect(notePageView).toHaveBeenCalledTimes(1)
    pathname = '/notes/abc'
    rerender(<DiagnosticsReporter />)
    expect(notePageView).toHaveBeenLastCalledWith('/notes/abc')
    expect(startDiagnostics).toHaveBeenCalledTimes(1)
  })

  it('passes Core Web Vitals on as they are reported', () => {
    render(<DiagnosticsReporter />)
    report?.({ name: 'LCP', value: 1834.2 })
    expect(noteVital).toHaveBeenCalledWith('LCP', 1834.2)
  })

  it('stops collecting when it unmounts', () => {
    const { unmount } = render(<DiagnosticsReporter />)
    unmount()
    expect(stop).toHaveBeenCalledTimes(1)
  })
})
