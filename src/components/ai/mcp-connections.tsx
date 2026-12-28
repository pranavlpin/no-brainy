'use client'

import { useState } from 'react'
import { Check, ChevronDown, Copy, Plug, Unplug } from 'lucide-react'
import {
  AnimatePresence,
  Collapse,
  FadeIn,
  StaggerItem,
  StaggerList,
  usePrefersReducedMotion,
} from '@/components/motion'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { useMcpConnections, useRevokeMcpConnection } from '@/hooks/use-mcp-connections'
import { useToast } from '@/hooks/use-toast'
import { useUserToday } from '@/hooks/use-user-today'
import { dateKeyFromDate, formatDateKey, relativeDayLabel } from '@/lib/dates'
import type { McpConnection, McpConnectionStatus } from '@/lib/types/mcp'
import { cn } from '@/lib/utils'

const HOW_TO = [
  {
    id: 'claude',
    label: 'Connect Claude',
    steps: [
      'In Claude, open Settings, then Connectors, and choose Add custom connector.',
      'Name it NoBrainy and paste the address above.',
      'Choose Connect, sign in to NoBrainy if asked, then choose Allow.',
    ],
  },
  {
    id: 'chatgpt',
    label: 'Connect ChatGPT',
    steps: [
      'In ChatGPT on the web, turn on developer mode, then add a custom MCP server.',
      'Paste the address above as the server URL and choose OAuth for authentication.',
      'Confirm, sign in to NoBrainy if asked, then choose Allow.',
      'ChatGPT asks before each change it makes. Some ChatGPT plans allow reading only.',
    ],
  },
] as const

function HowTo({ id, label, steps }: { id: string; label: string; steps: readonly string[] }) {
  const [open, setOpen] = useState(false)
  const panelId = `mcp-howto-${id}-steps`
  return (
    <div className="border-t border-retro-dark/10 first:border-t-0">
      <button
        type="button"
        data-testid={`mcp-howto-${id}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between py-2.5 text-left text-sm font-medium text-retro-dark hover:text-retro-blue"
      >
        {label}
        <ChevronDown
          aria-hidden="true"
          className={cn('h-4 w-4 transition-transform duration-200', open && 'rotate-180')}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <Collapse key="steps">
            <ol
              id={panelId}
              data-testid={panelId}
              className="list-decimal space-y-1.5 pb-3 pl-5 text-sm text-retro-dark/70"
            >
              {steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </Collapse>
        )}
      </AnimatePresence>
    </div>
  )
}

const STATUS: Record<McpConnectionStatus, { label: string; dot: string }> = {
  active: { label: 'Active', dot: 'bg-emerald-500' },
  connected: { label: 'Connected', dot: 'bg-emerald-500' },
  never_used: { label: 'Never used', dot: 'bg-retro-dark/30' },
  disconnected: { label: 'Disconnected', dot: 'border border-retro-dark/40' },
}

/** A connection's status as a dot and a word; the dot pulses while the app is in use. */
function StatusPill({ id, status }: { id: string; status: McpConnectionStatus }) {
  const reducedMotion = usePrefersReducedMotion()
  const { label, dot } = STATUS[status]
  return (
    <span
      data-testid={`mcp-connection-status-${id}`}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-retro-dark/5 px-2 py-0.5 text-xs font-medium text-retro-dark/80"
    >
      <span aria-hidden="true" className="relative flex h-2 w-2">
        {status === 'active' && !reducedMotion && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-60" />
        )}
        <span className={cn('relative inline-flex h-2 w-2 rounded-full', dot)} />
      </span>
      {label}
    </span>
  )
}

function ConnectionRow({
  connection,
  today,
  timezone,
  onRevoke,
}: {
  connection: McpConnection
  today: string
  timezone: string
  onRevoke: (connection: McpConnection) => void
}) {
  const day = (iso: string) =>
    formatDateKey(dateKeyFromDate(new Date(iso), timezone), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  const isDisconnected = connection.status === 'disconnected'
  const lastUsed = connection.lastUsedAt
    ? `Last used ${relativeDayLabel(dateKeyFromDate(new Date(connection.lastUsedAt), timezone), today).toLowerCase()}`
    : 'Not used yet'
  const ended = connection.disconnectedAt
    ? `${connection.revokedAt ? 'Disconnected' : 'Sign-in expired'} ${day(connection.disconnectedAt)}`
    : 'No longer connected'
  const details = [
    connection.canWrite ? 'Read and write' : 'Read only',
    `Connected ${day(connection.createdAt)}`,
    isDisconnected ? ended : lastUsed,
    connection.calls30d > 0 &&
      `${connection.calls30d} ${connection.calls30d === 1 ? 'call' : 'calls'} in the last 30 days`,
  ].filter(Boolean)
  return (
    <StaggerItem
      layout
      exit={{ opacity: 0, height: 0 }}
      data-testid={`mcp-connection-${connection.id}`}
      className="flex items-center justify-between gap-3 overflow-hidden py-2.5"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <p
            className={cn(
              'truncate text-sm font-medium',
              isDisconnected ? 'text-retro-dark/60' : 'text-retro-dark'
            )}
          >
            {connection.clientName}
          </p>
          <StatusPill id={connection.id} status={connection.status} />
        </div>
        <p className="mt-0.5 text-xs text-retro-dark/60">{details.join(' · ')}</p>
      </div>
      {!isDisconnected && (
        <Button
          variant="ghost"
          size="sm"
          data-testid={`mcp-connection-revoke-${connection.id}`}
          aria-label={`Disconnect ${connection.clientName}`}
          className="shrink-0 text-red-600 hover:bg-red-50 hover:text-red-700"
          onClick={() => onRevoke(connection)}
        >
          <Unplug className="mr-1.5 h-4 w-4" aria-hidden="true" />
          Disconnect
        </Button>
      )}
    </StaggerItem>
  )
}

/**
 * Section for using NoBrainy from an AI assistant: the connector address to
 * paste into Claude or ChatGPT, how to add it, and the assistants connected
 * now or disconnected in the last 30 days, each with its status. A connected
 * one can be disconnected.
 */
export function McpConnections() {
  const { data, isLoading, isError, refetch } = useMcpConnections({ live: true })
  const revoke = useRevokeMcpConnection()
  const show = useToast((state) => state.show)
  const { today, timezone } = useUserToday()
  const [copied, setCopied] = useState(false)
  const [target, setTarget] = useState<McpConnection | null>(null)

  const copy = async () => {
    if (!data) return
    try {
      await navigator.clipboard.writeText(data.url)
      setCopied(true)
      show('Connector address copied', 'success')
      setTimeout(() => setCopied(false), 1500)
    } catch {
      show('Could not copy. Select the address and copy it by hand.', 'error')
    }
  }

  const confirmRevoke = () => {
    const connection = target
    setTarget(null)
    if (!connection) return
    revoke.mutate(connection.id, {
      onSuccess: () => show(`${connection.clientName} disconnected`, 'success'),
      onError: () =>
        show(`Could not disconnect ${connection.clientName}. It is still connected.`, 'error'),
    })
  }

  return (
    <div
      data-testid="mcp-connections"
      className="rounded-lg border border-retro-dark/15 bg-card p-6"
    >
      <div className="flex items-start gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-retro-blue/10">
          <Plug className="h-5 w-5 text-retro-blue" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold text-retro-dark">Connect Claude or ChatGPT</h3>
          <p className="mt-1 text-sm text-retro-dark/60">
            Add NoBrainy as a connector and ask your assistant to add a task, log an expense, save a
            note, or plan your day. It works with your real workspace and cannot delete anything.
          </p>

          <div className="mt-4">
            <p
              id="mcp-url-label"
              className="font-mono text-xs uppercase tracking-wider text-retro-dark/70"
            >
              Connector address
            </p>
            {isLoading ? (
              <Skeleton className="mt-1.5 h-10 w-full" />
            ) : isError || !data ? (
              <div className="mt-1.5 flex items-center gap-3 text-sm text-red-600">
                Could not load the connector details.
                <Button variant="outline" size="sm" onClick={() => refetch()}>
                  Retry
                </Button>
              </div>
            ) : (
              <div className="mt-1.5 flex items-center gap-2">
                <code
                  data-testid="mcp-url"
                  aria-labelledby="mcp-url-label"
                  className="min-w-0 flex-1 truncate rounded-md border border-retro-dark/15 bg-retro-blue/5 px-3 py-2 font-mono text-sm text-retro-dark"
                >
                  {data.url}
                </code>
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="mcp-url-copy"
                  aria-label="Copy connector address"
                  onClick={copy}
                >
                  {copied ? (
                    <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Copy className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  )}
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>
            )}
          </div>

          <div className="mt-4 rounded-md border border-retro-dark/10 px-3">
            {HOW_TO.map((entry) => (
              <HowTo key={entry.id} id={entry.id} label={entry.label} steps={entry.steps} />
            ))}
          </div>

          {data && (
            <div className="mt-5">
              <p className="font-mono text-xs uppercase tracking-wider text-retro-dark/70">Apps</p>
              {/* The list stays mounted when empty so the last row can animate out. */}
              <StaggerList className="mt-1 divide-y divide-retro-dark/10">
                <AnimatePresence initial={false}>
                  {data.connections.map((connection) => (
                    <ConnectionRow
                      key={connection.id}
                      connection={connection}
                      today={today}
                      timezone={timezone}
                      onRevoke={setTarget}
                    />
                  ))}
                </AnimatePresence>
              </StaggerList>
              {data.connections.length === 0 && (
                <FadeIn
                  rise={4}
                  data-testid="mcp-connections-empty"
                  className="mt-1 text-sm text-retro-dark/60"
                >
                  Nothing is connected yet.
                </FadeIn>
              )}
            </div>
          )}
        </div>
      </div>

      <Dialog
        open={target !== null}
        onClose={() => setTarget(null)}
        title={`Disconnect ${target?.clientName ?? 'this app'}?`}
        description="It loses access to NoBrainy right away. You can connect it again later."
        confirmLabel="Disconnect"
        variant="destructive"
        onConfirm={confirmRevoke}
      />
    </div>
  )
}
