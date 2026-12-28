'use client'

import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { Diagnostics } from '@/components/diagnostics/diagnostics'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { PageHeader } from '@/components/ui/workspace-states'
import { useDiagnosticsAccess } from '@/hooks/use-diagnostics'

export default function DiagnosticsPage() {
  const { data, isLoading, refetch } = useDiagnosticsAccess()
  return (
    <div data-testid="diagnostics-page" className="mx-auto max-w-5xl space-y-8 py-8">
      <div>
        <Link
          href="/settings"
          className="mb-3 inline-flex items-center gap-1.5 rounded text-sm text-retro-dark/60 hover:text-retro-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-retro-blue"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Settings
        </Link>
        <PageHeader
          eyebrow="Settings"
          title="Site diagnostics"
          description="How fast NoBrainy is for everyone who uses it, and every crash in the browser or on the server."
        />
      </div>

      {isLoading ? (
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : !data ? (
        <div className="flex items-center gap-3 rounded-lg border border-retro-dark/15 bg-card p-5 text-sm text-red-600">
          Could not check your access.
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : !data.admin ? (
        <div
          data-testid="diagnostics-forbidden"
          className="rounded-lg border border-dashed border-retro-dark/20 p-8 text-center"
        >
          <p className="text-sm font-medium text-retro-dark">
            Diagnostics are for the site administrator
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-retro-dark/60">
            This page shows data for the whole site, so it is not available to every account.
          </p>
        </div>
      ) : (
        <Diagnostics />
      )}
    </div>
  )
}
