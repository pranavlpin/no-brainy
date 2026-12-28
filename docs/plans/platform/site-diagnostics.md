# T39 — Site diagnostics: performance analytics and crash reports

**Module:** platform · **Date:** 2026-12-28 · **Branch:** `feature/ai-mcp-server` (the T35 branch, by owner ruling) · **Ledger:** [docs/tasks/platform.md](../../tasks/platform.md) · **Type:** feature

## Context and problem

When NoBrainy is slow or something breaks, nothing records it. A failing API route writes one line to the server log; a crash in the browser shows the "Something broke here" card and is gone when the tab closes (`src/app/(dashboard)/error.tsx` only calls `console.error`). There is no way to answer "which pages are slow?", "did last week's deploy make things worse?", or "what exactly crashed yesterday?".

The owner wants a separate Settings page with performance analytics for the whole site and crash reports that can be opened and downloaded as dumps.

## Predecessors

Genuinely new; no ledgered plan is superseded.

- `src/lib/auth/middleware.ts` predates the ledgers and was last changed by [docs/plans/ai/mcp-server.md](../ai/mcp-server.md) (T35). Delta here: `withAuth` also times the handler it wraps. Authentication behaviour is unchanged.
- `src/lib/api-client.ts` and `src/app/(dashboard)/error.tsx` predate the ledgers. Delta: the API client measures each call; the error screen reports the crash before showing the same card.
- [docs/plans/platform/cloud-build-deploy.md](./cloud-build-deploy.md) (T34) built `scripts/deploy.sh`. Delta here: the script passes `ADMIN_EMAILS` on to Cloud Run (see Administrators in production, below). Nothing else in the deploy changes. The release shown on a report is Cloud Run's own revision name, read at runtime.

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

**On the server**: an error that escapes a route or page (Next.js `onRequestError`), and every `console.error` call that is handed an `Error`. 45 of the app's route files already report failures that way (66 call sites), so this captures their stack traces without editing any of them. A route that swallows its error without logging it is not captured as a crash; its `500` still shows in the API table's error rate.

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
- Opening a group shows the latest occurrence in full: stack trace, component stack, breadcrumbs, browser, and release, with **Copy** and **Download dump** (one JSON file with every stored field of every stored report in that group, newest first).
- **Download all** exports every report in the selected period as one JSON file.
- Mark a group resolved; it stays resolved if the same crash is reported again on the same release, and reopens by itself if it is reported on another release. **Clear all** deletes reports after a confirm.

A link card on the main Settings page, visible to administrators only, opens the page.

## Scope and affected files

New unless marked.

- `prisma/schema.prisma` (changed), migration `add_site_diagnostics`
- `src/lib/diagnostics/`: `routes.ts` (path to pattern), `fingerprint.ts`, `thresholds.ts` (Web Vitals ratings), `admin.ts` (who may view, and the `withAdmin` route wrapper), `server.ts` (buffer, record, prune), `client.ts` (queue, beacon, breadcrumbs, `reportCrash`), `queries.ts` (periods, aggregation SQL, and shaping), `respond.ts` (the error answers the routes share)
- `src/instrumentation.ts` (`register` hooks `console.error`; `onRequestError` records uncaught server errors)
- `src/lib/auth/middleware.ts` (changed: `withAuth` times the handler), `src/lib/api-client.ts` (changed: times each call, leaves a breadcrumb)
- `src/components/diagnostics/diagnostics-reporter.tsx` (mounted once in `src/components/providers.tsx`, changed), `src/app/(dashboard)/error.tsx` (changed: reports), `src/app/global-error.tsx`, `src/app/(auth)/error.tsx`, and `src/components/diagnostics/crash-screen.tsx`, the screen the two new error files share
- `src/app/api/diagnostics/ingest/route.ts`, `performance/route.ts`, `crashes/route.ts`, `crashes/[id]/route.ts`, `crashes/export/route.ts`, `access/route.ts`
- `src/app/api/cron/daily/route.ts` (changed: prunes old diagnostics)
- `src/hooks/use-diagnostics.ts`, `src/lib/types/diagnostics.ts`
- `src/app/(dashboard)/settings/diagnostics/page.tsx`, `src/components/diagnostics/{diagnostics,performance-tab,vitals-tiles,rating,pages-table,api-table,trend-chart,crashes-tab,crash-group-row,crash-detail,diagnostics-card}.tsx`, `src/components/diagnostics/diagnostics-format.ts`
- `src/app/(dashboard)/settings/page.tsx` (changed: link card), `src/lib/nav/items.ts` (changed: page title)
- `.env.example`, `README.md` (changed: `ADMIN_EMAILS` and what is collected)
- `docs/tasks/platform.md`, `docs/test-plans/platform.md` (appended)

## Dependencies

- No new packages. Web Vitals come from `next/web-vitals`. The trend chart is drawn by the component itself (an SVG line over HTML axes, the approach T38's chart took), because the installed `recharts` container does not render under jsdom and so cannot be tested there.
- No new infrastructure. `ADMIN_EMAILS` is optional and does not need to be set for the owner to see the page; when it is set, the deploy script has to pass it on (see Administrators in production, below).
- Independent of T35, T37, and T38 apart from the shared `withAuth` and Settings files.

## Data model and state

Additive migration, two tables.

- `perf_samples`: `id`, `kind` (`web_vital`, `page_view`, `api_client`, `api_server`), `name` (metric, `view`, or HTTP method), `route` (pattern), `value` (milliseconds, or the unitless CLS score), `status?`, `release`, `sessionId?`, `userId?` (set null on user delete), `createdAt`; indexes on `(kind, createdAt)` and `(kind, route, createdAt)`. `page_view` was added so the pages table can show views.
- `crash_reports`: `id`, `source` (`client`, `server`), `kind`, `fingerprint`, `message`, `stack`, `componentStack?`, `route`, `method?`, `status?`, `userAgent?`, `release`, `sessionId?`, `userId?` (set null), `context` (JSON: breadcrumbs, viewport), `resolvedAt?`, `createdAt`; indexes on `(fingerprint, createdAt)` and `(createdAt)`.

Column names are camelCase, as in every other table of this schema (tables are mapped to snake_case, columns are not).

Expected volume for one active user: a few thousand samples a day, pruned at 30 days.

React Query keys `['diagnostics', 'access']`, `['diagnostics', 'performance', range, metric]`, `['diagnostics', 'crashes', filters]`, `['diagnostics', 'crash', id]`. No Zustand change.

## UI/UX and motion

Tiles count up with `AnimatedNumber` and enter with `StaggerGroup`; crash groups enter with `StaggerList`; the crash detail opens with `Collapse`; switching tab or range fades the new content in. Everything goes through `src/components/motion/`, so reduced motion removes it. Rating uses colour plus a word (Good / Needs improvement / Poor), never colour alone. Stack traces are monospaced, scroll horizontally, and are selectable.

## Test-id strategy and accessibility

- `diagnostics-page`, `diagnostics-card`, `diagnostics-tab-performance`, `diagnostics-tab-crashes`, `diagnostics-range-${range}`
- `vital-tile-${metric}`, `perf-page-row-${route}`, `perf-api-row-${method}-${route}`, `perf-trend`, `diagnostics-performance-empty`
- `crash-group-${fingerprint}`, `crash-group-toggle-${fingerprint}`, `crash-group-resolve-${fingerprint}`, `crash-detail`, `crash-stack`, `crash-copy`, `crash-download`, `crashes-download-all`, `crashes-clear`, `crashes-filter-source`, `crashes-filter-state`, `diagnostics-crashes-empty`, `diagnostics-forbidden`
- `global-error`, `auth-error` on the new error screens
- Tabs use `role="tablist"` with arrow-key movement; tables are real tables with header cells; the trend chart is a focusable group read with the arrow keys and is followed by the same numbers as a table for screen readers. Each vital tile is a button (`aria-pressed`) that picks the metric the trend shows. Tests find these boundaries by test id.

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
- Integration (`tests/integration/platform/`): `diagnostics-ingest-route.test.ts` (accepts a valid batch signed in and signed out, refuses a cross-site origin, an oversized batch, and a malformed body; truncates long fields), `diagnostics-performance-route.test.ts` and `diagnostics-crashes-route.test.ts` (shape, filters, grouping, resolve and reopen, export, clear, `403` for a non-administrator, `401` signed out), `with-auth-timing.test.ts` (a wrapped handler is timed with its route pattern and status, and its response is unchanged, including when recording fails), `cron-daily-diagnostics.test.ts` (old diagnostics are pruned).
- Component (`tests/component/platform/`): `diagnostics-performance.test.tsx` (tiles with ratings, tables, range switch, empty state), `diagnostics-crashes.test.tsx` (groups, filter, open detail, copy, download, resolve with rollback, clear through confirm, empty state), `dashboard-error.test.tsx` (the dashboard, sign-in, and root error screens report the crash and still offer Try again), `diagnostics-card.test.tsx` (the Settings card for an administrator, nothing for anyone else), `diagnostics-reporter.test.tsx` (collection starts before the first page is noted, vitals are passed on, and it stops on unmount).

## As built

Decisions taken during implementation that the sections above did not fix in advance. Lines above that differed from the build have been corrected in place; this is the list of what was added.

- **Access check for the Settings link.** `GET /api/diagnostics/access` answers `{ admin, openCrashGroups? }` with `200` for any signed-in account, so Settings can decide whether to show the card without provoking a `403`. Every other diagnostics route goes through `withAdmin` (`401` signed out, `403` for any other account).
- **Release.** Stamped on the server from Cloud Run's `K_REVISION`, or `dev` anywhere else. The browser never supplies it.
- **Periods.** `24h` is the current hour and the 23 before it, in hourly buckets; `7d` and `30d` are whole calendar days ending today. Hours and days are the viewer's, in their saved timezone. The comparison period is the one of equal length just before. With 30 days of sample retention, the 30-day view has nothing earlier to compare with.
- **Release markers.** A marker is drawn where a release is first seen inside the period. The oldest release on record has nothing before it and gets none, so a deployment with one release shows no markers.
- **Error rate.** The share of calls answered `5xx`, plus, as the browser saw it, calls that got no answer at all. `4xx` answers are not errors. Calls and the error rate come from the server's count when the server times that route, and from the browser's otherwise.
- **Ordering.** Pages by LCP, slowest first, unmeasured pages last. API routes by the worse of the server and browser 95th percentiles. Both tables stop at 50 rows.
- **Crash groups.** A group shows its latest report's message, place, and release, counts reports and sessions inside the period, and gives first seen across everything stored. The list defaults to open groups.
- **Fingerprint.** Error type, the message with numbers and ids masked, and the top stack frame without origin, query, build hash, line, or column. A 16-character FNV-1a value, for grouping only.
- **Browser collection limits.** Batches every 15 seconds, at 50 queued events, and when the tab is hidden; a crash is sent at once together with anything queued. At most 20 crashes per page load, one report per error object, and a batch that cannot be sent is dropped.
- **Ingest limits.** Same-origin posts only; a 64 KB body, 100 events, and 5 crashes per batch; 60 batches a minute per client, counted in memory. Messages are cut to 500 characters, stacks to 8,000, component stacks to 4,000, and breadcrumbs to the last 20. Paths are reduced to patterns again on the server, including those inside breadcrumbs.
- **Server collection.** Handler timings are buffered and written at 50 samples or after five seconds. A crash is written at once, and one error object is recorded once even when both `onRequestError` and the `console.error` hook see it. Next.js's own redirect and not-found signals are not crashes. MCP tool calls run the same handlers in-process, so they are timed too.
- **Export.** `GET /api/diagnostics/crashes/export?range=` downloads the period; `?fingerprint=` downloads one group. Both stop at 5,000 reports and say so with `truncated`.
- **Dynamic route.** `crashes/[id]/route.ts` reads the id from the path, as the app's other wrapped dynamic routes do; Next's route type check rejects a typed context on a wrapped handler, which the production build caught.
- **Colour.** Ratings and crash state are always an icon and a word. The trend line uses the app's primary blue, the series colour T38 validated for both themes.

## Administrators in production

Added on 2026-12-28, after the rest was built, on the owner's instruction to make three of their accounts administrators. Proposed to the owner, approved the same day ("Else all approved"), and then implemented.

- **Problem.** `scripts/deploy.sh` replaces every environment variable on each deploy (`--set-env-vars`) with a fixed list that does not include `ADMIN_EMAILS`. So the variable cannot be set in production today: a value set by hand on the Cloud Run service is removed by the next deploy, and the first-account rule applies again.
- **Change.** The script passes `ADMIN_EMAILS` from the deploying machine's environment (it already loads `.env`) to Cloud Run. The value is a comma-separated list and `--set-env-vars` also splits on commas, so the flag moves to gcloud's alternate-delimiter form (`^|^` before the list, `|` between the variables), as `gcloud topic escaping` describes. With the variable empty or unset, behaviour is as before: the first account is the administrator.
- **Where the addresses live.** In the owner's untracked `.env`, never in the repository. `.env.example` keeps an empty value.
- **Effect.** Once the list is set, only the listed accounts are administrators; the first-account rule no longer applies.
- **Files.** `scripts/deploy.sh` (changed); `tests/unit/platform/cloud-build-config.test.ts` (one test added, failing first: the deploy passes `ADMIN_EMAILS`, and the environment flag is split on `|` with no comma-separated pairs); `README.md` (one sentence in the site diagnostics section).
- **Checked locally.** The test, and the script's own expansion of the flag with the owner's `.env` loaded: five variables, `ADMIN_EMAILS` holding three addresses.
- **Not checked until a deploy runs:** that Cloud Run receives the list intact.

## Rollout and verification

Checked on 2026-12-28:

- 16 new test files, 110 tests, written first and seen to fail; full suite 138 files / 557 tests green; `tsc --noEmit` clean; `next lint` with only the five warnings that predate this work; `next build` succeeds.
- A local end-to-end run against a throwaway Postgres database with every migration applied from scratch: 164 checks, all passing. It covers the percentile SQL (LCP of 1, 2, 3, and 4 seconds gives a 75th percentile of 3.25 seconds), hourly and daily buckets, page and route patterns, server handler timing, the ingest route's refusals, grouping, resolve and reopen, both exports, clear all, a real server error captured through the `console.error` hook with its stack, and `403` on every route for a second account.
- A browser pass on `/settings/diagnostics` in light and dark themes with real Core Web Vitals, a real uncaught error, and a real unhandled promise rejection, each of which appeared as a crash group with its breadcrumbs.

Not checked: Cloud Run itself. Release names, release markers, and the behaviour of buffered samples when an instance is paused have only run locally, where the release is always `dev`.

After deploy the page starts filling on the first visit; nothing needs configuring. The migration `20261228120000_add_site_diagnostics` only adds two tables.
