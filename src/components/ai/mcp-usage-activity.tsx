'use client'

import { useState } from 'react'
import { CheckCircle2, XCircle } from 'lucide-react'
import { ERROR_LABELS, formatDuration } from '@/components/ai/mcp-usage-format'
import { useUserToday } from '@/hooks/use-user-today'
import type { McpUsageCall, McpUsageConnection } from '@/lib/types/mcp'
import { relativeTime } from '@/lib/utils/relative-time'

const ALL = 'all'

/**
 * The most recent tool calls, newest first, with a filter by connected app.
 * Each row says when, which app, which tool, how it ended, and how long it took.
 */
export function McpUsageActivity({
  calls,
  connections,
}: {
  calls: McpUsageCall[]
  connections: McpUsageConnection[]
}) {
  const [connectionId, setConnectionId] = useState(ALL)
  const { timezone } = useUserToday()
  const shown =
    connectionId === ALL ? calls : calls.filter((call) => call.connectionId === connectionId)
  const exact = (iso: string) =>
    new Date(iso).toLocaleString('en-IN', {
      timeZone: timezone,
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
    })

  return (
    <section
      data-testid="mcp-usage-activity"
      aria-labelledby="mcp-usage-activity-title"
      className="rounded-lg border border-retro-dark/15 bg-card p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="mcp-usage-activity-title" className="text-sm font-semibold text-retro-dark">
          Recent activity
        </h3>
        <label className="flex items-center gap-2 text-xs text-retro-dark/60">
          Show calls from
          <select
            data-testid="mcp-usage-activity-filter"
            value={connectionId}
            onChange={(event) => setConnectionId(event.target.value)}
            className="h-8 rounded-md border border-retro-dark/20 bg-background px-2 text-xs text-retro-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-retro-blue"
          >
            <option value={ALL}>All apps</option>
            {connections.map((connection) => (
              <option key={connection.id} value={connection.id}>
                {connection.clientName}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[30rem] text-left text-sm">
          <thead>
            <tr className="border-b border-retro-dark/10 text-xs text-retro-dark/50">
              <th scope="col" className="py-2 pr-3 font-medium">
                When
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                App
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Tool
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Result
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Time
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-retro-dark/10">
            {shown.map((call) => (
              <tr key={call.id} data-testid={`mcp-usage-activity-row-${call.id}`}>
                <td
                  className="whitespace-nowrap py-2 pr-3 text-retro-dark/60"
                  title={exact(call.at)}
                >
                  {relativeTime(call.at)}
                </td>
                <td className="py-2 pr-3 text-retro-dark">{call.clientName}</td>
                <td className="py-2 pr-3 font-mono text-[13px] text-retro-dark">{call.tool}</td>
                <td className="whitespace-nowrap py-2 pr-3">
                  <span className="inline-flex items-center gap-1.5 text-retro-dark/80">
                    {call.ok ? (
                      <CheckCircle2
                        aria-hidden="true"
                        className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                      />
                    ) : (
                      <XCircle
                        aria-hidden="true"
                        className="h-4 w-4 text-red-600 dark:text-red-400"
                      />
                    )}
                    {call.ok ? 'OK' : ERROR_LABELS[call.errorKind ?? 'internal']}
                  </span>
                </td>
                <td className="whitespace-nowrap py-2 text-right tabular-nums text-retro-dark/70">
                  {formatDuration(call.durationMs)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length === 0 && (
        <p className="py-4 text-sm text-retro-dark/60">No recent calls from this app.</p>
      )}
    </section>
  )
}
