'use client'

import { useState } from 'react'
import { Download, Trash2 } from 'lucide-react'
import { CrashGroupRow } from '@/components/diagnostics/crash-group-row'
import { RANGE_LABELS } from '@/components/diagnostics/diagnostics-format'
import { FadeIn, StaggerList } from '@/components/motion'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  useClearCrashes,
  useCrashes,
  useResolveCrashGroup,
  type CrashFilters,
} from '@/hooks/use-diagnostics'
import type { DiagnosticsRange } from '@/lib/types/diagnostics'
import { cn } from '@/lib/utils'

const LINK =
  'inline-flex h-9 items-center gap-1.5 rounded-md border border-retro-dark/20 px-3 text-sm font-medium text-retro-dark transition-colors hover:bg-retro-dark/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-retro-blue focus-visible:ring-offset-2'
const FILTER = 'h-9 w-auto rounded-md py-1 text-sm'

const SOURCE_PHRASE = { all: '', client: ' in the browser', server: ' on the server' } as const
const STATE_PHRASE = { all: '', open: ' open', resolved: ' resolved' } as const

/**
 * Crash reports for the chosen period, grouped by fingerprint: filter by
 * browser or server and by open or resolved, open a group to read its latest
 * occurrence, resolve or reopen it, download the period, or clear everything.
 */
export function CrashesTab({ range }: { range: DiagnosticsRange }) {
  const [source, setSource] = useState<CrashFilters['source']>('all')
  const [state, setState] = useState<CrashFilters['state']>('open')
  const [opened, setOpened] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const { data, isLoading, isError, isPlaceholderData, refetch } = useCrashes({
    range,
    source,
    state,
  })
  const resolve = useResolveCrashGroup()
  const clear = useClearCrashes()
  const stored = data ? data.open + data.resolved : 0

  const onResolve = (fingerprint: string, resolved: boolean) => {
    setProblem(null)
    resolve.mutate(
      { fingerprint, resolved },
      { onError: () => setProblem('Could not update that crash group. Try again.') }
    )
  }

  const onClear = () => {
    setConfirming(false)
    setProblem(null)
    setOpened(null)
    clear.mutate(undefined, {
      onError: () => setProblem('Could not delete the crash reports. Try again.'),
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            data-testid="crashes-filter-state"
            aria-label="State"
            value={state}
            onChange={(event) => setState(event.target.value as CrashFilters['state'])}
            className={FILTER}
          >
            <option value="open">{data ? `Open (${data.open})` : 'Open'}</option>
            <option value="resolved">{data ? `Resolved (${data.resolved})` : 'Resolved'}</option>
            <option value="all">Open and resolved</option>
          </Select>
          <Select
            data-testid="crashes-filter-source"
            aria-label="Source"
            value={source}
            onChange={(event) => setSource(event.target.value as CrashFilters['source'])}
            className={FILTER}
          >
            <option value="all">Browser and server</option>
            <option value="client">Browser</option>
            <option value="server">Server</option>
          </Select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            data-testid="crashes-download-all"
            href={`/api/diagnostics/crashes/export?range=${range}`}
            download
            className={LINK}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download all
          </a>
          <Button
            variant="outline"
            size="sm"
            data-testid="crashes-clear"
            disabled={stored === 0 || clear.isPending}
            onClick={() => setConfirming(true)}
          >
            <Trash2 className="mr-1.5 h-4 w-4" aria-hidden="true" />
            Clear all
          </Button>
        </div>
      </div>

      {problem && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {problem}
        </p>
      )}

      {!data ? (
        isLoading ? (
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-lg border border-retro-dark/15 bg-card p-5 text-sm text-red-600">
            Could not load crash reports.
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Retry
            </Button>
          </div>
        )
      ) : data.groups.length === 0 ? (
        <FadeIn
          rise={4}
          data-testid="diagnostics-crashes-empty"
          className="rounded-lg border border-dashed border-retro-dark/20 p-8 text-center"
        >
          <p className="text-sm font-medium text-retro-dark">
            No{STATE_PHRASE[state]} crashes{SOURCE_PHRASE[source]} in the last {RANGE_LABELS[range]}
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-retro-dark/60">
            {stored > 0
              ? 'Change the filters to see the others.'
              : 'When a page breaks or the server throws, the report lands here within seconds.'}
          </p>
        </FadeIn>
      ) : (
        <StaggerList
          key={`${range}-${source}-${state}`}
          aria-label="Crash groups, most recent first"
          className={cn(
            'space-y-3 transition-opacity duration-200',
            isPlaceholderData && 'opacity-60'
          )}
        >
          {data.groups.map((group) => (
            <CrashGroupRow
              key={group.fingerprint}
              group={group}
              open={opened === group.fingerprint}
              onToggle={() =>
                setOpened((current) => (current === group.fingerprint ? null : group.fingerprint))
              }
              onResolve={(resolved) => onResolve(group.fingerprint, resolved)}
            />
          ))}
        </StaggerList>
      )}

      {isError && data && (
        <p className="text-xs text-retro-dark/60">
          Could not refresh. Showing the last reports loaded.
        </p>
      )}
      <p className="text-xs text-retro-dark/50">Crash reports are kept for 90 days.</p>

      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Delete all crash reports?"
        description="This deletes every stored crash report, open and resolved, from every period. It cannot be undone."
        confirmLabel="Delete reports"
        variant="destructive"
        onConfirm={onClear}
      />
    </div>
  )
}
