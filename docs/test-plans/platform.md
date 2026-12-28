# platform — test plan

Section-wise test plan for the `platform` module. Append new sections per task; never rewrite earlier ones.

## T01 — Governance, test layout, formatting gates

- Scope: unit. Relocated existing tests run green from `tests/unit/<module>/`; a smoke component test proves React Testing Library and jest-dom work under jsdom.
- Priority scenarios: `pnpm test` discovers only `tests/**`; `@/` alias resolves; `toBeInTheDocument` is available.
- Dependencies: `@testing-library/react`, `@testing-library/jest-dom`, `tests/setup.ts`.

## T02 — Motion system and design system v2

- Scope: unit + component.
- Unit: `use-toast` store supports multiple toasts, ids, max 3, dismiss by id; `show(message, type)` keeps the two-argument signature.
- Component: `Dialog` renders in a portal with `role="dialog"`, closes on Escape and backdrop click, calls `onConfirm`; `Toast` renders a `role="status"` region with `toast-${id}` items; `AnimatedNumber` renders the final value under reduced motion; `Card` applies the variant class; `MotionProvider` sets `reducedMotion="user"`.
- Dependencies: `framer-motion` (jsdom-safe), `matchMedia` mock in `tests/setup.ts`.

## T03 — User-timezone day boundaries

- Scope: unit + integration.
- Unit: `todayKey('Asia/Kolkata')` at 2026-10-16T23:00Z returns `2026-10-17`; `todayKey('UTC')` returns `2026-10-16`; `addDays`, `dayBoundsUtc`, `weekBounds` (Monday start), `isValidDateKey`, `userTimezone` fallback to `Asia/Kolkata` for `UTC`/empty.
- Integration: planner today route called with a user in `Asia/Kolkata` at 23:30Z creates the plan for the next local day (mocked Prisma); timezone PATCH rejects an invalid zone with 400.

## T13 — Head hydration failure, favicon, client-state hydration (bug fix)

- Scope: unit + component (regression tests written first, failing).
- Component: `GoogleAnalytics` renders no DOM for `""` or `undefined` and renders scripts for a real id.
- Unit: `src/app/layout.tsx` contains no manual `<head>` element; `public/favicon.ico` exists and starts with the ICO header bytes `00 00 01 00`; the UI store and focus store start from server defaults even when `localStorage` holds values, and `hydrate()` loads them.

## T21 — Backup, personal setup, quiet hours

- Unit: the export schema omits credentials and API keys and carries a version; `planImport` rejects unknown versions, oversized payloads, and dangling references, and remaps ids additively; quiet hours suppress nudges inside the window using the user's zone.
- Integration: `POST /api/data/import` without `confirm` writes nothing; a repeated `clientRequestId` returns the earlier receipt.

## T22 — Workspace states and context

- Component: `PageHeader`, `LoadingState`, `ErrorState`, `EmptyState` render their roles and actions; the top-bar context select stores the choice and the task list filters by it while keeping unclassified tasks.

## T29 — Dark-mode hydration and app icon (bug fix)

- Scope: unit (regression tests written first, failing).
- Unit: the dark-mode store starts light even when `localStorage` holds `dark`, and `hydrate()` loads it and sets the `dark` class; `src/app/icon.svg` does not exist while `public/icon.svg` does and the root metadata lists it; the root layout applies the saved mode before paint.

## T34 — Cloud Build deploy images (deployment config)

- Scope: unit (regression tests written first, failing).
- Unit: `cloudbuild.yaml` builds the app image and the `migrator` target and pushes both tags; `.gcloudignore` includes `.gitignore` and excludes `evidences/`; the Dockerfile pins pnpm 9; `scripts/deploy.sh` falls back to `gcloud builds submit` when Docker is missing.

## T39 — Site diagnostics: performance analytics and crash reports

Plan: [docs/plans/platform/site-diagnostics.md](../plans/platform/site-diagnostics.md). Tests are written first and fail before the implementation exists.

- Scope: unit, integration, and component, plus a local end-to-end run against a real database for the percentile queries.
- Unit (`tests/unit/platform/`): `diagnostics-routes.test.ts` (ids, dates, and query strings reduced to patterns); `diagnostics-fingerprint.test.ts` (the same error groups together, a different top frame does not, line and column numbers do not split a group); `diagnostics-thresholds.test.ts` (Web Vitals ratings at their boundaries); `diagnostics-admin.test.ts` (the `ADMIN_EMAILS` list, case-insensitive, and the first-account fallback when it is unset); `diagnostics-client.test.ts` (batching, an immediate send for a crash, the breadcrumb cap, and no send loop when the beacon fails); `diagnostics-server.test.ts` (buffering and flushing; the `console.error` hook records only when handed an `Error`, always calls the original, and never recurses).
- Integration (`tests/integration/platform/`): `diagnostics-ingest-route.test.ts` (accepts a valid batch signed in and signed out, refuses a cross-site origin, an oversized batch, and a malformed body, and truncates long fields); `diagnostics-performance-route.test.ts` and `diagnostics-crashes-route.test.ts` (shape, filters, grouping, resolve, export, clear, `403` for a non-administrator, `401` signed out); `with-auth-timing.test.ts` (a wrapped handler is timed with its route pattern and status, and its response is unchanged, including when recording fails); `cron-daily-diagnostics.test.ts` (old diagnostics are pruned by the daily job).
- Component (`tests/component/platform/`): `diagnostics-performance.test.tsx` (tiles with ratings, tables, range switch, empty state); `diagnostics-crashes.test.tsx` (groups, filters, open detail, copy, download, resolve with rollback, clear through the confirm dialog, empty state); `dashboard-error.test.tsx` (the error screen reports the crash and still offers Try again).
- Dependencies: mocked `@/lib/prisma` and `@/lib/auth/options`; no test database. The percentile SQL is exercised only in the local end-to-end run.
- Added while building: `diagnostics-card.test.tsx` (the Settings card links the administrator to the page with the number of open crash groups, and renders nothing for any other account or when access cannot be checked); `diagnostics-reporter.test.tsx` (collection starts before the first page is noted, each page is noted once, Core Web Vitals are passed on, collection stops on unmount); `dashboard-error.test.tsx` also covers the new sign-in and root error screens; the crash route tests also cover the access route, reopening, and the per-group dump.
- Results (2026-12-28): 16 new test files, 110 tests, all failing before the implementation and green after. Full suite 138 files / 557 tests green. `tsc --noEmit` clean; `next lint` with only the five warnings that predate this work; `next build` succeeds.
- Local end-to-end run (2026-12-28, throwaway Postgres database, every migration applied from scratch, SDK client and a cookie session against `next dev`): 164 checks, all passing. For T39 it checks the real percentile SQL (four LCP samples of 1, 2, 3, and 4 seconds give 3,250 ms; CLS keeps three decimals), hourly buckets for 24 hours and daily buckets for 7 and 30 days, pages and routes stored as patterns, server handler timing next to browser timing, the error rate, every ingest refusal, grouping by fingerprint, resolve, staying resolved on the same release, reopen, the period export and the group dump, clear all, a server error captured through the `console.error` hook with its stack, and `403` on every route for a second account. The same run covers T37's eight expense tools and T38's usage SQL (see [docs/test-plans/ai.md](./ai.md)).
- Browser pass (2026-12-28): `/settings/diagnostics` in light and dark themes with real Core Web Vitals, a real uncaught error, and a real unhandled promise rejection; both crashes appeared as groups with breadcrumbs. The trend chart was read with the arrow keys.
- Not covered: behaviour on Cloud Run (release names and markers, samples buffered when an instance is paused). Locally the release is always `dev`.
- Administrators in production (added 2026-12-28): one test added to `tests/unit/platform/cloud-build-config.test.ts`, failing first, that `scripts/deploy.sh` passes `ADMIN_EMAILS` to Cloud Run and splits its environment list on `|`, so the comma-separated addresses arrive whole. Not covered until a deploy runs: that Cloud Run receives them intact.
