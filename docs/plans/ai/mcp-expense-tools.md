# T37 — MCP expense tools: add, review, and categorise expenses from Claude or ChatGPT

**Module:** ai · **Date:** 2026-12-28 · **Branch:** `feature/ai-mcp-server` (the T35 branch, by owner ruling) · **Ledger:** [docs/tasks/ai.md](../../tasks/ai.md) · **Type:** feature

## Context and problem

[T35](./mcp-server.md) lets an assistant work with tasks, notes, the day plan, and the inbox. Expenses were out of scope there. The owner now wants to say, from Claude on the laptop or from ChatGPT: "add an expense: 450 for lunch today", "how much did I spend on groceries this month?", and "categorise my expenses: anything from Zepto is Grocery, Uber under 500 is Cabs".

The owner ruled that categorisation rules live **in the chat**, not in the app: the owner states a rule to the assistant, and the assistant carries it out with one tool call. Nothing about the rule is stored. (A proposal for saved rules with a Rules tab, drafted as T36, was declined and is not built.)

## Predecessors

- [docs/plans/ai/mcp-server.md](./mcp-server.md) (T35): this plan extends its tool set and nothing else. Delta: the server lists 24 tools instead of 16, the server instructions gain an expenses paragraph, and the Settings and README text is updated. Sign-in, scopes, the endpoint, and the "no delete tools" ruling are unchanged. T35's tests that assert a count of 16 are updated to 24 in this task, because the count is the behaviour that changes.
- `src/app/api/expenses/**` and `src/lib/expenses/category-matcher.ts` predate the ledgers (no plan). Delta: `GET /api/expenses` accepts one more optional filter, `importRef`. Nothing else in the expenses module changes.

## Design

Eight tools, each calling the app's existing route handler in-process as the token's user, exactly like the T35 tools.

Read tools (`readOnlyHint: true`, scope `nobrainy:read`):

- `list_expense_categories`: id, name, slug, and how many expenses each holds.
- `list_expenses`: filter by date range (`from`, `to`), by `month` (`YYYY-MM`, `this_month`, or `last_month`), by category (id, slug, or name), `uncategorized` (the Unknown category), text in the name, and tags; sorted by date or amount; paginated.
- `get_expense_summary`: totals by category and by month for a range of months, with the grand total. Answers "how much did I spend on X".

Write tools (scope `nobrainy:write`; clients ask for confirmation):

- `add_expense`: name, amount, date (default today in the user's timezone), optional category, tags, notes. The category is sent only when the user named one. With no category the expense is filed under Unknown and the result says `uncategorized: true`; nothing is guessed from the name (ruling 5). The tool tells the assistant not to guess either, and to categorise later only when asked.
- `add_expenses`: the same for 1 to 100 rows at once, for a pasted statement. All rows are checked first; nothing is saved if any row is invalid.
- `update_expense`: change the name, amount, date, category, tags, or notes of one expense.
- `set_expenses_category`: move up to 200 listed expenses to one category. For "these twelve are all travel".
- `categorize_expenses`: carry out one rule the user stated in the chat. The assistant passes the rule as a filter and a destination:
  - `match`: exactly one of `nameContains`, `nameStartsWith`, `nameEquals` (case-insensitive), with optional `minAmount`, `maxAmount`, `from`, `to`, and `fromCategory`. `onlyUncategorized` defaults to **true**, so a rule fills in what is unsorted and does not overturn a category the owner chose; the assistant sets it to false when the user asks to re-sort everything.
  - `category`: where matching expenses go.
  - `dryRun` defaults to **true** and returns how many expenses match with a sample of up to 20 (name, amount, date, current category). The assistant shows that to the user and calls again with `dryRun: false` to apply. Marked `destructiveHint: true`.
  - Several rules are several calls. Nothing is stored between calls.

A category may be given by id, slug, or name (case-insensitive). An unknown name comes back as a readable tool error that lists the valid categories, so the assistant can correct itself rather than guess.

Results are compact, as in T35: an expense is `{ id, name, amount, date, category, tags?, notes? }`.

The server `instructions` gain: amounts are plain numbers in the owner's currency; leave the category out unless the user named one; for a categorisation rule, preview with `categorize_expenses` and apply only after the user agrees; never invent a category name.

### How `categorize_expenses` runs

It uses the routes that already exist: it pages through `GET /api/expenses` with the text, date, and category filters, applies the exact match type and amount range to the rows it gets back, then sends the matching ids to `PATCH /api/expenses/bulk`. It reads at most 5,000 expenses per call and says so in the result if it stopped early.

## Scope and affected files

New unless marked.

- `src/lib/mcp/tools/expenses.ts`
- `src/lib/mcp/registry.ts` (changed: registers the eight tools), `src/lib/mcp/server.ts` (changed: instructions), `src/lib/mcp/shape.ts` (changed: `compactExpense`, `compactExpenseCategory`), `src/lib/mcp/dates.ts` (changed: month inputs)
- `src/app/api/expenses/route.ts`, `src/lib/validations/expenses.ts` (changed: optional `importRef` filter on the list)
- `src/components/ai/mcp-connections.tsx` (changed: copy mentions expenses), `README.md` (changed: tool table)
- `tests/unit/ai/mcp-registry.test.ts`, `tests/integration/ai/mcp-route.test.ts` (changed: tool count)
- `docs/tasks/ai.md`, `docs/test-plans/ai.md` (appended)

## Dependencies

No new packages. Depends on T35, which is on the same branch.

## Data model and state

None. No migration, no React Query key, no Zustand change.

## UI/UX and motion

No new UI. One sentence of copy changes in the Settings section. No motion.

## Test-id strategy and accessibility

No new interactive elements, so no new test ids.

## Risks and open questions

- **Wrong amounts are worse than wrong tasks.** Mitigations: write tools carry the confirmation hint, results echo back what was saved, and nothing is deleted. A mistaken expense is corrected with `update_expense` or in the app.
- **Duplicates on retry.** `add_expense` accepts an optional `requestId`; a repeated call with the same id returns the first result instead of saving twice. It is stored in the existing `importRef` column as `mcp:<requestId>` and looked up through the new `importRef` filter, so no schema change is needed.
- **A broad rule can move a lot at once.** `categorize_expenses` previews by default, looks only at uncategorised expenses by default, and changes only the category. There is no undo; every moved expense can be moved back by another call or by hand.
- **Rules are not remembered.** That is the ruling: the owner restates a rule when it is needed again. If that becomes tedious, saved rules are a follow-up task.
- **Tool count.** 24 tools is well within what both assistants handle. Clients cache tool lists, so an existing connection may need a reconnect to see the new ones.

## Rulings

Answered by the owner on 2026-12-28 and recorded in [docs/tasks/ai.md](../../tasks/ai.md).

1. The plan is approved.
2. Categorisation rules live only in the chat ("Rules only in the chat"). No rules are stored in the app and there is no Rules tab.
3. The work lands on the T35 branch ("Same branch as T35").
4. The owner also stated "MCP should be able to use all tools". Expenses are covered here; the remaining modules are a separate task (T40) with its own plan.
5. Added later on 2026-12-28, after the tools were built: "Stop the assistant tools from picking at all." As first built, `add_expense` and `add_expenses` used the app's built-in keyword list (`src/lib/expenses/category-matcher.ts`) to pick a category when none was named, and reported `decidedBy: given | keyword | fallback`. The end-to-end run showed that list matching inside words ("cable" filed under Cabs), and the owner expected categorisation to happen only on request. The tools no longer consult the list: no category named means Unknown, `decidedBy` is gone, and `uncategorized: true` marks such an expense. The keyword list itself is unchanged and still fills in the suggestions on the app's statement-import preview. The instructions the server sends an assistant when it connects say the same: send a category only when the user named one.

## Out of scope

Saved rules; budgets; deleting expenses; creating or editing categories; file import through the assistant; the AI analysis panel. The modules not yet reachable from the assistant are T40.

## Test plan

[docs/test-plans/ai.md](../../test-plans/ai.md) §T37, written before the tests. Failing first:

- Unit (`tests/unit/ai/`): the registry lists 24 unique tools, each with a title, description, schema, and read or write marking, none named "delete"; `mcp-shape.test.ts` gains the compact expense and category projections; `mcp-dates.test.ts` covers month inputs in the user's timezone.
- Integration (`tests/integration/ai/mcp-tools-expenses.test.ts`): `add_expense` saves under the token's user and resolves `today`; with no category the expense goes to Unknown and is marked uncategorized, even for a name the built-in keyword list knows (ruling 5; as first written these tests expected a keyword pick); a category given by name resolves, and an unknown name is a readable error listing the categories; a repeated `requestId` saves once; `add_expenses` saves nothing when one row is invalid; `list_expenses` filters by month and by uncategorised; `get_expense_summary` returns totals; `update_expense` changes the category; `set_expenses_category` moves only the user's own expenses; `categorize_expenses` previews by default without changing anything, applies with `dryRun: false`, honours the match type, the amount range, and `onlyUncategorized`, and refuses a filter with no name condition; a read-only token is refused every write tool.
- Integration (`tests/integration/expenses/expenses-route.test.ts`): the list filters by `importRef` and is unchanged without it.

## Rollout and verification

Local end-to-end run with the MCP SDK client against a dev server and a throwaway database, as in T35, extended with one call per new tool. After deploy: from Claude and from ChatGPT, add an expense, ask for this month's grocery total, and state a rule to categorise the uncategorised expenses.
