# T38 — AI assistants settings page: connection status and usage analytics

**Module:** ai · **Date:** 2026-12-28 · **Branch:** `feature/ai-mcp-server` (the T35 branch, by owner ruling) · **Ledger:** [docs/tasks/ai.md](../../tasks/ai.md) · **Type:** feature

## Context and problem

After [T35](./mcp-server.md) the Settings page lists connected assistants with "connected on" and "last used", and nothing else. The owner wants to see that a connection is established and what it is doing: how often each assistant calls NoBrainy, which tools it uses, how many calls fail, and how fast they are. Today no tool call is recorded anywhere, so none of that can be shown.

## Predecessors

- [docs/plans/ai/mcp-server.md](./mcp-server.md) (T35). Deltas:
  - Every tool call is recorded (new table) from the one place all calls pass through, `runTool` in `src/lib/mcp/server.ts`.
  - The "AI assistants" section moves from the main Settings page to its own page, `/settings/assistants`. The main Settings page keeps a short card with the number of connected apps and a link to the new page.
  - The connections list gains a status for each app and also shows apps disconnected in the last 30 days, marked as such.
- [docs/plans/ai/mcp-expense-tools.md](./mcp-expense-tools.md) (T37): its tools are recorded like any other. Not changed.

## Design

### Recording

One row per tool call: the user, the connection, the tool name, whether it succeeded, the kind of failure if not (`validation`, `refused` for a tool error the assistant can correct, `scope`, `internal`), the duration in milliseconds, and the time. **Arguments and results are never stored**, so no task, note, or expense content ends up in this table.

The row is written after the tool has produced its result, and a failure to write it is logged and swallowed: analytics must never make a tool call fail or wait. Rows older than 90 days are pruned when new ones are written (at most once an hour) so no new scheduled job is needed.

### Status of a connection

- **Active**: used in the last 5 minutes.
- **Connected**: usable (not revoked, holds an unexpired token).
- **Never used**: connected, no call yet.
- **Disconnected**: revoked by the owner, or its tokens have lapsed. Shown for 30 days, without a Disconnect button.

### API

`GET /api/settings/mcp-usage?days=7|30|90` (default 30), for the signed-in user only:

- `totals`: calls, failures, success rate, median and 95th-percentile duration, and the same numbers for the previous period of equal length for comparison.
- `byDay`: calls and failures per day, one entry per day in the range including empty days, keyed by date in the user's timezone through `src/lib/dates`.
- `byTool`: calls, failures, and median duration per tool, most used first.
- `byConnection`: calls, failures, and last call per connection.
- `recent`: the last 50 calls (time, connection name, tool, outcome, duration).

`GET /api/settings/mcp-connections` (changed) adds `status`, `revokedAt`, and `calls30d` to each connection and includes recently disconnected ones.

### Page: `/settings/assistants`

1. **Connect**: the connector address, copy button, and how-to from T35, unchanged.
2. **Connections**: one card per app with a status pill (a small pulsing dot when Active), read or read-and-write, connected on, last used, calls in the last 30 days, and Disconnect.
3. **Usage**, with a 7 / 30 / 90 day switch:
   - Four tiles: calls, success rate, median response time, 95th-percentile response time, each with its change against the previous period.
   - Calls per day as a bar chart, failures stacked in a second colour.
   - Tools ranked by use, as horizontal bars with the failure share marked.
   - Recent activity: the last 50 calls, filterable by connection.
4. An empty state when nothing has been called yet, pointing at the Connect steps.

Charts reuse the app's own chart components in `src/components/analytics/` (`BarChart`, `HorizontalBar`, `StatCard`), so they match the Analytics page in both themes. The page refreshes itself every 30 seconds while it is open and visible.

## Scope and affected files

New unless marked.

- `prisma/schema.prisma` (changed), migration `add_mcp_tool_calls`
- `src/lib/mcp/usage.ts` (record, prune, and the pure aggregation helpers), `src/lib/mcp/server.ts` (changed: `runTool` records each call)
- `src/app/api/settings/mcp-usage/route.ts`, `src/app/api/settings/mcp-connections/route.ts` (changed)
- `src/lib/types/mcp.ts` (changed), `src/hooks/use-mcp-usage.ts`, `src/hooks/use-mcp-connections.ts` (changed)
- `src/app/(dashboard)/settings/assistants/page.tsx`
- `src/components/ai/mcp-connections.tsx` (changed: status pill, disconnected apps, call counts), `src/components/ai/mcp-usage.tsx`, `src/components/ai/mcp-usage-activity.tsx`, `src/components/ai/assistants-card.tsx` (the link card on the main Settings page)
- `src/app/(dashboard)/settings/page.tsx` (changed: card in place of the full section), `src/lib/nav/items.ts` (changed: page title for `/settings/assistants`)
- `docs/tasks/ai.md`, `docs/test-plans/ai.md` (appended)

## Dependencies

No new packages; `recharts` is already installed and wrapped by the existing chart components. Depends on T35. Independent of T37 apart from sharing `src/lib/mcp/server.ts`.

## Data model and state

Additive migration, one table `mcp_tool_calls`: `id`, `user_id` (cascade), `grant_id` (cascade), `tool`, `ok`, `error_kind?`, `duration_ms`, `created_at`; indexes on `(user_id, created_at)` and `(grant_id, created_at)`.

React Query keys `['settings', 'mcp-usage', days]` and the existing `['settings', 'mcp-connections']`. No Zustand change.

## UI/UX and motion

Tiles count up with `AnimatedNumber`; sections enter with `FadeIn` and `StaggerGroup`; switching the range cross-fades the charts; the Active dot pulses. All through `src/components/motion/`, so reduced motion shows static numbers, no pulse, and no transitions.

## Test-id strategy and accessibility

- `assistants-page`, `assistants-card` (the link card on Settings), `mcp-connection-status-${grant.id}`
- `mcp-usage`, `mcp-usage-range-${days}`, `mcp-usage-tile-calls`, `mcp-usage-tile-success`, `mcp-usage-tile-median`, `mcp-usage-tile-p95`, `mcp-usage-by-day`, `mcp-usage-tool-${tool}`, `mcp-usage-activity`, `mcp-usage-activity-row-${call.id}`, `mcp-usage-empty`
- The range switch is a labelled radio group. Each chart has a text summary for screen readers and the same numbers are available in the tiles and the activity table, so nothing is conveyed by colour alone. The status pill carries its status as text.

## Risks and open questions

- **Write on every tool call.** One small insert after the response is ready, never awaited by the caller's result path. Assistants make tens of calls a day, not thousands.
- **Privacy.** Tool names, outcomes, and timings only. No arguments, no results, no error text from user content.
- **Percentiles** are computed in Postgres (`percentile_cont`), which is exact and cheap at this volume.
- **Moving the section** changes where T35's UI lives before T35 has shipped; both land together, so no user sees the interim state.

## Rulings

Approved by the owner on 2026-12-28 ("All four") and recorded in [docs/tasks/ai.md](../../tasks/ai.md), with the plan's recommendations:

1. Usage is recorded without arguments or results, rather than keeping a full transcript of what each assistant did.
2. The section moves to its own page, `/settings/assistants`, with a link card left on Settings.
3. Usage history is kept for 90 days.
4. The work lands on the T35 branch ("Same branch as T35").

## Out of scope

Per-call argument history; alerts or notifications on failures; rate limiting; usage export; sign-in (OAuth) event history beyond connected and disconnected dates.

## Test plan

[docs/test-plans/ai.md](../../test-plans/ai.md) §T38, written before the tests. Failing first:

- Unit (`tests/unit/ai/mcp-usage.test.ts`): per-day series fills empty days and follows the user's timezone; success rate and period comparison; error kinds are classified; status from last use, revocation, and token expiry.
- Integration (`tests/integration/ai/`): `mcp-usage-recording.test.ts` (a successful call, a refused call, an invalid-input call, and a scope refusal each record one row with the right outcome and no arguments; a failing insert does not fail the tool call), `mcp-usage-route.test.ts` (totals, by day, by tool, by connection, recent; only the signed-in user's rows; `401` when signed out; bad `days` refused), `mcp-connections-route.test.ts` (extended: status and recently disconnected apps).
- Component (`tests/component/ai/`): `mcp-usage.test.tsx` (tiles, range switch refetches, tool bars, activity rows and filter, empty state), `mcp-connections.test.tsx` (extended: status pill, disconnected app has no Disconnect button), `assistants-card.test.tsx` (count and link).

## Rollout and verification

Local run: connect with the MCP SDK client, make a mix of successful and failing calls, and check the page in a browser. No deploy configuration; the existing migration job applies the migration.
