# ai — test plan

## T35 — MCP server with OAuth sign-in

Plan: [docs/plans/ai/mcp-server.md](../plans/ai/mcp-server.md). All tests are written first and fail before the implementation exists.

### Scope and types

- Unit (`tests/unit/ai/`): pure OAuth helpers and the tool registry.
- Integration (`tests/integration/ai/`): route handlers called directly with an in-memory stand-in for the four OAuth tables (`tests/integration/ai/oauth-db.ts`) and mocked Prisma for product tables, following the existing route tests.
- Component (`tests/component/ai/`): the consent form and the connected-apps section.
- Not automated here: a live sign-in from Claude and ChatGPT. That is the manual check in the plan's rollout section.

### Unit

- `oauth-pkce.test.ts`: an S256 challenge verifies against its verifier; a wrong verifier, a malformed verifier, and a malformed challenge are refused.
- `oauth-redirects.test.ts`: the Claude and ChatGPT callbacks are allowed; other hosts, `https` look-alikes, fragments, and credentials in the URL are refused; loopback is allowed on any port and matches a registered loopback URI regardless of port; `MCP_EXTRA_REDIRECT_URIS` adds exact entries.
- `oauth-scopes.test.ts`: a missing scope means full access, unknown scopes are dropped, and a request with only unknown scopes is refused.
- `oauth-tokens.test.ts`: tokens are random and prefixed, and only their SHA-256 hash is comparable.
- `oauth-urls.test.ts`: issuer, resource, and metadata addresses derive from `NEXTAUTH_URL` without a trailing slash or path.
- `mcp-registry.test.ts`: 16 tools, unique snake_case names, every tool has a title, a description, an input shape, and a read or write marking; no tool name contains "delete".
- `mcp-shape.test.ts`: compact task, note, and today projections drop internal fields and empty values, and due dates become date keys.
- `consent-headers.test.ts`: `next.config.js` forbids framing of `/oauth/authorize`.

### Integration

- `oauth-metadata-route.test.ts`: protected-resource metadata (root and `/api/mcp` path variant) names the resource and the issuer; authorization-server metadata lists the endpoints, `S256`, public clients, both grants, and the issuer-in-response flag.
- `oauth-register-route.test.ts`: a client with allowed redirect URIs is created as a public client; a disallowed redirect URI, an empty list, and a malformed body are refused; the hourly cap answers `429`.
- `oauth-authorize-route.test.ts`: a signed-out decision is sent to login; Allow redirects with `code`, `state`, and `iss` and stores only the code's hash; Deny redirects with `access_denied`; an unknown client or unregistered redirect URI never redirects; a missing PKCE challenge redirects with `invalid_request`; a cross-site `Origin` is refused.
- `oauth-token-route.test.ts`: code exchange returns access and refresh tokens; wrong verifier, wrong redirect URI, wrong client, an expired code, and a wrong `resource` are refused; reusing a code revokes the connection it created; refresh rotates both tokens; a refresh token replayed after the grace window revokes the connection; a retry inside the grace window still succeeds; an unknown grant type is refused; responses are `no-store`.
- `mcp-route.test.ts`: no token and a bad token get `401` with the `resource_metadata` pointer; an expired or revoked token gets `401`; `GET` gets `405`; `initialize` and `tools/list` succeed with a valid token and list 16 tools with annotations; a read-only token calling a write tool gets `403` with `insufficient_scope`; the session cookie alone is never accepted.
- `mcp-tools-tasks.test.ts`: `create_task` writes under the token's user and resolves `today`; `list_tasks` defaults to active tasks; `update_task` completes a task and stamps completion; a validation failure comes back as a readable tool error; a task owned by someone else is not found.
- `mcp-tools-notes.test.ts`: `create_note` counts words through the shared route; `search_notes` returns snippets, not bodies; `update_note` with `appendMd` appends and guards with the stored `updatedAt`; `contentMd` together with `appendMd` is refused.
- `mcp-tools-planner.test.ts`: `get_today` returns the date, timezone, and capacity; `plan_today` sets intent and focus and gives new time blocks ids; more than three focus tasks is refused; `triage_task` moves the planned day and keeps the deadline.
- `mcp-tools-capture.test.ts`: `capture` creates one capture per request id; `list_inbox` returns inbox items; `list_goals`, `list_projects`, and `search` return compact rows.
- `mcp-connections-route.test.ts`: the list returns the connector address and only the signed-in user's live connections; revoke marks the connection revoked and removes its tokens; revoking someone else's connection is `404`.
- `principal.test.ts` (`tests/integration/auth/`): `getAuthUser()` returns the principal inside `runAsUser`, falls back to the cookie session outside it, and does not leak the principal to a concurrent call.

### Component

- `oauth-consent.test.tsx`: shows the app name, the redirect host, and who is signed in; lists write access only when it was requested; posts every request parameter back; and offers Deny before Allow in tab order.
- `mcp-connections.test.tsx`: shows the connector address with a working copy button, lists connections by test id with their access and last use, shows the empty state, expands the per-assistant instructions, and disconnect removes the row at once, restores it when the request fails, and keeps it gone when the request succeeds.

### Dependencies

Mocks only: `@/lib/prisma`, `@/lib/auth/options`, and the React Query hooks in component tests. No test database.

### Manual and end-to-end checks

- Local end-to-end run with the MCP SDK client against a dev server and a throwaway database: discovery, registration, PKCE, consent, token exchange, all 16 tools, refresh, and disconnect.
- Browser walk-through of the consent screen and the Settings section.
- After deploy: connect from Claude and from ChatGPT and create a task, save a note, and plan today from each.

### Results

Recorded in the ledger row when the task closes.

---

## T37 — MCP expense tools

Plan: [docs/plans/ai/mcp-expense-tools.md](../plans/ai/mcp-expense-tools.md). Tests are written first and fail before the implementation exists. The T35 tests that assert 16 tools are updated to 24, because the tool count is the behaviour this task changes.

### Unit (`tests/unit/ai/`)

- `mcp-registry.test.ts` (changed): 24 unique snake_case tools, each with a title, description, input shape, and read or write marking; none named "delete"; the eight expense tools are present with the right marking.
- `mcp-shape.test.ts` (extended): the compact expense carries the category name and drops internal fields and empty values; the compact category carries its expense count.
- `mcp-dates.test.ts`: `this_month` and `last_month` resolve in the user's timezone, a `YYYY-MM` month gives its first and last day (including February in a leap year), and a malformed month is refused.

### Integration

- `tests/integration/ai/mcp-tools-expenses.test.ts`: `add_expense` saves under the token's user and resolves `today`; with no category the expense goes to Unknown with `uncategorized: true`, even for a name the built-in keyword list knows, and a named category is not marked (changed on 2026-12-28 by the owner's ruling that the tools stop picking; these tests first expected a keyword pick with `decidedBy`); a category given by name resolves; an unknown name is a readable error that lists the categories; a repeated `requestId` saves once; `add_expenses` saves nothing when one row is invalid; `list_expenses` filters by month and by uncategorised; `get_expense_summary` returns totals; `update_expense` changes the category; `set_expenses_category` moves the listed expenses; `categorize_expenses` previews by default and changes nothing, applies with `dryRun: false`, honours the match type, the amount range, and `onlyUncategorized`, and refuses a filter with no name condition; a read-only token is refused a write tool.
- `tests/integration/ai/mcp-route.test.ts` (changed): `tools/list` returns 24 tools.
- `tests/integration/expenses/expenses-route.test.ts`: the expense list filters by `importRef`, and is unchanged without it.

### Dependencies

Mocked `@/lib/prisma` with an in-memory expense and category store (`tests/integration/expenses/expense-db.ts`, shared with the expense route test), plus the T35 helpers.

---

## T38 — AI assistants settings page: status and usage analytics

Plan: [docs/plans/ai/mcp-usage-analytics.md](../plans/ai/mcp-usage-analytics.md). Tests are written first and fail before the implementation exists.

### Unit (`tests/unit/ai/`)

- `mcp-usage.test.ts`: the per-day series fills empty days and buckets by the user's timezone; success rate and the comparison with the previous period; a tool outcome is classified as `validation`, `refused`, `scope`, or `internal`; connection status from last use, revocation, and token expiry.

### Integration (`tests/integration/ai/`)

- `mcp-usage-recording.test.ts`: a successful call, a refused call, an invalid-input call, a scope refusal, a failure inside NoBrainy, and a call to a tool that does not exist each record exactly one row with the right outcome and duration and no arguments; a request that calls no tool records nothing; a failing insert does not fail the tool call; rows older than 90 days are dropped at most once an hour.
- `mcp-usage-route.test.ts`: totals, the previous period and the change, by day, by tool, by connection, and recent calls; only the signed-in user's rows; `401` when signed out; an unsupported `days` value is refused. The aggregate SQL is answered from fixtures here; the queries themselves are checked in the end-to-end run.
- `mcp-connections-route.test.ts` (extended): each connection carries a status and its 30-day call count; an app disconnected in the last 30 days (revoked, or its sign-in lapsed) is listed as disconnected after the usable ones, an older one is not. The T35 listing assertion is narrowed to the usable connections, since the list now also carries disconnected ones.

### Component (`tests/component/ai/`)

- `mcp-usage.test.tsx`: tiles with their change, the range switch refetches, the calls-per-day legend and table, reading a day from the keyboard, tool bars, activity rows and the connection filter, the empty state, and retry after a failed load.
- `mcp-connections.test.tsx` (extended): the status pill and call count, and a disconnected app has no Disconnect button. The two T35 disconnect tests are updated: the row now stays and turns Disconnected at once, and returns to its earlier status if the request fails.
- `assistants-card.test.tsx`: shows the number of connected apps and links to `/settings/assistants`.

### Manual and end-to-end checks

Local run with the MCP SDK client making successful and failing calls, then the page in a browser.

Results (2026-12-28), from the same local end-to-end run that covers T39 (throwaway Postgres database, every migration applied from scratch, 164 checks, all passing):

- T37: all eight expense tools through the SDK client. `add_expense` retried with the same `requestId` saves once; `categorize_expenses` previews by default and changes nothing, then moves exactly the matching expenses when applied; a rule with two name conditions and an unknown category are readable tool errors; `get_expense_summary` totals the month.
- T38: the usage queries against real data. The 37 tool calls and 5 failures the run made are counted exactly, for 7, 30, and 90 days; per-day, per-tool, and per-connection totals agree with the total; percentiles are real numbers; the live connection shows as Active with its call count, and a revoked one as Disconnected.
- Browser pass on `/settings/assistants` in the dark theme with that data: tiles, the calls-per-day chart read from the keyboard, and the tools list.

One thing the run surfaced that is outside these tasks: the built-in keyword matcher that picks a category from an expense name (`src/lib/expenses/category-matcher.ts`, which predates this work) matches inside words, so "Qwertyshop cable" was filed under Cabs because of the keyword `cab`. `add_expense` reports such a pick as `decidedBy: "keyword"`. Not changed here; it needs its own task.

Follow-up (2026-12-28): the owner ruled that the assistant tools stop picking a category at all. `add_expense` and `add_expenses` now file an expense under Unknown unless the user named a category, so this cannot happen through an assistant any more. Three tests were changed to the ruling first and seen to fail (`mcp-tools-expenses.test.ts`, 20 tests, green after the change). The end-to-end run above predates the change and was not repeated. The keyword list still matches inside words where the app's statement import suggests categories; that is unchanged.
