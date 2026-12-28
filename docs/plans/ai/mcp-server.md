# T35 — MCP server: use NoBrainy from Claude and ChatGPT

**Module:** ai · **Date:** 2026-12-28 · **Branch:** `feature/ai-mcp-server` · **Ledger:** [docs/tasks/ai.md](../../tasks/ai.md) (created with this task) · **Type:** feature

## Context and problem

NoBrainy can only be driven through its own web UI. The owner wants to say "add a task", "save this as a note", or "plan my day" inside Claude or ChatGPT and have it land in NoBrainy. Both assistants reach outside tools through a remote Model Context Protocol (MCP) server: an HTTPS endpoint that lists tools and runs them for the signed-in user.

What the two clients require, checked on 2026-12-28 against <https://claude.com/docs/connectors/building/authentication> and <https://developers.openai.com/apps-sdk/build/auth>:

- **Transport:** Streamable HTTP, called from the vendor's cloud, so the endpoint must be public.
- **Sign-in:** OAuth 2.1 authorization code flow with PKCE (S256). ChatGPT accepts nothing else for per-user data (it cannot send an API key). Claude can also send a static header, but OAuth is its recommended path, so one OAuth implementation serves both.
- **Discovery:** a `401` carrying `WWW-Authenticate: Bearer resource_metadata="…"`, protected-resource metadata (RFC 9728), and authorization-server metadata (RFC 8414).
- **Client registration:** both support Dynamic Client Registration (RFC 7591). Both prefer client ID metadata documents when offered, and fall back to registration when they are not.

So the work is two halves that only make sense together: an MCP endpoint with tools, and a small OAuth authorization server inside the app that issues tokens for it.

## Predecessors

Genuinely new work; no plan is superseded. Two existing behaviors are relied on and one is extended:

- [docs/plans/auth/protected-routes-and-form-posting.md](../auth/protected-routes-and-form-posting.md) (T24): the consent page sends signed-out visitors to `/login?callbackUrl=…` and relies on the same-origin `callbackUrl` handling. No change to it.
- [docs/plans/platform/user-timezone-dates.md](../platform/user-timezone-dates.md) (T03): every "today" a tool computes goes through `src/lib/dates`. No change to it.
- `src/lib/auth/middleware.ts` predates the ledgers (no plan). Delta: `getAuthUser()` first returns the MCP principal when one is set for the current call; cookie sessions behave exactly as before.

## Design

### 1. MCP endpoint: `POST /api/mcp`

- Stateless Streamable HTTP using the SDK's fetch-style transport (`sessionIdGenerator: undefined`, `enableJsonResponse: true`). Every request stands alone, so it works on Cloud Run with any number of instances. `GET` and `DELETE` answer `405`.
- Bearer token only; the session cookie is never accepted here. Missing, expired, or revoked token: `401` with the `resource_metadata` pointer, which is what starts sign-in in both clients. Token without the needed scope: `403` with `error="insufficient_scope"`.
- The server's `instructions` give the assistant a short primer: dates are `YYYY-MM-DD` in the user's timezone, a planned day is different from a due date, focus holds at most three tasks, call `get_today` before planning.

### 2. Tools (16 in this task)

Read tools (`readOnlyHint: true`, scope `nobrainy:read`):

- `get_today`: today's date and timezone, intent, focus tasks, tasks planned for today, tasks due today, leftovers to triage, capacity, time blocks, active goals.
- `list_tasks`: filter by status (default active), priority, planned or due date range, project, goal, context, tags, text; paginated.
- `get_task`: one task with its subtasks.
- `search_notes`: by text or tags; returns id, title, tags, and a snippet, not full bodies.
- `get_note`: one note's full Markdown.
- `list_goals`, `list_projects`: active ones, so tasks can be linked.
- `list_inbox`: captures still in the inbox.
- `search`: the app's global search.

Write tools (scope `nobrainy:write`; clients ask for confirmation on these):

- `create_task`, `update_task` (edit fields, complete, cancel, reopen, set the planned day or due date).
- `create_note`, `update_note` (replace fields, or `appendMd` to add to the end without resending the note).
- `plan_today`: set intent, focus tasks, available and buffer minutes, work window, time blocks.
- `triage_task`: keep for today, move to a later day, or drop (cancels, never deletes).
- `capture`: drop a raw thought into the inbox.

No tool deletes anything in this task.

**How a tool runs.** Each tool validates its input with Zod, then calls the same route handler the web app uses, in-process (`create_task` calls `POST` from `src/app/api/tasks/route.ts`), with the token's user set as the principal for that call. This keeps one implementation of every rule (completion timestamps, word counts, optimistic-concurrency `409`s, triage rules, capture idempotency) instead of a second copy that drifts. The alternative, extracting a service layer out of ~110 routes, is a refactor this task does not need. Results are trimmed to compact JSON (no `userId`, `orderIndex`, or other noise) to keep the assistant's context small; route errors become tool errors the assistant can read and correct.

### 3. OAuth authorization server

- `GET /.well-known/oauth-protected-resource` (and the `/api/mcp` path variant): resource `<origin>/api/mcp`, authorization server `<origin>`, scopes `nobrainy:read`, `nobrainy:write`.
- `GET /.well-known/oauth-authorization-server`: endpoints below, `S256` only, public clients (`none`), grants `authorization_code` and `refresh_token`, and `authorization_response_iss_parameter_supported: true` (RFC 9207, which also gives ChatGPT its stable redirect URI).
- `POST /api/oauth/register`: public clients only. Every redirect URI must be on the allowlist: `https://claude.ai/api/mcp/auth_callback`, `https://chatgpt.com/connector_platform_oauth_redirect`, `https://chatgpt.com/connector/oauth/<id>`, and loopback `http://localhost` / `http://127.0.0.1` on any port (Claude Code, MCP Inspector). Optional env `MCP_EXTRA_REDIRECT_URIS` adds more. A client that never completes sign-in is pruned after 24 hours.
- `GET /oauth/authorize`: the consent page. Validates client, exact redirect URI (loopback ports ignored), `response_type=code`, PKCE challenge, scopes, and `resource`. Signed-out visitors go through `/login` and come back.
- `POST /api/oauth/authorize`: the Allow / Deny decision (session cookie). Allow issues a single-use code valid for 5 minutes and redirects with `code`, `state`, and `iss`.
- `POST /api/oauth/token`: form-encoded. Exchanges a code (PKCE verified, redirect URI matched, single use) or rotates a refresh token. Standard error codes, `invalid_grant` for anything stale.
- Tokens are opaque random strings; only SHA-256 hashes are stored. Access tokens last 1 hour, refresh tokens 90 days and slide on each use. Replaying a used refresh token revokes that connection.
- Issuer and resource URLs come from `NEXTAUTH_URL`, which is already required.

### 4. Settings: "Connect Claude or ChatGPT"

A new Settings section shows the connector URL with a copy button, three-step instructions for each assistant, and the list of connected apps (name, connected on, last used) with Revoke. Revoking is optimistic with rollback and takes effect on the app's next call.

## Scope and affected files

New unless marked.

- `src/app/api/mcp/route.ts`
- `src/lib/mcp/server.ts` (builds the per-request server), `src/lib/mcp/call-route.ts` (in-process route call and error mapping), `src/lib/mcp/tools/{tasks,notes,planner,capture,lookup}.ts`, `src/lib/mcp/registry.ts`
- `src/lib/auth/principal.ts` (`AsyncLocalStorage` holding the current MCP user); `src/lib/auth/middleware.ts` (changed: two lines in `getAuthUser`)
- `src/lib/oauth/{tokens,pkce,redirects,clients,metadata,urls}.ts`
- `src/app/.well-known/oauth-protected-resource/[[...path]]/route.ts`, `src/app/.well-known/oauth-authorization-server/route.ts`
- `src/app/api/oauth/{register,authorize,token}/route.ts`
- `src/app/oauth/authorize/page.tsx`, `src/components/ai/oauth-consent.tsx`
- `src/app/api/settings/mcp-connections/route.ts`, `src/app/api/settings/mcp-connections/[id]/route.ts`, `src/hooks/use-mcp-connections.ts`, `src/components/ai/mcp-connections.tsx`; `src/app/(dashboard)/settings/page.tsx` (changed: renders the new section)
- `prisma/schema.prisma` (changed) and migration `add_mcp_oauth`
- `.env.example` (changed: optional `MCP_EXTRA_REDIRECT_URIS`), `README.md` (changed: how to connect)
- `docs/tasks/ai.md`, `docs/test-plans/ai.md` (both new ledgers)

## Dependencies

- **New package, needs approval:** `@modelcontextprotocol/sdk` `^1.32.3`, in its own commit. Checked against the registry: it accepts the repo's Zod (`^3.25 || ^4.0`; 3.25.76 is installed) and ships a transport that takes a fetch `Request` and returns a `Response`, which is what a Next.js route handler needs. The newer `@modelcontextprotocol/server` 2.x requires Zod 4 and would force a Zod migration across every validation file, so it is not chosen.
- No other packages. PKCE, hashing, and token generation use Node's `crypto`.
- No infrastructure change. The existing migration job applies the migration.

## Data model and state

Additive migration `add_mcp_oauth`, four tables:

- `oauth_clients`: id (the client id), name, redirect URIs, created at.
- `oauth_auth_codes`: code hash, client, user, redirect URI, PKCE challenge, scope, resource, expires at, consumed at.
- `oauth_grants`: one row per connection shown in Settings: user, client, scope, created at, last used at (written at most once every few minutes), revoked at.
- `oauth_tokens`: grant, kind (access or refresh), token hash, expires at, consumed at.

Expired codes and tokens are pruned when new tokens are issued; no new cron. React Query key `['settings', 'mcp-connections']`. No Zustand change.

## UI/UX and motion

- Consent page sits outside the dashboard shell and reuses the login page's layout. It names the app asking for access, shows where the browser will be sent (the redirect host, which a client cannot fake, shown more prominently than its self-declared name), and lists what it will be able to do in plain words.
- Connected-apps rows enter and leave through the existing wrappers in `src/components/motion/`; reduced motion removes the transitions.

## Test-id strategy and accessibility

- `oauth-consent`, `oauth-consent-client`, `oauth-consent-allow`, `oauth-consent-deny`
- `mcp-connections`, `mcp-url`, `mcp-url-copy`, `mcp-connection-${grant.id}`, `mcp-connection-revoke-${grant.id}`
- Allow and Deny are real buttons in a labelled form; Deny is first in tab order. Revoke opens the existing confirm dialog and carries an `aria-label` naming the app. Tests locate these boundaries by test id.

## Security notes

- The MCP endpoint never accepts cookies, so a browser on another site cannot ride the owner's session into it.
- The redirect allowlist means a registered client can only ever receive a code at Claude, ChatGPT, or the owner's own machine.
- Text the assistant reads from notes or captures could contain instructions aimed at it. Mitigations: no delete tools, write tools are marked so clients confirm them, and any connection can be revoked in Settings.

## Risks and open questions

- **ChatGPT plan limits.** Custom MCP servers need ChatGPT developer mode. OpenAI's own pages disagree on whether Plus and Pro accounts get write tools or only Business, Enterprise, and Edu. If write tools are withheld on the owner's plan, ChatGPT will be read-only until OpenAI changes that; nothing on our side fixes it. Claude custom connectors are available on every plan.
- **Exact public origin.** OAuth compares issuer and resource strings byte for byte, so production `NEXTAUTH_URL` must be exactly the address typed into the connector (`https://nobrainy.com` versus `https://www.nobrainy.com`). To be checked in Secret Manager before deploy.
- **`.well-known` folder.** Next.js serves route handlers from a dot-prefixed app folder; if the build disagrees, the fallback is two rewrites in `next.config.js`.
- **Size.** Roughly 3,000 lines with tests. Commit series: dependency; schema and migration; OAuth server; MCP endpoint and principal; tools by module; Settings and consent UI; docs.
- **Client caching.** Clients cache discovery for about five minutes and tool lists for longer; later tool changes may need a reconnect.

## Rulings needed with approval

1. Add `@modelcontextprotocol/sdk` (recommended), rather than hand-writing the protocol.
2. The 16 tools above with no delete tools (recommended), rather than a smaller or larger first set.
3. The public address of the connector: `https://nobrainy.com/api/mcp`, or the `www` host.

## Out of scope

Reviews, goal and project writes, expenses, budgets, stash, flashcards, books, watchlist; delete tools; client ID metadata documents; a token revocation endpoint; MCP resources and prompts; in-chat UI widgets; listing in the Claude or ChatGPT directories. Each is a follow-up task with its own plan.

## Test plan

[docs/test-plans/ai.md](../../test-plans/ai.md) §T35, written before the tests. Failing first:

- Unit (`tests/unit/ai/`): token hashing and expiry, PKCE verification, redirect allowlist with loopback ports, tool registry (unique names, a description, a schema, and a read or write marking on every tool).
- Integration (`tests/integration/ai/`): metadata documents; registration accepts and rejects by redirect URI; authorize validation; code exchange, PKCE mismatch, code reuse, refresh rotation, replay revoking the connection; MCP route `401` with its header, `initialize`, `tools/list`, a write call landing under the token's user, a read-only token refused a write tool, a revoked token refused; one file per tool group; connections list and revoke.
- Component (`tests/component/ai/`): consent form, connected-apps list with optimistic revoke and rollback.

## Rollout and verification

Locally: MCP Inspector and Claude Code against `http://localhost:3000/api/mcp`, full sign-in and one call per tool. After deploy: add the URL in Claude (Settings → Connectors → Add custom connector) and in ChatGPT (developer mode → Add custom MCP server, OAuth), then create a task, save a note, and plan today from each.
