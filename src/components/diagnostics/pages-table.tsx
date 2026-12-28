import { formatVital } from '@/components/diagnostics/diagnostics-format'
import { Rating } from '@/components/diagnostics/rating'
import { rateVital } from '@/lib/diagnostics/thresholds'
import type { PagePerformance, VitalName } from '@/lib/types/diagnostics'

const CARD = 'rounded-lg border border-retro-dark/15 bg-card'
const TH = 'px-4 py-2.5 text-xs font-medium text-retro-dark/60'
const TD = 'px-4 py-2.5 align-middle'

function Vital({ metric, value }: { metric: VitalName; value: number | null }) {
  if (value === null) return <span className="text-retro-dark/40">—</span>
  return (
    <span className="inline-flex items-center justify-end gap-1.5 tabular-nums text-retro-dark">
      {formatVital(metric, value)}
      <Rating rating={rateVital(metric, value)} compact />
    </span>
  )
}

/**
 * Each page pattern with its views and its LCP, INP, and CLS at the 75th
 * percentile, slowest first. Every value carries its rating.
 */
export function PagesTable({ pages }: { pages: PagePerformance[] }) {
  return (
    <section aria-labelledby="perf-pages-title" className={CARD}>
      <div className="px-4 pb-1 pt-4">
        <h3 id="perf-pages-title" className="text-sm font-semibold text-retro-dark">
          Pages, slowest first
        </h3>
        <p className="mt-0.5 text-xs text-retro-dark/60">75th percentile for each page.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[32rem] text-sm">
          <thead>
            <tr className="border-b border-retro-dark/10 text-left">
              <th scope="col" className={TH}>
                Page
              </th>
              <th scope="col" className={`${TH} text-right`}>
                Views
              </th>
              <th scope="col" className={`${TH} text-right`}>
                LCP
              </th>
              <th scope="col" className={`${TH} text-right`}>
                INP
              </th>
              <th scope="col" className={`${TH} text-right`}>
                CLS
              </th>
            </tr>
          </thead>
          <tbody>
            {pages.map((page) => (
              <tr
                key={page.route}
                data-testid={`perf-page-row-${page.route}`}
                className="border-b border-retro-dark/5 last:border-0"
              >
                <th
                  scope="row"
                  className={`${TD} max-w-[18rem] truncate text-left font-mono text-[13px] font-normal text-retro-dark`}
                >
                  {page.route}
                </th>
                <td className={`${TD} text-right tabular-nums text-retro-dark/80`}>
                  {page.views.toLocaleString('en-IN')}
                </td>
                <td className={`${TD} text-right`}>
                  <Vital metric="LCP" value={page.lcp} />
                </td>
                <td className={`${TD} text-right`}>
                  <Vital metric="INP" value={page.inp} />
                </td>
                <td className={`${TD} text-right`}>
                  <Vital metric="CLS" value={page.cls} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
