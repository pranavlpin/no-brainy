# ai — task ledger

Append-only ledger for the `ai` module (AI coach, AI actions, and access to NoBrainy from outside AI assistants). See `CLAUDE.md` §2 and §2a.

## Owner rulings

### 2026-12-28 — MCP server approved

The owner approved the plan in `docs/plans/ai/mcp-server.md` with the conversation message "Go ahead. Approved." and added: "Rest all assumptions are fine." Rulings recorded:

1. Adding `@modelcontextprotocol/sdk` is approved and lands in its own commit.
2. The first tool set is the 16 tools in the plan, with no delete tools.
3. The public address is read from the repository as instructed ("check repo and readme"): `src/app/layout.tsx` and `src/app/sitemap.ts` use `https://nobrainy.com`, and the production `NEXTAUTH_URL` secret holds the same value, so the connector address is `https://nobrainy.com/api/mcp`.

Push, PR, merge, and deploy are not covered by this ruling.

## Tasks

| ID  | Task                                                                | Date       | Branch                | Plan                              | Status                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --- | ------------------------------------------------------------------- | ---------- | --------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T35 | MCP server with OAuth sign-in: use NoBrainy from Claude and ChatGPT | 2026-12-28 | feature/ai-mcp-server | [plan](../plans/ai/mcp-server.md) | Implemented 2026-12-28; not pushed, awaiting the owner's go-ahead for PR and deploy. 21 new test files (107 tests) written first and now green; full suite 114 files / 367 tests green; typecheck, lint (no new warnings), format, and production build pass. Local end-to-end run with the MCP SDK client: 58 of 58 checks, covering sign-in and all 16 tools. Still to do after deploy: connect from Claude and ChatGPT. |
