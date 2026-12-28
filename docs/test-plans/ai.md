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
