# NoBrainy

> Personal Productivity & Learning Operating System

[![License: GPL-3.0](https://img.shields.io/badge/License-GPL%203.0-blue.svg)](LICENSE)

NoBrainy is a unified platform for thinking, learning, and execution. It combines notes, tasks, book summaries, flashcards, expense tracking, daily planning, goal tracking, and reviews into a single connected system built around the loop: **Capture, Organize, Plan, Execute, Learn, Reflect, Improve.**

Designed for developers, product thinkers, and knowledge workers who want one coherent system instead of multiple disconnected tools. Everything is Markdown-first, cross-linked, and designed for minimal friction.

## The daily loop (October 2026)

NoBrainy now opens on **Today**, a single cockpit that runs the day end to end:

- **Morning**: triage yesterday's leftovers (keep today, move to a date, drop), pick three focus tasks grouped by goal, and read the intent you set the night before.
- **Day**: instant task toggles with optimistic updates, a persisted pomodoro timer whose countdown follows you in the top bar, deep-work minutes on Home.
- **Evening**: a four-step close-the-day flow (stats, three reflection prompts, mood, one intent for tomorrow) that writes the intent straight into tomorrow's plan.
- **Capture anywhere**: `⌘K` command palette (navigate, act, search), `C` for natural-language capture (`Call bank tomorrow #finance !high @Goal`), `G` then a letter to jump, `?` for the shortcut sheet.
- **Feel**: aurora background, glass surfaces, animated dialogs and toasts, page transitions, reduced-motion support, grouped collapsible sidebar with live badges.
- **Phone**: installable PWA, bottom tab bar with a capture button, swipe right to complete.
- **Nudges**: `POST /api/cron/daily` (bearer-protected) generates due, overdue, cards-due, morning-brief, and close-the-day reminders in your timezone.

Every "today" is computed in your timezone (auto-detected from the browser). Contributors: read [`CLAUDE.md`](CLAUDE.md) for the workflow, ledgers under `docs/tasks/`, and plans under `docs/plans/`.

## Features

### Notes

Full Markdown editor with live split-pane preview (resizable divider), syntax-highlighted code blocks, Mermaid.js diagram rendering, GFM support (tables, checkboxes, strikethrough), `[[wiki-links]]` for bi-directional linking with graph view, multi-tag filtering, full-text search, pinning, and soft delete with recovery. Additional features:

- **Slash commands** — type `/` for 20+ commands: headings, lists, code blocks, tables, links, color blocks, dates
- **`/link`** — search and link to other notes (creates graph connections)
- **`/url`** — insert external website links
- **Color blocks** — `:::blue ... :::` for colored background sections (7 colors)
- **Inline colors** — `{red}text{/red}` for colored text
- **Keyboard shortcuts** — Cmd+B/I/U for bold/italic/underline, Cmd+F/H for find/replace
- **Fullscreen mode** — distraction-free writing
- **Scroll sync** — lock editor and preview scroll together
- **Print / Export** — print with optional color toggle, export as .doc

### Tasks

Eisenhower Matrix four-quadrant view, nested subtasks, recurring tasks (RRULE-based), priority levels (Urgent / High / Medium / Low), status tracking, due dates, tag filtering, bulk actions (complete, delete, reprioritize), drag-and-drop reordering, and goal linking. Completed tasks hidden by default with toggle. Sort by priority, due date, or creation date.

### Books

Reading tracker with status management (Want to Read / Reading / Completed), structured fields for summaries, key ideas, favourite quotes, personal learnings, and application notes. Star ratings (1-5), page progress tracking, and Markdown formatting throughout.

### Flashcards

Deck-based flashcard management with SM-2 spaced repetition algorithm. Card types include Q&A, Cloze, Definition, Reflection, and Application. Review mode with difficulty rating (Easy / Medium / Hard / Forgot), automatic scheduling, review session tracking, quiz mode with scoring, and source linking back to notes and books.

### Expense Manager

Full expense tracking with 23+ preset categories (Shopping, Food, EMI, Travel, etc.) plus custom categories with icon and color picker. Features include:

- **Bulk entry** — spreadsheet-style UI with auto-growing rows for fast data entry
- **CSV/TXT import** — import bank statements or SMS transaction exports with auto-categorization (150+ keyword rules)
- **Monthly summary matrix** — category-by-month grid with totals
- **Interactive charts** — monthly bar chart (clickable), category donut, trend lines, top categories
- **AI analysis** — GPT-powered spending insights on the Charts tab
- **Bulk category change** — select multiple transactions and reassign categories
- **Indian Rupee formatting** — ₹1,23,456 number system
- **Filters & sorting** — by date range, category, tags, amount, name

### Inbox

One place for raw thoughts and links. Capture with Shift+Enter or the `inbox:` prefix, then process each capture into a task, note, bookmark, or someday item. Processing is transactional and idempotent; undo removes what it created. Views: To process, Someday, Processed, Archived.

### Tasks

Tasks carry a **planned day** (when you will do it) separately from the **deadline**, plus an estimate, effort (light / steady / deep), context (work / personal), and an optional project. The list defaults to active tasks and pages by 20; the task detail and note editor save through a draft queue with an honest save state (Saved, Unsaved, Saving, Could not save with Retry, Changed elsewhere with Keep mine / Use current).

### Daily Planner

Morning triage of carried-over tasks (plan today / pick a day / drop) that moves the planned day and leaves deadlines alone; top 3 focus tasks with goal and project chips; the day's intent carried in from last night's review; a capacity card (available minutes, buffer, working window) that counts each task once, keeps unknown estimates visible, and offers "Make a smaller day"; time blocks with overlap warnings; Planned for today and Deadlines today sections; AI plan suggestions.

### Focus

Pomodoro timer with an optional intention per block. At zero the timer asks what happened: Completed (checks the task off), Made progress, or Blocked, with a note and a next action that becomes an undated task on the same goal. Sessions and outcomes appear in the evening review and count as practice toward goals.

### Projects

An outcome with one explicit next action, its tasks, and supporting notes, optionally serving a goal. Add-action is idempotent; a finished next action clears itself. Tasks can join a project from the task form, the detail page, or the Inbox.

### Reviews

Guided close-the-day flow: auto-gathered stats (including deep-work sessions with their outcomes), three reflection prompts, mood, and one intent for tomorrow that seeds the next day's plan. A **weekly adjustment** keyed by Monday: Stop / Keep / Try, up to three next-week outcomes, and next week's first action planned onto Monday. Weekly summary with streak.

### Goals and growth

Goals describe what success looks like, can be measured (baseline, target, unit) with the outcome kept separate from task completion, and set a weekly practice target. Dated **evidence** (reflection, practice, rest, skip) with optional sources (notes, books, projects, focus sessions), idempotent and versioned. A book's application note can become a sourced experiment task. Home shows outcome and practice per goal.

### Backup, personal setup, quiet hours

Versioned JSON export of the core workspace (no credentials, no owner ids) and a preview-then-confirm additive import with fresh ids and receipts. Personal defaults (capacity, buffer, working window, default context, chime) seed new day plans. Reminder quiet hours and a close-the-day reminder time are honoured by the nudge scheduler. A Work / Personal / Everything switch in the top bar narrows tasks, projects, and Today without hiding unclassified tasks.

### Bookmarks

Save and organize web links with tags, descriptions, and favicons. Features include:

- **Preview panel** — click a bookmark to preview the site in a side panel (iframe)
- **Search & filter** — by title, tags
- **Pin** important bookmarks
- **Edit inline** — update title, URL, description, tags

### Watchlist (Movies & Shows)

Track movies and TV shows with genre, rating, platform, and status. Features include:

- **IMDB/Google CSV import** — import your existing watchlist with auto-categorization
- **OMDB metadata fetch** — auto-fill posters, genres, directors, plots from OMDB API
- **Star ratings** — 1-5 clickable stars
- **Tabs** — All / Movies / Shows with genre and status filters
- **Bulk metadata update** — fetch details for all new items at once

### Analytics

Dashboard with completion rate charts, productivity breakdowns, activity heatmap, stat cards, and integrated expense analytics (category donut + monthly spending bars).

### AI Features (BYOK — Bring Your Own Key)

Connect your OpenAI API key to unlock:

- **Flashcard generation** from notes and books
- **Note summarization** and key insight extraction
- **Task prioritization** and daily plan suggestions
- **Expense analysis** with spending pattern detection
- **Smart insights** across all modules with selectable date range and module picker
- **Daily review summaries** with mood analysis
- **Auto-categorization** of imported expenses

### Use NoBrainy from Claude or ChatGPT (MCP)

NoBrainy is also a remote [Model Context Protocol](https://modelcontextprotocol.io) server, so an AI assistant can work with your workspace: "add a task for tomorrow", "add an expense: 450 for lunch", "anything from Zepto is Grocery", "save this as a note", "plan my day".

- **Connector address:** `<your NoBrainy URL>/api/mcp`, for example `https://nobrainy.com/api/mcp`. Settings → Claude and ChatGPT opens the AI assistants page (`/settings/assistants`), which shows it with a copy button.
- **Claude:** Settings → Connectors → Add custom connector, paste the address, choose Connect, then Allow.
- **ChatGPT:** turn on developer mode, add a custom MCP server with the address, pick OAuth, then Allow. ChatGPT asks before each change, and some ChatGPT plans allow reading only.
- **Claude Code:** `claude mcp add --transport http nobrainy <your NoBrainy URL>/api/mcp`, then `/mcp` to sign in.

Sign-in is OAuth 2.1 with PKCE against your NoBrainy account; no API key is involved. The assistant gets 24 tools:

| Area     | Tools                                                                                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Today    | `get_today`, `plan_today`, `triage_task`                                                                                                                           |
| Tasks    | `list_tasks`, `get_task`, `create_task`, `update_task`                                                                                                             |
| Notes    | `search_notes`, `get_note`, `create_note`, `update_note`                                                                                                           |
| Inbox    | `capture`, `list_inbox`                                                                                                                                            |
| Expenses | `list_expenses`, `list_expense_categories`, `get_expense_summary`, `add_expense`, `add_expenses`, `update_expense`, `set_expenses_category`, `categorize_expenses` |
| Look-up  | `list_goals`, `list_projects`, `search`                                                                                                                            |

An expense added without a category is filed under Unknown; the assistant tools never pick a category themselves. Categorisation rules are stated in the chat and carried out by `categorize_expenses`, which previews before it changes anything; no rules are stored. No tool deletes anything. The AI assistants page lists the connected apps with a status for each (active, connected, never used, disconnected) and lets you disconnect one; a disconnected app loses access on its next request. The same page shows usage for the last 7, 30, or 90 days: calls, success rate, response times, calls per day, the tools used most, and recent calls. Only the tool name, outcome, and timing of a call are recorded, never what was sent or returned, and records are kept for 90 days. The address is built from `NEXTAUTH_URL`, which must be exactly the public URL people type into the connector.

### Site diagnostics (administrator only)

**Settings > Site diagnostics** shows how the whole site is performing and what has crashed. Everything is collected by the app itself and kept in its own database; nothing is sent to an outside service.

- **Performance**, over 24 hours, 7 days, or 30 days: the five Core Web Vitals (LCP, INP, CLS, FCP, TTFB) at the 75th percentile, rated good, needs improvement, or poor against the previous period; a trend for the chosen metric with a marker where a new release first appears; pages slowest first; and API routes with the server's handler time beside the time the browser waited.
- **Crash reports**: errors caught by an error screen, uncaught errors and unhandled promise rejections in the browser, and errors on the server, grouped when they are the same problem. A group opens to its latest report in full (stack trace, component stack, the page changes and API calls that led up to it, browser, release). Copy a report, download a group's dump or the whole period as JSON, mark a group resolved (it reopens if the crash comes back on another release), or clear everything.

What is stored: timings, HTTP statuses, route patterns such as `/api/tasks/[id]`, error messages, and stack traces. What is not: request or response bodies, query strings, form values, the content of notes, tasks, or expenses, or IP addresses. Performance samples are kept for 30 days and crash reports for 90.

The page and its API are for the site's administrator: the emails in `ADMIN_EMAILS`, or, when that is not set, the first account ever created. Other accounts do not see the link and get `403` from the API. For production, put `ADMIN_EMAILS` in the `.env` that `scripts/deploy.sh` loads; the script passes it to Cloud Run on every deploy.

### Global Search

Universal full-text search across notes, tasks, books, flashcards, and all other modules. Keyword-based search powered by PostgreSQL tsvector with GIN indexes.

### Command Palette & Quick Capture

`⌘K` opens the palette (navigate, actions, live search). `C` opens capture, which understands dates (today, tomorrow, friday, next week, in 3 days, 25/12), `#tags`, `!priority`, `@goal`, and a `note:` prefix, showing chips as you type.

### Cross-Module Linking

Connect notes to tasks, books to flashcard decks, tasks to goals, and more. Link picker modal for easy cross-referencing.

## Tech Stack

| Layer           | Technology                                                                        |
| --------------- | --------------------------------------------------------------------------------- |
| Frontend        | Next.js 14 (App Router), React 18, TypeScript (strict), Tailwind CSS 3, shadcn/ui |
| Design          | Space Grotesk + Space Mono + Inter fonts, retro design system                     |
| Charts          | Recharts                                                                          |
| Editor          | CodeMirror 6, react-markdown, remark-gfm, rehype-highlight, Mermaid.js            |
| State           | Zustand (client UI state), TanStack React Query v5 (server state)                 |
| Backend         | Next.js API Route Handlers                                                        |
| Database        | PostgreSQL 16, Prisma ORM 5                                                       |
| Auth            | NextAuth.js v5 (email/password + Google OAuth)                                    |
| AI              | OpenAI API (GPT-4o-mini / GPT-4o) — user's own key                                |
| Validation      | Zod                                                                               |
| Testing         | Vitest, React Testing Library                                                     |
| Package Manager | pnpm                                                                              |

## Getting Started

### Prerequisites

- Node.js 20+
- pnpm 8+
- PostgreSQL 16+

### Installation

```bash
git clone https://github.com/pranavlpin/no-brainy.git
cd no-brainy
pnpm install
```

### Quick Start

```bash
cp .env.example .env
# Edit .env with your database URL and secrets

npx prisma generate           # Generate Prisma client
npx prisma migrate dev        # Run database migrations
npx prisma db seed             # Seed test data (optional)
pnpm dev                       # Start dev server at localhost:3000
```

### Environment Variables

| Variable                  | Description                                                                        | Required |
| ------------------------- | ---------------------------------------------------------------------------------- | -------- |
| `DATABASE_URL`            | PostgreSQL connection string                                                       | Yes      |
| `NEXTAUTH_URL`            | Base URL (e.g., `http://localhost:3000`)                                           | Yes      |
| `NEXTAUTH_SECRET`         | Random secret — generate with `openssl rand -base64 32`                            | Yes      |
| `GOOGLE_CLIENT_ID`        | Google OAuth client ID                                                             | Optional |
| `GOOGLE_CLIENT_SECRET`    | Google OAuth client secret                                                         | Optional |
| `NEXT_PUBLIC_GA_ID`       | Google Analytics measurement ID                                                    | Optional |
| `OMDB_API_KEY`            | OMDB API key for movie/show metadata ([free](https://www.omdbapi.com/apikey.aspx)) | Optional |
| `CRON_SECRET`             | Bearer token for `POST /api/cron/daily` scheduled nudges                           | Optional |
| `MCP_EXTRA_REDIRECT_URIS` | Extra OAuth redirect URIs allowed to connect to `/api/mcp`, comma-separated        | Optional |
| `ADMIN_EMAILS`            | Emails that may open site diagnostics, comma-separated (default: first account)    | Optional |

## Project Structure

```
src/
├── app/
│   ├── (auth)/              # Login, Register pages
│   ├── (dashboard)/         # All authenticated module pages
│   │   ├── analytics/       # Analytics dashboard
│   │   ├── books/           # Book list and detail
│   │   ├── expenses/        # Expense manager (create, list, summary, charts, categories)
│   │   ├── flashcards/      # Deck list, detail, and review mode
│   │   ├── bookmarks/       # Bookmark manager with preview panel
│   │   ├── goals/           # Goals with task-driven progress
│   │   ├── insights/        # AI-powered insights with module selector
│   │   ├── notes/           # Note list and detail
│   │   ├── planner/         # Daily planner
│   │   ├── reviews/         # Daily and weekly reviews
│   │   ├── search/          # Global search
│   │   ├── settings/        # User settings (API key, sidebar order, preferences)
│   │   ├── tasks/           # Task list and detail
│   │   └── watchlist/       # Movies & shows tracker with IMDB import
│   └── api/                 # API route handlers
├── components/
│   ├── expenses/            # Expense UI (form, list, matrix, charts, import wizard, AI panel)
│   ├── ui/                  # Shared primitives (button, input, select, dialog)
│   └── [module]/            # Module-specific components
├── hooks/                   # React Query hooks per module
├── lib/
│   ├── ai/                  # OpenAI integration, prompts, middleware
│   ├── expenses/            # CSV/TXT parser, category matcher, formatters
│   ├── types/               # TypeScript interfaces per module
│   └── validations/         # Zod schemas per module
└── stores/                  # Zustand stores
```

## Database Schema

PostgreSQL 16 with Prisma ORM. 18 models total.

| Model                               | Description                                                         |
| ----------------------------------- | ------------------------------------------------------------------- |
| `User`                              | Accounts with email, OAuth, timezone, encrypted preferences         |
| `Note` / `NoteLink`                 | Markdown notes with tags, pinning, bi-directional links, graph view |
| `Task` / `TaskLink`                 | Tasks with priority, Eisenhower quadrant, subtasks, recurrence      |
| `Book`                              | Reading tracker with summaries, quotes, ratings, progress           |
| `Deck` / `Flashcard`                | Flashcard decks with SM-2 spaced repetition                         |
| `DayPlan`                           | Daily plans with focus tasks and time blocks                        |
| `DailyReview`                       | Daily reflections with auto-aggregated stats and mood               |
| `Goal`                              | Goal tracking with task-driven progress                             |
| `Bookmark`                          | Saved web links with tags, favicon, pin support                     |
| `WatchlistItem`                     | Movies/shows with genre, rating, status, OMDB metadata              |
| `ExpenseCategory` / `Expense`       | Expense tracking with categories, import, charts                    |
| `Insight`                           | AI-generated insights with type, severity, expiration               |
| `Notification` / `PushSubscription` | In-app and push notifications                                       |

## Deployment

NoBrainy deploys to **GCP Cloud Run** with automated CI/CD via GitHub Actions.

### First-Time GCP Setup

```bash
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
./scripts/setup-gcp.sh
```

### Deploy

```bash
# Manual deploy
NEXT_PUBLIC_GA_ID=G-XXXXX ./scripts/deploy.sh production

# Or via GitHub Actions (push to main)
git push origin main
```

### Self-Hosted (Docker)

```bash
docker build -t nobrainy .
docker run -p 3000:3000 \
  -e DATABASE_URL="postgresql://user:pass@host:5432/nobrainy" \
  -e NEXTAUTH_SECRET="your-secret" \
  -e NEXTAUTH_URL="https://your-domain.com" \
  nobrainy
```

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for detailed deployment guide.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development setup, coding standards, and PR guidelines.

## TODO

- [ ] Forgot password flow (SendGrid integration for password reset emails)
- [ ] Dark mode support (CSS variables defined, `dark:` classes in components — needs `next-themes` + toggle)
- [ ] Multi-theme support (retro, modern, business — [assessment](docs/MODULAR_ARCHITECTURE_SPEC.md))
- [ ] Localisation / i18n (extract strings, Crowdin for community translations)
- [ ] Modular plugin architecture ([spec](docs/MODULAR_ARCHITECTURE_SPEC.md))
- [ ] Stability & UI polish ([sprint plan](docs/STABILITY_SPRINTS.md))

## Security

See [SECURITY.md](SECURITY.md) for reporting vulnerabilities.

## License

This project is licensed under the [GNU General Public License v3.0](LICENSE).

You are free to fork, modify, and distribute this software under the same license. Attribution to the original project is required.
