'use client'

import { useEffect, useState } from 'react'
import { Check, Copy, Download } from 'lucide-react'
import { formatInstant } from '@/components/diagnostics/diagnostics-format'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useCrashReport } from '@/hooks/use-diagnostics'
import type { CrashBreadcrumb, CrashReportDetail } from '@/lib/types/diagnostics'

const PRE =
  'max-h-80 overflow-auto rounded-md border border-retro-dark/10 bg-retro-dark/5 p-3 font-mono text-xs leading-relaxed text-retro-dark'
const LINK =
  'inline-flex h-9 items-center gap-1.5 rounded-md border border-retro-dark/20 px-3 text-sm font-medium text-retro-dark transition-colors hover:bg-retro-dark/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-retro-blue focus-visible:ring-offset-2'

/** The report as plain text, for pasting into an issue or a chat. */
function asText(report: CrashReportDetail): string {
  const lines = [
    report.message,
    '',
    report.stack || '(no stack trace)',
    '',
    ...(report.componentStack ? [`Component stack:${report.componentStack}`, ''] : []),
    `Where: ${report.method ? `${report.method} ` : ''}${report.route}`,
    `Source: ${report.source} (${report.kind})`,
    `Release: ${report.release}`,
    `When: ${report.createdAt}`,
    ...(report.userAgent ? [`Browser: ${report.userAgent}`] : []),
  ]
  return lines.join('\n')
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-retro-dark/60">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-retro-dark">{children}</dd>
    </div>
  )
}

function Breadcrumbs({ crumbs, crashedAt }: { crumbs: CrashBreadcrumb[]; crashedAt: string }) {
  const end = new Date(crashedAt).getTime()
  return (
    <ol className="space-y-1 font-mono text-xs text-retro-dark">
      {crumbs.map((crumb, index) => {
        const before = crumb.at ? Math.max(0, Math.round((end - crumb.at) / 1000)) : null
        return (
          <li key={index} className="flex flex-wrap items-baseline gap-x-2">
            <span className="w-16 shrink-0 text-retro-dark/50">
              {before === null ? '' : `−${before}s`}
            </span>
            <span className="w-10 shrink-0 text-retro-dark/60">
              {crumb.type === 'view' ? 'page' : (crumb.method ?? 'api')}
            </span>
            <span className="min-w-0 break-all">{crumb.route}</span>
            {crumb.type === 'api' && crumb.status !== undefined && (
              <span
                className={
                  crumb.status >= 500 || crumb.status === 0
                    ? 'font-semibold text-red-700 dark:text-red-400'
                    : 'text-retro-dark/60'
                }
              >
                {crumb.status === 0 ? 'no answer' : crumb.status}
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/**
 * The latest occurrence of a crash group in full: stack trace, component
 * stack, what led up to it, and where it ran. Copy puts the report on the
 * clipboard as text; Download dump saves every stored report of the group as
 * one JSON file. Everything stored is shown as plain text, never as HTML.
 */
export function CrashDetail({ id, fingerprint }: { id: string; fingerprint: string }) {
  const { data, isError, refetch } = useCrashReport(id)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  const copy = async () => {
    if (!data) return
    try {
      await navigator.clipboard.writeText(asText(data))
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  const crumbs = data?.context.breadcrumbs ?? []
  const viewport = data?.context.viewport

  return (
    <div
      data-testid="crash-detail"
      className="space-y-4 border-t border-retro-dark/10 px-4 pb-4 pt-4"
    >
      {!data ? (
        isError ? (
          <div className="flex items-center gap-3 text-sm text-red-600">
            Could not load this report.
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Retry
            </Button>
          </div>
        ) : (
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="h-9 w-64" />
            <Skeleton className="h-40 w-full" />
          </div>
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void copy()}
              data-testid="crash-copy"
            >
              {copied ? (
                <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />
              ) : (
                <Copy className="mr-1.5 h-4 w-4" aria-hidden="true" />
              )}
              <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
            </Button>
            <a
              data-testid="crash-download"
              href={`/api/diagnostics/crashes/export?fingerprint=${fingerprint}`}
              download
              className={LINK}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Download dump
            </a>
          </div>

          <div>
            <h4 className="mb-1.5 text-xs font-medium text-retro-dark/60">Stack trace</h4>
            <pre data-testid="crash-stack" tabIndex={0} className={PRE}>
              {data.stack || 'No stack trace was captured.'}
            </pre>
          </div>

          {data.componentStack && (
            <div>
              <h4 className="mb-1.5 text-xs font-medium text-retro-dark/60">Component stack</h4>
              <pre tabIndex={0} className={PRE}>
                {data.componentStack.replace(/^\n/, '')}
              </pre>
            </div>
          )}

          {crumbs.length > 0 && (
            <div>
              <h4 className="mb-1.5 text-xs font-medium text-retro-dark/60">
                What led up to it, oldest first
              </h4>
              <Breadcrumbs crumbs={crumbs} crashedAt={data.createdAt} />
            </div>
          )}

          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            <Fact label="When">{formatInstant(data.createdAt)}</Fact>
            <Fact label="Where">
              <span className="font-mono text-[13px]">
                {data.method ? `${data.method} ` : ''}
                {data.route}
                {data.status ? ` (${data.status})` : ''}
              </span>
            </Fact>
            <Fact label="Release">
              <span className="font-mono text-[13px]">{data.release}</span>
            </Fact>
            <Fact label="Signed in">{data.userId ? 'Yes' : 'No'}</Fact>
            {data.userAgent && <Fact label="Browser">{data.userAgent}</Fact>}
            {viewport && (
              <Fact label="Window">
                {viewport.width} × {viewport.height}
              </Fact>
            )}
          </dl>
        </>
      )}
    </div>
  )
}
