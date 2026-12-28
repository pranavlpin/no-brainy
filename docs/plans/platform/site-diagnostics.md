# T39 — Site diagnostics: performance analytics and crash reports

**Module:** platform · **Date:** 2026-12-28 · **Branch:** `feature/ai-mcp-server` (the T35 branch, by owner ruling) · **Ledger:** [docs/tasks/platform.md](../../tasks/platform.md) · **Type:** feature

## Context and problem

When NoBrainy is slow or something breaks, nothing records it. A failing API route writes one line to the server log; a crash in the browser shows the "Something broke here" card and is gone when the tab closes (`src/app/(dashboard)/error.tsx` only calls `console.error`). There is no way to answer "which pages are slow?", "did last week's deploy make things worse?", or "what exactly crashed yesterday?".

The owner wants a separate Settings page with performance analytics for the whole site and crash reports that can be opened and downloaded as dumps.

## Predecessors

Genuinely new; no ledgered plan is superseded.

- `src/lib/auth/middleware.ts` predates the ledgers and was last changed by [docs/plans/ai/mcp-server.md](../ai/mcp-server.md) (T35). Delta here: `withAuth` also times the handler it wraps. Authentication behaviour is unchanged.
- `src/lib/api-client.ts` and `src/app/(dashboard)/error.tsx` predate the ledgers. Delta: the API client measures each call; the error screen reports the crash before showing the same card.
- [docs/plans/platform/cloud-build-deploy.md](./cloud-build-deploy.md) (T34): not changed. The release shown on a report is Cloud Run's own revision name, read at runtime.

## Design

Everything is stored in the app's own Postgres. No outside service receives anything.

### What is measured

**In the browser**, for every page:

- Core Web Vitals through Next.js's built-in reporter (`useReportWebVitals`): LCP (loading), INP (responsiveness), CLS (layout shift), FCP, and TTFB.
- Every call made through the app's API client: route, method, status, and how long it took as the user experienced it.

**On the server**:

- Handler time and status for every route wrapped by `withAuth` (84 of the 119 route files). The remaining routes still appear through the browser-side timing of the same calls.

Paths are reduced to patterns before they are stored (`/api/tasks/cmy7…` becomes `/api/tasks/[id]`, query strings are dropped), by one shared helper used on both sides.

### What counts as a crash

**In the browser**: an error caught by a React error boundary (the dashboard one, and new root and sign-in ones, which do not exist today), an uncaught error (`window.onerror`), and an unhandled promise rejection.

**On the server**: an error that escapes a route or page (Next.js `onRequestError`), and every `console.error` call that is handed an `Error`. The app's 64 route handlers already report failures that way, so this captures their stack traces without editing any of them.

Each report stores: message, stack trace, React component stack when there is one, where it happened (page or route pattern, method, status), browser and viewport, the release, the time, the signed-in user if any, and the last 20 breadcrumbs (page changes and API calls with status, no bodies). Reports with the same error type, message, and top stack frame are grouped under one fingerprint.

### Collection

- Browser events queue in memory and are sent in batches with `navigator.sendBeacon` when the tab is hidden or every 15 seconds, to `POST /api/diagnostics/ingest`. A crash is sent immediately.
- Server samples are buffered in the process and written in batches, so a request never waits on its own measurement.
- The ingest route accepts same-origin posts only, caps the batch and field sizes, and limits each client to a sane rate. It works signed out, so a crash on the login page is not lost.
- If recording fails, it fails silently. Diagnostics must never break the app or report its own failures in a loop.

### Retention

Performance samples: 30 days. Crash reports: 90 days. Pruned from the existing daily cron route, and also at most once an hour on ingest, so it works without the cron secret configured.

### Who can see it

The data is site-wide, so it is for the site's administrator, not every account. Administrators are the emails in the new optional `ADMIN_EMAILS` variable; when it is not set, the administrator is the first account ever created, which on this deployment is the owner. Everyone else gets `403` from the diagnostics API and does not see the page or its link.

### Page: `/settings/diagnostics`

Two tabs and a 24 hour / 7 day / 30 day switch.

**Performance**

- A health row: one tile per Core Web Vital showing the 75th percentile, rated good / needs improvement / poor by the standard thresholds, with the change against the previous period.
- Pages table: each page pattern with views, LCP, INP, and CLS at the 75th percentile, slowest first.
- API table: each route with calls, error rate, and median and 95th-percentile time, server time beside browser time so a slow network can be told from a slow server.
- A trend chart for the selected metric over the period, with a marker at each new release.

**Crash reports**

- Groups, newest first: message, where, how many times, how many sessions, first and last seen, release, and whether it is open or resolved. Filter by browser / server and open / resolved.
- Opening a group shows the latest occurrence in full: stack trace, component stack, breadcrumbs, browser, and release, with **Copy** and **Download dump** (one JSON file with every stored field for that occurrence).
- **Download all** exports every report in the selected period as one JSON file.
- Mark a group resolved; it reopens by itself if it happens again on a newer release. **Clear all** deletes reports after a confirm.

A link card on the main Settings page, visible to administrators only, opens the page.

## Scope and affected files

New unless marked.

- `prisma/schema.prisma` (changed), migration `add_site_diagnostics`
- `src/lib/diagnostics/`: `routes.ts` (path to pattern), `fingerprint.ts`, `thresholds.ts` (Web Vitals ratings), `admin.ts` (who may view), `server.ts` (buffer, record, prune), `client.ts` (queue, beacon, breadcrumbs, `reportCrash`), `queries.ts` (aggregation SQL and shaping)
- `src/instrumentation.ts` (`register` hooks `console.error`; `onRequestError` records uncaught server errors)
- `src/lib/auth/middleware.ts` (changed: `withAuth` times the handler), `src/lib/api-client.ts` (changed: times each call, leaves a breadcrumb)
- `src/components/diagnostics/diagnostics-reporter.tsx` (mounted once in `src/components/providers.tsx`, changed), `src/app/(dashboard)/error.tsx` (changed: reports), `src/app/global-error.tsx`, `src/app/(auth)/error.tsx`
- `src/app/api/diagnostics/ingest/route.ts`, `performance/route.ts`, `crashes/route.ts`, `crashes/[id]/route.ts`, `crashes/export/route.ts`
- `src/app/api/cron/daily/route.ts` (changed: prunes old diagnostics)
- `src/hooks/use-diagnostics.ts`, `src/lib/types/diagnostics.ts`
- `src/app/(dashboard)/settings/diagnostics/page.tsx`, `src/components/diagnostics/{performance-tab,vitals-tiles,pages-table,api-table,trend-chart,crashes-tab,crash-group-row,crash-detail,diagnostics-card}.tsx`
- `src/app/(dashboard)/settings/page.tsx` (changed: link card), `src/lib/nav/items.ts` (changed: page title)
- `.env.example`, `README.md` (changed: `ADMIN_EMAILS` and what is collected)
- `docs/tasks/platform.md`, `docs/test-plans/platform.md` (appended)

## Dependencies

- No new packages. Web Vitals come from `next/web-vitals`, charts from the existing components over the installed `recharts`.
- No infrastructure change. `ADMIN_EMAILS` is optional and does not need to be set for the owner to see the page.
- Independent of T35, T37, and T38 apart from the shared `withAuth` and Settings files.

## Data model and state

Additive migration, two tables.

- `perf_samples`: `id`, `kind` (`web_vital`, `api_client`, `api_server`), `name` (metric or HTTP method), `route` (pattern), `value` (milliseconds, or the unitless CLS score), `status?`, `release`, `session_id?`, `user_id?` (set null on user delete), `created_at`; indexes on `(kind, created_at)` and `(kind, route, created_at)`.
- `crash_reports`: `id`, `source` (`client`, `server`), `kind`, `fingerprint`, `message`, `stack`, `component_stack?`, `route`, `method?`, `status?`, `user_agent?`, `release`, `session_id?`, `user_id?` (set null), `context` (JSON: breadcrumbs, viewport), `resolved_at?`, `created_at`; indexes on `(fingerprint, created_at)` and `(created_at)`.

Expected volume for one active user: a few thousand samples a day, pruned at 30 days.

React Query keys `['diagnostics', 'performance', range]`, `['diagnostics', 'crashes', filters]`, `['diagnostics', 'crash', id]`. No Zustand change.

## UI/UX and motion

Tiles count up with `AnimatedNumber`; tables and groups enter with `StaggerList`; the crash detail opens with `Collapse`; switching tab or range cross-fades. Everything goes through `src/components/motion/`, so reduced motion removes it. Rating uses colour plus a word (Good / Needs improvement / Poor), never colour alone. Stack traces are monospaced, scroll horizontally, and are selectable.

## Test-id strategy and accessibility

- `diagnostics-page`, `diagnostics-card`, `diagnostics-tab-performance`, `diagnostics-tab-crashes`, `diagnostics-range-${range}`
- `vital-tile-${metric}`, `perf-page-row-${route}`, `perf-api-row-${method}-${route}`, `perf-trend`, `diagnostics-performance-empty`
- `crash-group-${fingerprint}`, `crash-group-resolve-${fingerprint}`, `crash-detail`, `crash-stack`, `crash-copy`, `crash-download`, `crashes-download-all`, `crashes-clear`, `crashes-filter-source`, `crashes-filter-state`, `diagnostics-crashes-empty`
- `global-error`, `auth-error` on the new error screens
- Tabs use `role="tablist"`; tables are real tables with header cells; the trend chart has a text summary. Tests find these boundaries by test id.

## Security and privacy

- Stored: timings, statuses, route patterns, error messages, and stack traces. Not stored: request or response bodies, query strings, form values, note, task, or expense content, IP addresses.
- An error message can itself contain user text. Messages are truncated to 500 characters and stacks to 8,000, and the whole page is administrator-only.
- The ingest route is public by necessity. It is same-origin only, size-capped, and rate-limited, and what it accepts is rendered as plain text, never as HTML.

## Risks and open questions

- **Hooking `console.error`** is the one unusual piece. It only adds a recording step when one of the arguments is an `Error`, always calls the original, and guards against recording its own failures. The alternative, editing 64 route handlers to call a new helper, is a far larger change for the same result.
- **Server timing covers `withAuth` routes only.** Stated above; the browser-side timing covers the rest. A later task can wrap the remaining 35 route files.
- **Cloud Run pauses idle instances**, so a server-side batch may be written a little late or, on shutdown, lost. Acceptable for analytics; crashes are written immediately rather than batched.
- **Overhead.** One timestamp pair per request and a batched insert; the browser reporter runs after the page is interactive.
- **Percentiles** are computed in Postgres with `percentile_cont`. The unit tests cover the shaping around the query; the query itself is checked in the local end-to-end run against a real database.
- **Size.** The largest of the four tasks, roughly 2,500 lines with tests, as a commit series: schema; collection (browser, server); ingest and query API; performance tab; crash reports tab.

## Rulings

Approved by the owner on 2026-12-28 ("All four") and recorded in [docs/tasks/platform.md](../../tasks/platform.md):

1. Diagnostics are stored in the app's own database, rather than sent to an outside service such as Sentry.
2. The page is for administrators only ("Administrator only"): the emails in `ADMIN_EMAILS`, or the first account created when that is not set.
3. Retention: 30 days for performance samples and 90 days for crash reports.
4. The work lands on the T35 branch ("Same branch as T35"), although the module is `platform`.

## Out of scope

Database query timings and a slow-query list; server memory and CPU; uptime monitoring; alerts or notifications when something crashes; source-map upload for prettier production stacks; session replay; wrapping the 35 route files that do not use `withAuth`.

## Test plan

[docs/test-plans/platform.md](../../test-plans/platform.md) §T39, written before the tests. Failing first:

- Unit (`tests/unit/platform/`): `diagnostics-routes.test.ts` (ids, dates, and query strings reduced to patterns), `diagnostics-fingerprint.test.ts` (same error groups, different top frame does not), `diagnostics-thresholds.test.ts` (ratings at the boundaries), `diagnostics-admin.test.ts` (env list, first-account fallback), `diagnostics-client.test.ts` (batching, immediate send for a crash, breadcrumb cap, no send loop when the beacon fails), `diagnostics-server.test.ts` (buffering, the `console.error` hook records only for an `Error`, always calls the original, and never recurses).
- Integration (`tests/integration/platform/`): `diagnostics-ingest-route.test.ts` (accepts a valid batch signed in and signed out, refuses a cross-site origin, an oversized batch, and a malformed body; truncates long fields), `diagnostics-performance-route.test.ts` and `diagnostics-crashes-route.test.ts` (shape, filters, grouping, resolve and reopen, export, clear, `403` for a non-administrator, `401` signed out), `with-auth-timing.test.ts` (a wrapped handler is timed with its route pattern and status, and its response is unchanged, including when recording fails), `cron-daily-route.test.ts` (old diagnostics are pruned).
- Component (`tests/component/platform/`): `diagnostics-performance.test.tsx` (tiles with ratings, tables, range switch, empty state), `diagnostics-crashes.test.tsx` (groups, filter, open detail, copy, download, resolve with rollback, clear through confirm, empty state), `dashboard-error.test.tsx` (the error screen reports the crash and still offers Try again).

## Rollout and verification

Local run against a throwaway database: browse the app to collect vitals and API timings, force a browser crash and a server error, then check both tabs and download a dump. After deploy the page starts filling on the first visit; nothing needs configuring.
