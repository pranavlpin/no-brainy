'use client'

import { CheckCircle2, ChevronDown, CircleDot } from 'lucide-react'
import { CrashDetail } from '@/components/diagnostics/crash-detail'
import { countLabel } from '@/components/diagnostics/diagnostics-format'
import { AnimatePresence, Collapse, StaggerItem } from '@/components/motion'
import { Button } from '@/components/ui/button'
import type { CrashGroup } from '@/lib/types/diagnostics'
import { cn } from '@/lib/utils'
import { relativeTime } from '@/lib/utils/relative-time'

const KIND_LABELS: Record<string, string> = {
  boundary: 'Screen crashed',
  error: 'Uncaught error',
  rejection: 'Unhandled promise rejection',
  request: 'Request failed',
  console: 'Logged error',
}

/**
 * One crash group: what broke, where, how often, and whether it is open.
 * The row opens the latest occurrence in full; the button on the right marks
 * the group resolved or reopens it.
 */
export function CrashGroupRow({
  group,
  open,
  onToggle,
  onResolve,
}: {
  group: CrashGroup
  open: boolean
  onToggle: () => void
  onResolve: (resolved: boolean) => void
}) {
  const panelId = `crash-panel-${group.fingerprint}`
  const Status = group.resolved ? CheckCircle2 : CircleDot
  return (
    <StaggerItem
      data-testid={`crash-group-${group.fingerprint}`}
      className="rounded-lg border border-retro-dark/15 bg-card"
    >
      <div className="flex items-start gap-2 p-2">
        <button
          type="button"
          data-testid={`crash-group-toggle-${group.fingerprint}`}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-start gap-2 rounded-md p-2 text-left transition-colors hover:bg-retro-dark/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-retro-blue"
        >
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'mt-0.5 h-4 w-4 shrink-0 text-retro-dark/50 transition-transform duration-200',
              open && 'rotate-180'
            )}
          />
          <span className="min-w-0 flex-1">
            <span className="block break-words font-mono text-[13px] font-medium text-retro-dark">
              {group.message}
            </span>
            <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-retro-dark/60">
              <span
                className={cn(
                  'inline-flex items-center gap-1 font-medium',
                  group.resolved
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400'
                )}
              >
                <Status className="h-3.5 w-3.5" aria-hidden="true" />
                {group.resolved ? 'Resolved' : 'Open'}
              </span>
              <span className="rounded border border-retro-dark/15 px-1.5 py-px font-medium text-retro-dark/80">
                {group.source === 'client' ? 'Browser' : 'Server'}
              </span>
              <span>{KIND_LABELS[group.kind] ?? group.kind}</span>
              <span className="font-mono">{group.route}</span>
            </span>
            <span className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-retro-dark/60">
              <span className="font-medium text-retro-dark/80">
                {countLabel(group.count, 'time')}
              </span>
              {group.sessions > 0 && <span>{countLabel(group.sessions, 'session')}</span>}
              <span>last {relativeTime(group.lastSeenAt)}</span>
              <span>first {relativeTime(group.firstSeenAt)}</span>
              <span className="font-mono">{group.release}</span>
            </span>
          </span>
        </button>
        <Button
          variant="outline"
          size="sm"
          className="mt-1.5 shrink-0"
          data-testid={`crash-group-resolve-${group.fingerprint}`}
          onClick={() => onResolve(!group.resolved)}
        >
          {group.resolved ? 'Reopen' : 'Mark resolved'}
        </Button>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <Collapse key="detail" id={panelId}>
            <CrashDetail id={group.latestId} fingerprint={group.fingerprint} />
          </Collapse>
        )}
      </AnimatePresence>
    </StaggerItem>
  )
}
