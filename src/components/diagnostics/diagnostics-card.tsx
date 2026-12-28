'use client'

import Link from 'next/link'
import { Activity, ChevronRight } from 'lucide-react'
import { useDiagnosticsAccess } from '@/hooks/use-diagnostics'

/**
 * Card on the Settings page that leads to site diagnostics and says how many
 * crash groups are open. Renders nothing for an account that is not the
 * site's administrator, and nothing while that is still being checked.
 */
export function DiagnosticsCard() {
  const { data } = useDiagnosticsAccess()
  if (!data?.admin) return null
  const open = data.openCrashGroups ?? 0
  return (
    <Link
      href="/settings/diagnostics"
      data-testid="diagnostics-card"
      className="group flex items-center gap-4 rounded-lg border border-retro-dark/15 bg-card p-6 transition-colors hover:border-retro-blue/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-retro-blue focus-visible:ring-offset-2"
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-retro-blue/10">
        <Activity className="h-5 w-5 text-retro-blue" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="text-lg font-semibold text-retro-dark">Site diagnostics</h3>
        <p className="mt-1 text-sm text-retro-dark/60">
          How fast pages and API routes are for the whole site, and every crash in the browser or on
          the server, with dumps you can download.
        </p>
        <p className="mt-2 text-sm font-medium text-retro-dark">
          {open === 0 ? 'No open crashes' : `${open} open crash ${open === 1 ? 'group' : 'groups'}`}
        </p>
      </div>
      <ChevronRight
        aria-hidden="true"
        className="h-5 w-5 shrink-0 text-retro-dark/40 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-retro-blue"
      />
    </Link>
  )
}
