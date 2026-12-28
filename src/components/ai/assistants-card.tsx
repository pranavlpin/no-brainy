'use client'

import Link from 'next/link'
import { ChevronRight, Plug } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { useMcpConnections } from '@/hooks/use-mcp-connections'

/**
 * Card on the Settings page that leads to the AI assistants page and says
 * how many apps are connected right now.
 */
export function AssistantsCard() {
  const { data, isLoading } = useMcpConnections()
  const connected = data?.connections.filter((c) => c.status !== 'disconnected').length ?? 0
  const summary =
    connected === 0
      ? 'Nothing connected yet'
      : `${connected} ${connected === 1 ? 'app' : 'apps'} connected`
  return (
    <Link
      href="/settings/assistants"
      data-testid="assistants-card"
      className="group flex items-center gap-4 rounded-lg border border-retro-dark/15 bg-card p-6 transition-colors hover:border-retro-blue/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-retro-blue focus-visible:ring-offset-2"
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-retro-blue/10">
        <Plug className="h-5 w-5 text-retro-blue" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="text-lg font-semibold text-retro-dark">Claude and ChatGPT</h3>
        <p className="mt-1 text-sm text-retro-dark/60">
          Connect an assistant to add tasks, log expenses, and plan your day. See what is connected
          and how it is being used.
        </p>
        {isLoading ? (
          <Skeleton className="mt-2 h-5 w-36" />
        ) : (
          data && <p className="mt-2 text-sm font-medium text-retro-dark">{summary}</p>
        )}
      </div>
      <ChevronRight
        aria-hidden="true"
        className="h-5 w-5 shrink-0 text-retro-dark/40 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-retro-blue"
      />
    </Link>
  )
}
