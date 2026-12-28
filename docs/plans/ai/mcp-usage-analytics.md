# T38 — AI assistants settings page: connection status and usage analytics

**Module:** ai · **Date:** 2026-12-28 · **Branch:** `feature/ai-mcp-server` (the T35 branch, by owner ruling) · **Ledger:** [docs/tasks/ai.md](../../tasks/ai.md) · **Type:** feature

## Context and problem

After [T35](./mcp-server.md) the Settings page lists connected assistants with "connected on" and "last used", and nothing else. The owner wants to see that a connection is established and what it is doing: how often each assistant calls NoBrainy, which tools it uses, how many calls fail, and how fast they are. Today no tool call is recorded anywhere, so none of that can be shown.

## Predecessors

- [docs/plans/ai/mcp-server.md](./mcp-server.md) (T35). Deltas:
  - Every tool call is recorded (new table). A call that reaches its tool reports its outcome from `runTool` in `src/lib/mcp/server.ts`; the endpoint (`src/app/api/mcp/route.ts`) adds the calls that never reach a tool (input the MCP library rejects, a write refused to a read-only connection, a tool name that does not exist) and writes the records.
  - `ToolError` (`src/lib/mcp/call-route.ts`) gains an `internal` flag, set when a route answered with a server error, so such a failure is recorded as NoBrainy's own and not as a request the tool turned down.
  - Disconnecting an app no longer removes its row: the row stays, marked Disconnected, for 30 days. T35's tests for the row leaving the list are updated to this behaviour.
  - The "AI assistants" section moves from the main Settings page to its own page, `/settings/assistants`. The main Settings page keeps a short card with the number of connected apps and a link to the new page.
  - The connections list gains a status for each app and also shows apps disconnected in the last 30 days, marked as such.
- [docs/plans/ai/mcp-expense-tools.md](./mcp-expense-tools.md) (T37): its tools are recorded like any other. Not changed.

## Design

### Recording

One row per tool call: the user, the connection, the tool name, whether it succeeded, the kind of failure if not (`validation`, `refused` for a tool error the assistant can correct, `scope`, `internal`), the duration in milliseconds, and the time. **Arguments and results are never stored**, so no task, note, or expense content ends up in this table.

The rows for a request are written in one insert after its tools have produced their results and before the response is sent. A failure to write them is logged and swallowed: analytics must never make a tool call fail. The insert is awaited, not left running after the response, because Cloud Run stops giving the instance CPU once a response is sent, so a write left behind could be delayed until the next request or lost. Rows older than 90 days are pruned when new ones are written (at most once an hour) so no new scheduled job is needed.

A tool name NoBrainy does not offer is recorded as `unknown`, so text chosen by the caller is never stored.

### Status of a connection

- **Active**: used in the last 5 minutes.
- **Connected**: usable (not revoked, holds an unexpired token).
- **Never used**: connected, no call yet.
- **Disconnected**: revoked by the owner, or its tokens have lapsed (shown as "Sign-in expired"). Shown for 30 days after it stopped being usable, without a Disconnect button, after the usable connections.

### API

`GET /api/settings/mcp-usage?days=7|30|90` (default 30), for the signed-in user only:

- `totals`: calls, failures, success rate, median and 95th-percentile duration; `previous`, the same numbers for the previous period of equal length; and `change`, the difference between them (a percentage, or percentage points for the success rate).
- `byDay`: calls and failures per day, one entry per day in the range including empty days, keyed by date in the user's timezone through `src/lib/dates`.
- `byTool`: calls, failures, and median duration per tool, most used first.
- `byConnection`: calls, failures, and last call per connection.
- `recent`: the last 50 calls in the period (time, connection name, tool, outcome, duration).

`GET /api/settings/mcp-connections` (changed) adds `status`, `revokedAt`, `disconnectedAt`, and `calls30d` to each connection and includes recently disconnected ones.

### Page: `/settings/assistants`

1. **Connect**: the connector address, copy button, and how-to from T35, unchanged.
2. **Connections**: one card per app with a status pill (a small pulsing dot when Active), read or read-and-write, connected on, last used, calls in the last 30 days, and Disconnect.
3. **Usage**, with a 7 / 30 / 90 day switch:
   - Four tiles: calls, success rate, median response time, 95th-percentile response time, each with its change against the previous period.
   - Calls per day as a bar chart, failures stacked in a second colour.
   - Tools ranked by use, as horizontal bars with the failure share marked.
   - Recent activity: the last 50 calls, filterable by connection.
4. An empty state when nothing has been called yet, pointing at the Connect steps.

The tiles and charts are built for this page in `src/components/ai/mcp-usage.tsx`, on the same colour tokens as the Analytics page (`bg-primary` for calls). The shared `BarChart`, `HorizontalBar`, and `StatCard` in `src/components/analytics/` are not reused: they cannot stack failures as a second series, show a change whose good direction is down, be read from the keyboard, or carry test ids, and changing shared Analytics components is outside this task. The two series colours were checked for colour-vision separation and contrast on the light and dark card surfaces. The page refreshes itself every 30 seconds while it is open and visible.

## Scope and affected files

New unless marked.

- `prisma/schema.prisma` (changed), migration `add_mcp_tool_calls`
- `src/lib/mcp/usage.ts` (record, prune, and the pure aggregation helpers), `src/lib/mcp/server.ts` (changed: `runTool` reports each outcome), `src/app/api/mcp/route.ts` (changed: writes the records), `src/lib/mcp/registry.ts` (changed: the set of tool names), `src/lib/mcp/call-route.ts` (changed: `ToolError.internal`)
- `src/app/api/settings/mcp-usage/route.ts`, `src/app/api/settings/mcp-connections/route.ts` (changed)
- `src/lib/types/mcp.ts` (changed), `src/hooks/use-mcp-usage.ts`, `src/hooks/use-mcp-connections.ts` (changed)
- `src/app/(dashboard)/settings/assistants/page.tsx`
- `src/components/ai/mcp-connections.tsx` (changed: status pill, disconnected apps, call counts), `src/components/ai/mcp-usage.tsx`, `src/components/ai/mcp-usage-activity.tsx`, `src/components/ai/mcp-usage-format.ts`, `src/components/ai/assistants-card.tsx` (the link card on the main Settings page)
- `src/app/(dashboard)/settings/page.tsx` (changed: card in place of the full section), `src/lib/nav/items.ts` (changed: page title for `/settings/assistants`)
- `docs/tasks/ai.md`, `docs/test-plans/ai.md` (appended)

## Dependencies

No new packages. Depends on T35. Independent of T37 apart from sharing `src/lib/mcp/server.ts`.

## Data model and state

Additive migration, one table `mcp_tool_calls`, with camelCase columns like every other table: `id`, `userId` (cascade), `grantId` (cascade), `tool`, `ok`, `errorKind?`, `durationMs`, `createdAt`; indexes on `(userId, createdAt)` and `(grantId, createdAt)`.

React Query keys `['settings', 'mcp-usage', days]` and the existing `['settings', 'mcp-connections']`. No Zustand change.

## UI/UX and motion

Tiles count up with `AnimatedNumber`; sections enter with `FadeIn` and `StaggerGroup`; switching the range dims the old numbers and fades the new ones in; the Active dot pulses. The pulse is rendered only when `usePrefersReducedMotion()` from `src/components/motion/` is false, so reduced motion shows static numbers and no pulse.

## Test-id strategy and accessibility

- `assistants-page`, `assistants-card` (the link card on Settings), `mcp-connection-status-${grant.id}`
- `mcp-usage`, `mcp-usage-range-${days}`, `mcp-usage-tile-calls`, `mcp-usage-tile-success`, `mcp-usage-tile-median`, `mcp-usage-tile-p95`, `mcp-usage-by-day`, `mcp-usage-by-day-tooltip`, `mcp-usage-tool-${tool}`, `mcp-usage-activity`, `mcp-usage-activity-filter`, `mcp-usage-activity-row-${call.id}`, `mcp-usage-empty`
- The range switch is a labelled radio group. The calls-per-day chart carries a legend, can be read day by day with the arrow keys, and has the same numbers in a table for screen readers; each tool bar has its numbers beside it; every outcome has an icon and a word. Nothing is conveyed by colour alone. The status pill carries its status as text.

## Risks and open questions

- **Write on every tool call.** One small insert per request, awaited before the response (see Recording). Assistants make tens of calls a day, not thousands.
- **Privacy.** Tool names, outcomes, and timings only. No arguments, no results, no error text from user content.
- **Percentiles** are computed in Postgres (`percentile_cont`), which is exact and cheap at this volume. The aggregates are raw SQL; instants are passed as ISO text and converted in SQL so the comparison with the UTC `createdAt` column does not depend on the database session's time zone. Automated tests answer these queries from fixtures, so the SQL itself is checked in the local end-to-end run against a real database.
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
- Integration (`tests/integration/ai/`): `mcp-usage-recording.test.ts` (a successful call, a refused call, an invalid-input call, a scope refusal, an internal failure, and a call to a tool that does not exist each record one row with the right outcome and no arguments; a failing insert does not fail the tool call; pruning), `mcp-usage-route.test.ts` (totals, by day, by tool, by connection, recent; only the signed-in user's rows; `401` when signed out; bad `days` refused), `mcp-connections-route.test.ts` (extended: status and recently disconnected apps; one T35 assertion narrowed to the usable connections).
- Component (`tests/component/ai/`): `mcp-usage.test.tsx` (tiles, range switch refetches, chart table and keyboard reading, tool bars, activity rows and filter, empty state, retry), `mcp-connections.test.tsx` (extended: status pill, disconnected app has no Disconnect button; the two T35 disconnect tests now expect the row to stay and turn Disconnected), `assistants-card.test.tsx` (count and link).

## Rollout and verification

Local run: connect with the MCP SDK client, make a mix of successful and failing calls, and check the page in a browser. No deploy configuration; the existing migration job applies the migration.
