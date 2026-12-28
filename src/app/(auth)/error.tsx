'use client'

import { CrashScreen } from '@/components/diagnostics/crash-screen'

export default function AuthError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return <CrashScreen testId="auth-error" error={error} reset={reset} />
}
