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
- Bearer token only; the session cookie is never accepted here. Missing, expired, or revoked token: `401` with the `resource_metadata` pointer and the supported scopes, which is what starts sign-in in both clients. Token without the needed scope: `403` with `error="insufficient_scope"`.
- CORS is open on this endpoint and on the public OAuth endpoints (metadata, registration, token). None of them reads a cookie, and browser-based MCP clients need it.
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

- `GET /.well-known/oauth-protected-resource` (and the `/api/mcp` path variant): resource `<origin>/api/mcp`, authorization server `<origin>`, scopes `nobrainy:read`, `nobrainy:write`, and `resource_name` "NoBrainy".
- `GET /.well-known/oauth-authorization-server`: endpoints below, `S256` only, public clients (`none`), grants `authorization_code` and `refresh_token`, and `authorization_response_iss_parameter_supported: true` (RFC 9207, which also gives ChatGPT its stable redirect URI).
- `POST /api/oauth/register`: public clients only. Every redirect URI must be on the allowlist: `https://claude.ai/api/mcp/auth_callback`, `https://chatgpt.com/connector_platform_oauth_redirect`, `https://chatgpt.com/connector/oauth/<id>`, and loopback `http://localhost` / `http://127.0.0.1` on any port (Claude Code, MCP Inspector). Optional env `MCP_EXTRA_REDIRECT_URIS` adds more. A client that never completes sign-in is pruned after 24 hours, and registration is capped at 30 new clients an hour.
- `GET /oauth/authorize`: the consent page. Validates client, exact redirect URI (loopback ports ignored), `response_type=code`, PKCE challenge, scopes, and `resource`. Signed-out visitors go through `/login` and come back. The page is served with `X-Frame-Options: DENY` and `frame-ancestors 'none'`, so it cannot be shown inside another site.
- `POST /api/oauth/authorize`: the Allow / Deny decision (session cookie). It re-validates the whole request, refuses a post whose `Origin` is another site, and answers with a `303`. Allow issues a single-use code valid for 5 minutes and redirects with `code`, `state`, and `iss`.
- `POST /api/oauth/token`: form-encoded. Exchanges a code (PKCE verified, redirect URI matched, single use) or rotates a refresh token. Standard error codes, `invalid_grant` for anything stale.
- Tokens are opaque random strings; only SHA-256 hashes are stored. Access tokens last 1 hour, refresh tokens 90 days and slide on each use. Replaying a used refresh token revokes that connection, except within 60 seconds of its first use, when the retry gets a fresh pair (a client whose response was lost retries, and that must not disconnect it). Exchanging an authorization code twice also revokes the connection it created.
- Issuer and resource URLs come from `NEXTAUTH_URL`, which is already required.

### 4. Settings: "Connect Claude or ChatGPT"

A new Settings section, "AI assistants", shows the connector URL with a copy button, short instructions for each assistant that expand on demand, and the list of connected apps (name, read or read-and-write, connected on, last used), each with a Disconnect button. Disconnecting revokes the connection; it is optimistic with rollback and takes effect on the app's next call. A connection is listed while it can still be used: not revoked, and holding an unexpired token.

## Scope and affected files

New unless marked.

- `src/app/api/mcp/route.ts`
- `src/lib/mcp/server.ts` (builds the per-request server), `src/lib/mcp/call-route.ts` (in-process route call and error mapping), `src/lib/mcp/tool.ts` (tool definition type), `src/lib/mcp/dates.ts` (`today` / `tomorrow` / date-key inputs), `src/lib/mcp/shape.ts` (compact results), `src/lib/mcp/tools/{tasks,notes,planner,capture,lookup}.ts`, `src/lib/mcp/registry.ts`
- `src/lib/auth/principal.ts` (`AsyncLocalStorage` holding the current MCP user); `src/lib/auth/middleware.ts` (changed: `getAuthUser` returns the principal first)
- `src/lib/oauth/{urls,scopes,pkce,redirects,http,metadata,tokens,clients,authorize,grants}.ts`
- `src/app/.well-known/oauth-protected-resource/[[...path]]/route.ts`, `src/app/.well-known/oauth-authorization-server/route.ts`
- `src/app/api/oauth/{register,authorize,token}/route.ts`
- `src/app/(auth)/oauth/authorize/page.tsx` (inside the `(auth)` route group so it reuses the login card layout; the URL is still `/oauth/authorize`), `src/components/ai/oauth-consent.tsx`
- `next.config.js` (changed: anti-framing headers for `/oauth/authorize`)
- `src/app/api/settings/mcp-connections/route.ts`, `src/app/api/settings/mcp-connections/[id]/route.ts`, `src/hooks/use-mcp-connections.ts`, `src/lib/types/mcp.ts`, `src/components/ai/mcp-connections.tsx`; `src/app/(dashboard)/settings/page.tsx` (changed: renders the new section)
- `prisma/schema.prisma` (changed) and migration `20261228100000_add_mcp_oauth`
- `.env.example` (changed: optional `MCP_EXTRA_REDIRECT_URIS`), `README.md` (changed: how to connect)
- `docs/tasks/ai.md`, `docs/test-plans/ai.md` (both new ledgers)
- Test helpers: `tests/integration/ai/oauth-db.ts` (in-memory stand-in for the four OAuth tables), `tests/integration/ai/mcp-client.ts` (JSON-RPC calls against the route)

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

- `oauth-consent`, `oauth-consent-client`, `oauth-consent-redirect`, `oauth-consent-scope-read`, `oauth-consent-scope-write`, `oauth-consent-allow`, `oauth-consent-deny`; `oauth-problem` when the request cannot continue
- `mcp-connections`, `mcp-url`, `mcp-url-copy`, `mcp-howto-${assistant}`, `mcp-howto-${assistant}-steps`, `mcp-connections-empty`, `mcp-connection-${grant.id}`, `mcp-connection-revoke-${grant.id}`
- Allow and Deny are real submit buttons in a labelled form that posts without script; Deny is first in tab order. Disconnect opens the existing confirm dialog and carries an `aria-label` naming the app. The instruction toggles carry `aria-expanded` and `aria-controls`. Tests locate these boundaries by test id.

## Security notes

- The MCP endpoint never accepts cookies, so a browser on another site cannot ride the owner's session into it.
- The redirect allowlist means a registered client can only ever receive a code at Claude, ChatGPT, or the owner's own machine.
- Text the assistant reads from notes or captures could contain instructions aimed at it. Mitigations: no delete tools, write tools are marked so clients confirm them, and any connection can be revoked in Settings.

## Risks and open questions

- **ChatGPT plan limits.** Custom MCP servers need ChatGPT developer mode. OpenAI's own pages disagree on whether Plus and Pro accounts get write tools or only Business, Enterprise, and Edu. If write tools are withheld on the owner's plan, ChatGPT will be read-only until OpenAI changes that; nothing on our side fixes it. Claude custom connectors are available on every plan.
- **Exact public origin.** OAuth compares issuer and resource strings byte for byte, so production `NEXTAUTH_URL` must be exactly the address typed into the connector. Resolved on 2026-12-28: `src/app/layout.tsx` and `src/app/sitemap.ts` use `https://nobrainy.com`, and the production `NEXTAUTH_URL` secret holds the same value.
- **`.well-known` folder.** Next.js serves route handlers from a dot-prefixed app folder. Confirmed: the production build lists both `/.well-known/…` routes and the dev server answers them, so no rewrite is needed.
- **Size.** Roughly 3,000 lines with tests. Commit series: dependency; schema and migration; OAuth server; MCP endpoint and principal; tools by module; Settings and consent UI; docs.
- **Client caching.** Clients cache discovery for about five minutes and tool lists for longer; later tool changes may need a reconnect.

## Rulings

Asked with the plan and answered by the owner on 2026-12-28 ("Go ahead. Approved." and "Rest all assumptions are fine."); recorded in [docs/tasks/ai.md](../../tasks/ai.md).

1. `@modelcontextprotocol/sdk` is added, rather than hand-writing the protocol.
2. The 16 tools above, with no delete tools.
3. The public address of the connector is `https://nobrainy.com/api/mcp`, read from the repository and the production `NEXTAUTH_URL` as the owner instructed.

Push, PR, merge, and deploy are not covered by the approval.

## Out of scope

Reviews, goal and project writes, expenses, budgets, stash, flashcards, books, watchlist; delete tools; client ID metadata documents; a token revocation endpoint; MCP resources and prompts; in-chat UI widgets; listing in the Claude or ChatGPT directories. Each is a follow-up task with its own plan.

## Test plan

[docs/test-plans/ai.md](../../test-plans/ai.md) §T35, written before the tests. Failing first:

- Unit (`tests/unit/ai/`): token hashing and expiry, PKCE verification, redirect allowlist with loopback ports, tool registry (unique names, a description, a schema, and a read or write marking on every tool).
- Integration (`tests/integration/ai/`): metadata documents; registration accepts and rejects by redirect URI; authorize validation; code exchange, PKCE mismatch, code reuse, refresh rotation, replay revoking the connection; MCP route `401` with its header, `initialize`, `tools/list`, a write call landing under the token's user, a read-only token refused a write tool, a revoked token refused; one file per tool group; connections list and revoke.
- Component (`tests/component/ai/`): consent form, connected-apps list with optimistic revoke and rollback.

## Rollout and verification

**Done locally (2026-12-28).** A dev server on a throwaway database, driven by the MCP SDK's own client (the client library MCP Inspector and Claude Code are built on) acting as the assistant and a cookie jar acting as the owner's browser: discovery from the `401`, registration, PKCE, the consent page, the Allow decision, the token exchange, all 16 tools, refresh, and disconnect. 58 checks, all passing. The consent screen and the Settings section were also walked through in a real browser: login round trip, Allow, the connection appearing in Settings, and Disconnect.

**Deploy.** No new environment variable or infrastructure. The existing migration job applies `20261228100000_add_mcp_oauth` (four new tables, nothing existing is altered) before the new revision serves traffic.

**After deploy.** Add `https://nobrainy.com/api/mcp` in Claude (Settings → Connectors → Add custom connector) and in ChatGPT (developer mode → add a custom MCP server, OAuth), then create a task, save a note, and plan today from each. This is the one check that cannot be made before the endpoint is public, because both assistants call it from their own servers.
