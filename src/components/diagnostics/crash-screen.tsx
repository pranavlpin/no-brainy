'use client'

import { useEffect } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { reportCrash } from '@/lib/diagnostics/client'

/**
 * A full-page "something went wrong" screen for error boundaries outside the
 * dashboard. It reports the crash to site diagnostics, then offers Try again.
 * It uses no providers, so it also works when the root layout itself failed.
 */
export function CrashScreen({
  testId,
  error,
  reset,
}: {
  testId: string
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    reportCrash({ kind: 'boundary', error })
  }, [error])

  return (
    <div
      role="alert"
      data-testid={testId}
      className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 py-16 text-center"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-retro-pink/10">
        <AlertTriangle className="h-6 w-6 text-retro-pink" aria-hidden="true" />
      </div>
      <h1 className="mt-4 font-display text-lg font-bold text-retro-dark">Something went wrong</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        The problem has been recorded. Try again, or reload the page.
      </p>
      <div className="mt-5 flex justify-center gap-2">
        <Button onClick={reset}>
          <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
          Try again
        </Button>
        <Button variant="outline" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </div>
    </div>
  )
}
