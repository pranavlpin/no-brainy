import { AlertTriangle } from 'lucide-react'
import { formatMs } from '@/components/diagnostics/diagnostics-format'
import type { ApiPerformance } from '@/lib/types/diagnostics'
import { cn } from '@/lib/utils'

const CARD = 'rounded-lg border border-retro-dark/15 bg-card'
const TH = 'px-4 py-2.5 text-xs font-medium text-retro-dark/60'
const TD = 'px-4 py-2.5 align-middle'
/** At or above this share of failed calls, the error rate is flagged. */
const HIGH_ERROR_RATE = 5

function Time({ ms }: { ms: number | null }) {
  if (ms === null) return <span className="text-retro-dark/40">—</span>
  return <span className="tabular-nums text-retro-dark">{formatMs(ms)}</span>
}

/**
 * Each API route with its calls, error rate, and median and 95th-percentile
 * time, the server's own time beside the time the browser waited, so a slow
 * network can be told from a slow server. Slowest first.
 */
export function ApiTable({ apis }: { apis: ApiPerformance[] }) {
  return (
    <section aria-labelledby="perf-apis-title" className={CARD}>
      <div className="px-4 pb-1 pt-4">
        <h3 id="perf-apis-title" className="text-sm font-semibold text-retro-dark">
          API routes, slowest first
        </h3>
        <p className="mt-0.5 text-xs text-retro-dark/60">
          Server is the time spent in the handler. Browser is the time the page waited, network
          included.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] text-sm">
          <thead>
            <tr className="border-b border-retro-dark/10 text-left">
              <th scope="col" className={TH}>
                Route
              </th>
              <th scope="col" className={`${TH} text-right`}>
                Calls
              </th>
              <th scope="col" className={`${TH} text-right`}>
                Errors
              </th>
              <th scope="col" className={`${TH} text-right`}>
                Server median
              </th>
              <th scope="col" className={`${TH} text-right`}>
                Server 95th
              </th>
              <th scope="col" className={`${TH} text-right`}>
                Browser median
              </th>
              <th scope="col" className={`${TH} text-right`}>
                Browser 95th
              </th>
            </tr>
          </thead>
          <tbody>
            {apis.map((api) => (
              <tr
                key={`${api.method} ${api.route}`}
                data-testid={`perf-api-row-${api.method}-${api.route}`}
                className="border-b border-retro-dark/5 last:border-0"
              >
                <th scope="row" className={`${TD} max-w-[20rem] text-left font-normal`}>
                  <span className="flex items-center gap-2">
                    <span className="w-12 shrink-0 text-[11px] font-semibold text-retro-dark/60">
                      {api.method}
                    </span>
                    <span className="truncate font-mono text-[13px] text-retro-dark">
                      {api.route}
                    </span>
                  </span>
                </th>
                <td className={`${TD} text-right tabular-nums text-retro-dark/80`}>
                  {api.calls.toLocaleString('en-IN')}
                </td>
                <td className={`${TD} text-right`}>
                  <span
                    className={cn(
                      'inline-flex items-center justify-end gap-1 tabular-nums',
                      api.errorRate >= HIGH_ERROR_RATE
                        ? 'font-medium text-red-700 dark:text-red-400'
                        : 'text-retro-dark/80'
                    )}
                  >
                    {api.errorRate >= HIGH_ERROR_RATE && (
                      <AlertTriangle className="h-3.5 w-3.5" aria-label="High error rate" />
                    )}
                    {api.errorRate}%
                  </span>
                </td>
                <td className={`${TD} text-right`}>
                  <Time ms={api.serverMedian} />
                </td>
                <td className={`${TD} text-right`}>
                  <Time ms={api.serverP95} />
                </td>
                <td className={`${TD} text-right`}>
                  <Time ms={api.clientMedian} />
                </td>
                <td className={`${TD} text-right`}>
                  <Time ms={api.clientP95} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
