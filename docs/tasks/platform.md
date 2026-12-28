# platform — task ledger

Append-only ledger for the `platform` module (shell, design system, motion, dates, governance). See `CLAUDE.md` §2 and §2a. Never edit or delete an existing entry; add a successor entry instead.

## Owner rulings

### 2026-10-16 — Uninterrupted build batch (T01–T12)

The owner instructed in conversation on 2026-10-16: "Can you build this, without stopping. I want to test and use the final product. Make decisions wherever necessary for me, for my well being and growth." The owner also asked that TDD be used, that all tasks and plans be registered, and that this repository adopt the workflow in `CLAUDE.md`.

Ruling recorded for the batch T01–T12 only:

- **Plan approval** is pre-approved by the owner for every plan registered in this batch. Each plan still records its decisions, open questions, and the ruling applied to each.
- **Dependency changes** are pre-approved for this batch. Each dependency change lands in its own commit.
- **Branching**: all batch tasks land on one integration branch, `feature/platform-daily-loop-overhaul`, as one commit series per task, with one PR at the end. Merge remains gated on owner review.
- **Push and PR creation** are authorized once the batch is complete. No merge.
- Any task outside this batch returns to the strict per-task approval flow in `CLAUDE.md` §7.

### 2026-10-16 — Acceptance-testing defects

While testing the batch the owner reported browser console errors ("These errors are coming."). Defects found in the batch's own unlanded work are treated as pre-approved bug-fix tasks on the same branch, registered and planned like any other task. This extends the batch ruling to T13 and to further defects the owner reports before the branch lands; it does not cover new features.


### 2026-10-16 — Adoption package approved

The owner approved the review and adoption package in `docs/plans/product/acceptance-branch-adoption.md` with the conversation message "Go". That approves tasks T14–T22 (Tier 1 and Tier 2) to be planned, registered, tested, and implemented in dependency order on the stacked branch `feature/product-adoption-wave-2` (base: `feature/platform-daily-loop-overhaul`). Dependency changes, if any, are pre-approved and land in their own commits. Push and a stacked PR are authorized at the end of the batch; merge stays the owner's call. Ideas and pure logic ported from `test/product-final-acceptance` are credited in each plan.

### 2026-10-17 — End-to-end sweep defects

After the browser end-to-end sweep (report in gitignored `evidences/e2e/full/REPORT.md`) listed thirteen defects, the owner instructed in conversation: "push the current changes and fix all in same branch." Ruling recorded: every defect in that list is a pre-approved bug-fix task (T24–T32), planned, registered, tested first, and committed as one commit per task on the integration branch `feature/product-adoption-wave-2`. Push is authorized; merge stays the owner's call. Defects outside that list return to the strict per-task approval flow.

### 2026-10-17 — Merge and deploy

The owner instructed in conversation: "Cann you merge this in main and deploy it on GCP. DO we need to install any thing new, I think GCP CLI we might have to. You can install and deploy." Ruling recorded: PR #6 and PR #7 were merged into `main` on the owner's instruction without a separate code review; installing the Google Cloud CLI on the owner's machine is authorized; T34 (building the deploy images with Cloud Build) is pre-approved, may be merged, and the production redeploy with migrations is authorized.

### 2026-12-28 — Site diagnostics approved

The owner asked in conversation for "a performance analytics of the whole website and crash reports dumps in a separate settings page", then approved the plan for T39 with the batch answer "All four". Rulings recorded: the diagnostics page is for the administrator only ("Administrator only": the emails in `ADMIN_EMAILS`, or the first account created when that is not set); diagnostics are stored in the app's own database; and the task lands on `feature/ai-mcp-server` with T35, T37, and T38 ("Same branch as T35") as its own commit series with its own plan and failing-first tests. The full exchange is in [docs/tasks/ai.md](./ai.md). Push, PR, merge, and deploy are not covered.

Later on 2026-12-28 the owner asked for three of their accounts to be administrators. `scripts/deploy.sh` could not pass `ADMIN_EMAILS` to Cloud Run, so a change to it was proposed in the T39 plan and approved ("Else all approved"). The addresses themselves live in the owner's untracked `.env`. Push and a pull request were approved in the same answer; merge and deploy are not covered.

## Tasks

| ID  | Task                                                                     | Date       | Branch                               | Plan                                                     | Status                                                                                                                                                                                                                                                             |
| --- | ------------------------------------------------------------------------ | ---------- | ------------------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T01 | Governance, test layout, formatting gates                                | 2026-10-16 | feature/platform-daily-loop-overhaul | [plan](../plans/platform/governance-and-test-layout.md)  | done — 4 files / 19 tests green, typecheck clean, lint at 5 pre-existing warnings                                                                                                                                                                                  |
| T02 | Motion system and design system v2                                       | 2026-10-16 | feature/platform-daily-loop-overhaul | [plan](../plans/platform/motion-and-design-system-v2.md) | done — 10 files / 33 tests green, typecheck clean, dev server renders all dashboard routes                                                                                                                                                                         |
| T03 | User-timezone day boundaries                                             | 2026-10-16 | feature/platform-daily-loop-overhaul | [plan](../plans/platform/user-timezone-dates.md)         | done — 13 files / 48 tests green; tests pinned to TZ=UTC; planner, reviews, notifications, AI routes use user zone                                                                                                                                                 |
| T13 | Bug fix: head hydration failure, missing favicon, client-state hydration | 2026-10-16 | feature/platform-daily-loop-overhaul | [plan](../plans/platform/hydration-head-and-favicon.md)  | fixed — root cause: an empty GA id rendered a stray text node inside the manual head, so every page failed hydration; GA moved to a null-safe component in body, favicon.ico added, localStorage-backed stores now hydrate after mount; 43 files / 141 tests green |
| T21 | Core backup export / import, personal setup defaults, reminder quiet hours | 2026-10-16 | feature/product-adoption-wave-2 | [plan](../plans/platform/backup-setup-quiet-hours.md) | done — 71 files / 224 tests green; migration add_core_import_receipts; versioned export, preview, additive import with receipts; personal defaults seed new plans; quiet hours and reminder time honoured by nudges |
| T22 | Workspace states, typography pass, Work / Personal context filter | 2026-10-16 | feature/product-adoption-wave-2 | [plan](../plans/platform/workspace-states-and-context.md) | done — 74 files / 228 tests green; PageHeader / Loading / Error / Empty primitives with eyebrow and display title; Work / Personal context switch persisted and applied to tasks, projects, Today |
| T29 | Bug fix: dark mode hydrates after mount; one app icon | 2026-10-17 | feature/product-adoption-wave-2 | [plan](../plans/platform/dark-mode-hydration-and-app-icon.md) | fixed — root cause: the dark-mode store read localStorage at module init, and public/icon.svg duplicated the metadata route. Store hydrates after mount behind a pre-paint script; metadata route removed; 91 files / 254 tests green |
| T34 | Deploy images built by Cloud Build when Docker is absent; pin pnpm 9 in the image | 2026-10-17 | feature/platform-cloud-build-deploy | [plan](../plans/platform/cloud-build-deploy.md) | done — cloudbuild.yaml builds app and migrator images; deploy.sh falls back to Cloud Build without Docker and keeps production at one warm instance; Dockerfile pins pnpm 9; 93 files / 260 tests green |
| T39 | Site diagnostics: performance analytics and crash reports on a Settings page | 2026-12-28 | feature/ai-mcp-server | [plan](../plans/platform/site-diagnostics.md) | Implemented 2026-12-28; not pushed. New page `/settings/diagnostics` (administrator only) with a Performance tab and a Crash reports tab, fed by collection in the browser and on the server into two new tables. 16 new test files, 110 tests, written first and now green; full suite 138 files / 557 tests green; typecheck clean, lint with no new warnings, production build succeeds. Local end-to-end run against a throwaway database: 164 checks passing, including the percentile SQL; browser pass in both themes. Not checked on Cloud Run. Added the same day on the owner's instruction: `scripts/deploy.sh` passes `ADMIN_EMAILS` to Cloud Run (one test, failing first); whether Cloud Run receives the list intact is not checked until a deploy runs. |

## Backlog (registered, not yet planned)

These are owner-visible next bets. They have no plan yet and must go through the full workflow before any code is written.

- Guided weekly review with AI theme detection across the week's reflections (module `reviews`).
- Learning Journeys module replacing the static pages under `public/secret/learning/` (new module `journeys`).
- Merge Bookmarks into Stash link messages (modules `bookmarks`, `stash`).

## Batch summary — 2026-10-16

All twelve registered tasks (T01–T12) landed on `feature/platform-daily-loop-overhaul` as one commit series per task, each with a plan, failing-first tests, and a ledger status line. Final gates on the branch: `pnpm typecheck` clean, `pnpm lint` at the five pre-existing warnings, `pnpm test` 40 files / 135 tests green, `pnpm build` succeeds for every route. Local verification used the dev server with the owner account: planner triage, review-to-plan intent handoff, home aggregate, focus sessions, nav badges, manifest, and the cron endpoint were exercised end to end over HTTP. Visual QA in a browser is the owner's step; no screenshots were requested.
