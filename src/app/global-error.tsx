'use client'

import { CrashScreen } from '@/components/diagnostics/crash-screen'
import './globals.css'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="en">
      <body>
        <CrashScreen testId="global-error" error={error} reset={reset} />
      </body>
    </html>
  )
}
