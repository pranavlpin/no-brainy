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

| ID  | Task                                                                | Date       | Branch                | Plan                              | Status      |
| --- | ------------------------------------------------------------------- | ---------- | --------------------- | --------------------------------- | ----------- |
| T35 | MCP server with OAuth sign-in: use NoBrainy from Claude and ChatGPT | 2026-12-28 | feature/ai-mcp-server | [plan](../plans/ai/mcp-server.md) | in progress |
