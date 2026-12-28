# ai — task ledger

Append-only ledger for the `ai` module (AI coach, AI actions, and access to NoBrainy from outside AI assistants). See `CLAUDE.md` §2 and §2a.

## Owner rulings

### 2026-12-28 — MCP server approved

The owner approved the plan in `docs/plans/ai/mcp-server.md` with the conversation message "Go ahead. Approved." and added: "Rest all assumptions are fine." Rulings recorded:

1. Adding `@modelcontextprotocol/sdk` is approved and lands in its own commit.
2. The first tool set is the 16 tools in the plan, with no delete tools.
3. The public address is read from the repository as instructed ("check repo and readme"): `src/app/layout.tsx` and `src/app/sitemap.ts` use `https://nobrainy.com`, and the production `NEXTAUTH_URL` secret holds the same value, so the connector address is `https://nobrainy.com/api/mcp`.

Push, PR, merge, and deploy are not covered by this ruling.

### 2026-12-28 — Expense tools, usage analytics, and site diagnostics approved

With T35 built and unpushed, the owner asked in conversation: "I can ask to add task, add expense, categorise expenses based on rules using my laptop claude or chatgpt. You also show, MCP connection established and its usage etc analytics in a settings page. Also need a performance analytics of the whole website and crash reports dumps in a separate settings page."

Four plans were offered (T36 saved categorisation rules, T37 expense tools, T38 assistants page, T39 site diagnostics). The owner answered: "All four. but wasnt expense cateorization part of earlier MCP implementation. MCP should be able to use all tools." Rulings recorded from the answers:

1. **Rules:** "Rules only in the chat". Categorisation rules are stated to the assistant and carried out by a tool call; none are stored in the app. T36 as drafted (a rules table and a Rules tab) is therefore declined and not registered: it has no ledger row and no plan file, and the numbering skips it. T37 was rewritten to this ruling before any code.
2. **Diagnostics access:** "Administrator only". T39 is registered in [docs/tasks/platform.md](./platform.md).
3. **Branch:** "Same branch as T35". T37, T38, and T39 land on `feature/ai-mcp-server` as one commit series per task, each with its own plan, ledger row, and failing-first tests.
4. **Coverage:** "MCP should be able to use all tools". T35 exposed 16 tools and listed expenses and the other modules as out of scope; T37 adds expenses. Reaching the remaining modules is registered as T40 and needs its own approved plan before any code.

Push, PR, merge, and deploy are still not covered.

Later on 2026-12-28, with T37, T38, and T39 built, the owner was shown the results and four open decisions, and answered: "Stop the assistant tools from picking at all. Else all approved." Rulings recorded:

5. **No automatic category pick:** asked whether the built-in keyword matcher runs "based on request and not automatically", the owner was told it ran whenever an assistant added an expense without a category, and ruled "Stop the assistant tools from picking at all." T37 was changed before it landed: an expense with no category named goes to Unknown. See ruling 5 in the [T37 plan](../plans/ai/mcp-expense-tools.md).
6. **Administrators in production:** the change to `scripts/deploy.sh` that passes `ADMIN_EMAILS` to Cloud Run is approved; it is part of T39 in [docs/tasks/platform.md](./platform.md).
7. **Push and PR:** pushing `feature/ai-mcp-server` and opening a pull request are approved. Merge and deploy are still not covered. Opened as [pull request 9](https://github.com/pranavlpin/no-brainy/pull/9).
8. **T40:** the plan for the remaining modules is approved with its four proposals. It is registered on its own branch, not here.

## Tasks

| ID  | Task                                                                           | Date       | Branch                | Plan                                       | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------------ | ---------- | --------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T35 | MCP server with OAuth sign-in: use NoBrainy from Claude and ChatGPT            | 2026-12-28 | feature/ai-mcp-server | [plan](../plans/ai/mcp-server.md)          | Implemented 2026-12-28; not pushed, awaiting the owner's go-ahead for PR and deploy. 21 new test files (107 tests) written first and now green; full suite 114 files / 367 tests green; typecheck, lint (no new warnings), format, and production build pass. Local end-to-end run with the MCP SDK client: 58 of 58 checks, covering sign-in and all 16 tools. Still to do after deploy: connect from Claude and ChatGPT.                                        |
| T37 | MCP expense tools: add, review, and categorise expenses from Claude or ChatGPT | 2026-12-28 | feature/ai-mcp-server | [plan](../plans/ai/mcp-expense-tools.md)   | Implemented 2026-12-28; not pushed. Eight expense tools, 24 tools in total; rules are stated in the chat and applied by `categorize_expenses` with a preview first; the tools never pick a category themselves (ruling 5, changed after the first build: three tests changed first and seen to fail). 28 new tests written first and now green; full suite 117 files / 395 tests green; typecheck clean, lint with no new warnings. The eight tools were then exercised through the SDK client in the local end-to-end run on 2026-12-28 (164 checks passing). |
| T38 | AI assistants settings page: connection status and usage analytics             | 2026-12-28 | feature/ai-mcp-server | [plan](../plans/ai/mcp-usage-analytics.md) | Implemented 2026-12-28; not pushed. New page `/settings/assistants` with a status for each connection and usage for 7, 30, or 90 days; every tool call is recorded without its arguments or result. 52 new tests written first and now green, three T35 assertions updated for the planned change to disconnecting; full suite 122 files / 447 tests green; typecheck clean, lint with no new warnings. The end-to-end run on 2026-12-28 (164 checks passing) verified the usage SQL against a real database: 37 calls and 5 failures counted exactly. |
