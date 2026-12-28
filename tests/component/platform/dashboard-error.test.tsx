import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const reportCrash = vi.fn()
vi.mock('@/lib/diagnostics/client', () => ({
  reportCrash: (...args: unknown[]) => reportCrash(...args),
}))

import AuthError from '@/app/(auth)/error'
import DashboardError from '@/app/(dashboard)/error'
import { CrashScreen } from '@/components/diagnostics/crash-screen'

describe('error screens report the crash they show', () => {
  beforeEach(() => {
    reportCrash.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('the dashboard error screen reports once and still offers Try again', () => {
    const error = new Error('x is undefined')
    const reset = vi.fn()
    const { rerender } = render(<DashboardError error={error} reset={reset} />)
    expect(screen.getByTestId('route-error')).toHaveTextContent('Something broke here')
    expect(reportCrash).toHaveBeenCalledTimes(1)
    expect(reportCrash).toHaveBeenCalledWith({ kind: 'boundary', error })
    rerender(<DashboardError error={error} reset={reset} />)
    expect(reportCrash).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(reset).toHaveBeenCalledTimes(1)
  })

  it('the sign-in error screen reports and offers Try again', () => {
    const error = new Error('login exploded')
    const reset = vi.fn()
    render(<AuthError error={error} reset={reset} />)
    expect(screen.getByTestId('auth-error')).toHaveTextContent(/something went wrong/i)
    expect(reportCrash).toHaveBeenCalledWith({ kind: 'boundary', error })
    fireEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(reset).toHaveBeenCalledTimes(1)
  })

  it('the root error screen reports and offers Try again', () => {
    const error = new Error('layout exploded')
    const reset = vi.fn()
    render(<CrashScreen testId="global-error" error={error} reset={reset} />)
    expect(screen.getByTestId('global-error')).toHaveTextContent(/something went wrong/i)
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(reportCrash).toHaveBeenCalledWith({ kind: 'boundary', error })
    fireEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(reset).toHaveBeenCalledTimes(1)
  })
})
