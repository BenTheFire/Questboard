# Bloodstone Questboard — Technology Choices & Trade-Offs

This document evaluates the technology options for **Bloodstone Questboard** based on the requirements in [Documentation.md](./Pre/Documentation.md) and the Phase 1 scope in [MVP.md](./Pre/MVP.md).

**Fixed Foundations (Out of Scope for Evaluation):**
- **Backend Framework:** Django (Python, currently Django 5.2)
- **Primary Database:** PostgreSQL

Every category below evaluates supporting technologies specifically on how well they fit **Django + PostgreSQL** and Bloodstone Questboard's non-negotiable constraints: strict multi-tenant & multi-campaign isolation, low-automation tabletop fidelity, custom `r:[...]` / `[[...]]` editor syntax, 5-mode real-time roll privacy (`PDMP`), classic + printable character sheets, and phone-first usability.

---

## 1. Frontend Architecture

The frontend must support dense interactive views (classic desktop character sheet, touch-friendly mobile sheet, hover/tap stat provenance tooltips, live chat + roll log, initiative tracker, and a custom WYSIWYG ↔ Markdown editor).

### Option A: Django Templates + HTMX + Alpine.js (+ Targeted JS Islands)
Server-rendered HTML fragments via HTMX, lightweight UI state (tabs, modals, tooltips, mobile drawers) via Alpine.js, and bundled JS islands strictly where needed (the WYSIWYG editor and WebSocket/SSE client).

- **Pros:**
  - Maximum velocity with Django: leverages Django templates, forms, CSRF, URL routing (`/g/{group-slug}/...`), and server-side RBAC directly with zero API duplication.
  - Naturally enforces tenant and visibility boundaries because HTML is rendered server-side per user/role (harder to accidentally leak `DM-Only` or `PDMP` JSON payloads to the client).
  - Minimal JavaScript build complexity and fast initial page loads on mobile devices.
  - Works seamlessly with Django's built-in sessions and `django-allauth`.
- **Cons:**
  - Complex client-side interactions (rich text editor with `[[...]]` autocomplete popovers, live initiative drag-and-drop reordering, instant optimistic modifier updates on character sheets) still require custom JS islands, creating a split mental model.
  - Managing reusable UI primitives (accessible hover/tap tooltips for modifier breakdowns and `[[...]]` preview cards) is more manual than in a full component framework.
  - If a native mobile app is ever desired later, a separate JSON API will still need to be built.

### Option B: Decoupled SPA — React (Vite) + Django API
Django serves a typed JSON API (via Django Ninja or DRF), while React handles all routing, state management, character sheet rendering, and real-time UI.

- **Pros:**
  - Best-in-class ecosystem for rich interactive UIs: TipTap/ProseMirror, Floating UI (hover/tap stat breakdowns & mention cards), drag-and-drop initiative trackers, and accessible component libraries.
  - Instant, fluid UX on character sheets (toggling equipped items, spending spell slots, switching mobile sheet tabs) and persistent chat/roll-log drawers across navigation.
  - Clean separation makes future third-party integrations or mobile clients straightforward.
- **Cons:**
  - Highest upfront and ongoing complexity: two codebases, duplicate routing (`/g/{group-slug}/...`), auth/CSRF/CORS setup, and client-side cache invalidation.
  - Easy to leak sensitive fields if serializers aren't strictly scoped per role (e.g., `DM-Only` notes or `PDMP` results).
  - Slower Phase 1 MVP delivery for a small team compared to server-rendered Django.

### Option C: Hybrid Monolith — Inertia.js (`inertia-django`) + Vue 3 or React
Django views remain the sole router and controller, passing JSON props directly to Vue/React page components instead of rendering HTML templates.

- **Pros:**
  - Eliminates the need to build and maintain a full REST/GraphQL API, client-side router, or token auth—standard Django views, sessions, and RBAC decorators still drive everything.
  - Gives full React/Vue component ergonomics for the character sheet, WYSIWYG editor, tooltips, and real-time chat without mixing HTMX + JS islands.
- **Cons:**
  - `inertia-django` has a smaller community than Inertia for Laravel; fewer Django-specific tutorials and third-party packages.
  - Still requires a Node/Vite build pipeline and frontend framework proficiency.
  - Print views and SEO/static pages require minor extra handling (though Bloodstone is auth-gated, so SEO is irrelevant).

> **Fit Summary:** **HTMX + Alpine.js** is fastest to MVP if the team is strongly Python/Django-focused; **Inertia.js + React/Vue** or **React SPA** pays off heavily in Milestones 3–5 (WYSIWYG editor, provenance tooltips, interactive sheet, and live chat drawer).

---

## 2. CSS & UI Styling System

Must deliver three distinct visual modes: a faithful **classic desktop D&D character sheet**, a **phone-first responsive layout** (no horizontal scroll, large tap targets), and a **clean printable sheet**.

### Option A: Tailwind CSS (optionally + Headless UI / DaisyUI / shadcn)
- **Pros:**
  - Responsive (`sm:`, `md:`, `lg:`) and print (`print:`) utilities make maintaining desktop classic, mobile, and `@media print` layouts in one system very clean.
  - Zero runtime CSS overhead; easy to craft bespoke tabletop aesthetics (parchment/ink borders, stat boxes, badges for `SRD` / `Group` / `Campaign` / `Deprecated`) without fighting opinionated framework themes.
  - Pairs well with Floating UI for hover/tap provenance tooltips and `[[...]]` preview cards.
- **Cons:**
  - Requires a build step (Vite or Tailwind standalone CLI—standalone CLI avoids Node if using HTMX).
  - Utility classes can get verbose on complex grid layouts like a classic character sheet unless extracted into template partials or components.

### Option B: Bootstrap 5
- **Pros:**
  - Ready-made modals, tabs, tooltips, offcanvas drawers (great for mobile chat/roll log), and form styling out of the box with no build step required.
  - Very fast prototyping for admin queues, submission reviews, and Questboard tables.
- **Cons:**
  - Harder to style a custom classic D&D character sheet without overriding lots of default Bootstrap CSS.
  - Print layout customization is less ergonomic than Tailwind's `print:` variants.

### Option C: Vanilla CSS (Modern CSS Grid/Subgrid + CSS Variables)
- **Pros:**
  - Zero dependencies or build tools; CSS Grid and `@media print` excel at classic multi-column character sheet layouts.
- **Cons:**
  - Slower to build consistent spacing, mobile components, badges, and dark/light theming across the whole app from scratch.

---

## 3. API Layer (for AJAX, Editor Autocomplete, SPA, or Phase 2 Export/Import)

Even in an HTMX architecture, structured JSON endpoints are valuable for `[[...]]` mention autocomplete, dice roll submission, initiative updates, and Phase 2 JSON Library Export/Import.

### Option A: Django Ninja
FastAPI-inspired API framework built on Pydantic v2 and Python type hints.
- **Pros:**
  - Pydantic schemas double as strict validators for complex JSON payloads: declarative modifiers, structured spell/item/creature stats, and Phase 2 versioned Library Export/Import bundles.
  - Automatic OpenAPI/Swagger docs, async support (pairs nicely with Django 5), and noticeably faster & less boilerplate than DRF.
  - Integrates smoothly with Django session auth.
- **Cons:**
  - Smaller third-party package ecosystem than DRF (fewer drop-in packages for complex filtering/pagination, though easy to write).

### Option B: Django REST Framework (DRF)
- **Pros:**
  - Battle-tested industry standard with huge ecosystem (`django-filter`, `drf-spectacular`, browsable API).
  - Rich class-based viewsets and permission classes.
- **Cons:**
  - Heavier boilerplate (serializers + viewsets + routers) and slower serialization than Pydantic v2.
  - Async support is still limited compared to Django Ninja.

### Option C: Standard Django Views (`JsonResponse` / HTML Partials)
- **Pros:**
  - Zero extra dependencies; simplest possible stack if using HTMX + Alpine.js.
- **Cons:**
  - Manual request validation and no auto-generated API schema; grows messy once structured entity stats, roll payloads, and export bundles expand.

---

## 4. Real-Time Layer (Campaign Chat, 5-Mode Roll Log & Initiative Tracker)

**Critical Architectural Constraint:** Because of `DM Private` (players see *"DM rolled"* without formula/result) and `PDMP` (rolling player gets confirmation only, **never** the roll result, while the DM gets the full result), the server **cannot** broadcast one identical event payload to everyone in a campaign. Every event must be filtered per recipient role/user on the server before transmission.

### Option A: Django Channels (WebSockets via ASGI + Redis Channel Layer)
- **Pros:**
  - First-class Django integration: reuses Django auth middleware, sessions, and ORM (via `database_sync_to_async` or Django 5 async ORM).
  - True bidirectional communication: low-latency chat, live rolls, presence indicators, and instant initiative turn updates over one connection.
  - Easy to enforce `PDMP` and `DM Private` isolation in the consumer by routing to role-scoped groups (`campaign_{id}_dm` vs `campaign_{id}_player_{user_id}`) or transforming payloads per connected user in the consumer handler.
- **Cons:**
  - Requires running an ASGI server (Daphne or Uvicorn) plus a channel layer backend (typically Redis) in production.
  - WebSocket reconnection/missed-message catch-up logic must be handled cleanly on flaky mobile connections.

### Option B: Server-Sent Events (SSE) + Standard HTTP `POST`
Clients send chat messages, rolls, and initiative actions via normal Django `POST` endpoints; the server pushes live updates over one-way HTTP `text/event-stream` (via async Django views + Redis Pub/Sub, `django-eventstream`, or PostgreSQL `LISTEN/NOTIFY`).
- **Pros:**
  - Simpler HTTP semantics: works effortlessly with standard Django views, CSRF, HTTP/2, proxies, and HTMX (`hx-ext="sse"`).
  - Built-in browser auto-reconnect with `Last-Event-ID`, which is a huge advantage for mobile players switching apps or losing signal at the table.
  - Per-user filtering is trivial since each SSE stream runs in a scoped user context.
- **Cons:**
  - Still requires an ASGI server (e.g., Uvicorn) so long-lived SSE connections don't block synchronous WSGI workers.
  - Under HTTP/1.1, browsers limit concurrent connections per domain (~6), which can bite users with multiple tabs open (mitigated by HTTP/2).

### Option C: External Real-Time Broker (Centrifugo)
Django publishes events to a lightweight Go-based Centrifugo server that manages all WebSocket/SSE connections.
- **Pros:**
  - Offloads thousands of persistent connections from Python; built-in message history recovery and horizontal scaling.
  - Keeps Django strictly synchronous WSGI if desired.
- **Cons:**
  - Extra infrastructure service to deploy, configure, and keep auth tokens synced with Django—overkill for Phase 1 MVP unless targeting massive concurrent public traffic immediately.

---

## 5. Cache, Broker & Background Task Queue

Needed for: real-time pub/sub (if using Channels/SSE), caching resolved layered rulesets (`Base SRD → Group → Campaign`), rate-limiting invites/rolls, and future Phase 3 tasks (Discord webhooks, scheduled session reminders, heavy PDF exports).

### Option A: Redis (or Valkey) + Huey / Celery
- **Pros:**
  - Single fast in-memory store covers Django caching, Channels/SSE pub/sub, rate limiting, and task brokering.
  - **Valkey** is a 100% open-source, drop-in Redis fork without licensing concerns.
  - **Huey** or **RQ** is much lighter to operate than **Celery** for small-to-medium Django apps; Celery is better if complex task chains/workflows are needed later.
- **Cons:**
  - Adds an extra managed service/container to deploy and monitor from Day 1.

### Option B: PostgreSQL-Only (Postgres Cache + `LISTEN/NOTIFY` + `Procrastinate` or `Django-Q2`)
- **Pros:**
  - Minimal infrastructure: literally just Django + PostgreSQL for Phase 1 MVP—cheaper and simpler to host and run locally on Windows.
  - `Procrastinate` (async, Postgres-native) or `Django-Q2` provides reliable transactional background jobs without Redis.
- **Cons:**
  - `django-channels` does not have an official production-grade PostgreSQL channel layer (though third-party `channels_postgres` exists, it is far less battle-tested than `channels_redis`).
  - Under heavy real-time chat/roll load, Redis/Valkey handles pub/sub and ephemeral cache much better than Postgres.

---

## 6. WYSIWYG ↔ Markdown Editor (with `r:[...]` & `[[...]]`)

Must store canonical Markdown, render **tables**, **boxed read-aloud callouts**, and **DM-only spoiler blocks**, and support custom inline interactive syntax (`r:[...]` roll chips and `[[...]]` mention autocomplete + hover/tap preview cards) on both desktop and mobile.

### Option A: TipTap (Built on ProseMirror)
- **Pros:**
  - Industry-leading extensible rich text framework; supports custom inline nodes/marks (`DiceRollNode`, `EntityMentionNode`), custom block nodes (Read-Aloud Callout, DM-Only Spoiler), and full GFM tables.
  - Built-in `@tiptap/suggestion` plugin makes `[[...]]` live mention autocomplete straightforward.
  - Framework-agnostic core (works with Vanilla JS/Alpine, React, or Vue) and strong mobile editing support via ProseMirror.
- **Cons:**
  - ProseMirror's internal model is JSON/DOM, not native Markdown—round-tripping WYSIWYG ↔ clean Markdown requires `tiptap-markdown` plus custom serializer/parser rules for `r:[...]`, `[[...]]`, callouts, and spoilers.
  - Bundle size is moderate; requires a JS bundler (Vite/esbuild).

### Option B: Milkdown (ProseMirror + Remark)
- **Pros:**
  - Markdown-first by design: parses and serializes through `remark` AST, making clean canonical Markdown round-tripping more natural.
  - Supports GFM tables and custom remark/ProseMirror plugins.
- **Cons:**
  - Smaller community and steeper learning curve when writing custom syntax plugins (both a remark AST plugin *and* a ProseMirror node spec are needed for `r:[...]` and `[[...]]`).
  - Historically more breaking API changes across major versions than TipTap.

### Option C: CodeMirror 6 / EasyMDE (Markdown Source + Live Preview)
- **Pros:**
  - Zero lossy Markdown round-tripping—users edit canonical Markdown directly with syntax highlighting, autocomplete for `[[...]]`, and a split or toggleable live preview.
  - Very lightweight and predictable for complex tables and custom syntax.
- **Cons:**
  - Not a true WYSIWYG editor; non-technical tabletop players and DMs (especially on phones) strongly prefer visual rich text editing over raw Markdown table pipes (`|---|---|`).

### Option D: Lexical (Meta)
- **Pros:**
  - Modern, fast, lightweight, with official Markdown transformers.
- **Cons:**
  - Heavily React-oriented; table editing and custom Markdown block extensions are less mature out-of-the-box than TipTap.

---

## 7. Dice Engine (`r:[...]`) & Server-Side Markdown Pipeline

**Security Rule:** Because `PDMP` rolls must hide results from the rolling player and prevent client-side manipulation, dice evaluation **must run on the Django backend** using a cryptographically fair RNG (`secrets.SystemRandom`).

### 7.1 Dice Expression Parser (`r:[1d20A + 3d4kh2 + @str_mod + @pb | Attack Roll of @player]`)

#### Option A: Custom Lexer + Recursive-Descent Parser (Pure Python)
- **Pros:**
  - Exact 100% control over Bloodstone's custom grammar (`1d20A`/`1d20D`, `kh`/`kl`/`dh`/`dl`, `@vars`, `| Label`, `\r:[...]` escaping, max dice/recursion safety caps to prevent DoS like `999999d100`).
  - Zero external dependencies; easy to unit-test exhaustively and return rich structured breakdown trees (individual rolled faces, kept vs dropped dice, resolved variable values) for the Roll Log UI.
- **Cons:**
  - Must write and maintain ~200–350 lines of parser code and edge-case tests yourself.

#### Option B: Lark (Python Grammar Parser Library)
- **Pros:**
  - Declarative EBNF grammar makes the dice language self-documenting and easy to extend cleanly.
  - Avoids hand-written precedence bugs for arithmetic and nested parentheses.
- **Cons:**
  - Slight extra dependency and learning curve for Lark transformers; still need custom evaluator logic for dice caps and variable interpolation.

#### Option C: `d20` Library (Avrae's Python Dice Roller)
- **Pros:**
  - Purpose-built for D&D 5e with detailed roll breakdowns.
- **Cons:**
  - Syntax differs from Bloodstone's spec (uses `2d20kh1` rather than `1d20A`, lacks native `@var` character interpolation and `| Label` parsing), requiring a preprocessor wrapper anyway.

### 7.2 Server-Side Markdown Rendering & HTML Sanitization
Needed to safely render stored Markdown into HTML (for read views, print sheets, preview cards, and stripping `DM-Only` spoiler blocks server-side before sending HTML to players).

#### Option A: `markdown-it-py` + `nh3`
- **Pros:**
  - `markdown-it-py` is CommonMark/GFM-compliant, fast, and has clean plugin hooks for tables, fenced containers (read-aloud boxes, DM spoilers), and custom inline rules for `r:[...]` chips and `[[...]]` mentions.
  - **`nh3`** is a Rust-powered HTML sanitizer (fast, actively maintained replacement for the deprecated `bleach` library), preventing XSS in user-submitted homebrew and chat.
- **Cons:**
  - Writing custom `markdown-it-py` inline rules requires understanding its token stream API.

#### Option B: `Python-Markdown` + `nh3`
- **Pros:**
  - Mature, widely used in Django tutorials, straightforward regex-based inline/block extension API.
- **Cons:**
  - Not strictly CommonMark-compliant (occasional subtle discrepancies vs JS CommonMark/TipTap rendering).

---

## 8. Authentication, Multi-Tenancy & Permissions (RBAC)

Must support: standard login now + **Discord OAuth in Phase 3**, strict `group_id` and `campaign_id` isolation, 3-scope RBAC (Platform / Group / Campaign), Elevation Lock, and audit-logged Site Moderator access.

### 8.1 Authentication
- **`django-allauth`**
  - **Pros:** Handles email/password, password resets, invite signup flows, and **built-in Discord OAuth** ready for Phase 3 (plus `allauth.headless` if using a decoupled SPA).
  - **Cons:** Template customization and configuration surface area is larger than bare Django auth.
- **Django Built-in Auth (`django.contrib.auth`)**
  - **Pros:** Minimal, zero dependencies for MVP.
  - **Cons:** Requires migrating to `django-allauth` or `social-auth-app-django` in Phase 3 for Discord OAuth anyway.

### 8.2 Multi-Tenancy Strategy (on PostgreSQL)
- **Shared Schema with Mandatory `group_id` Foreign Keys + Scoped QuerySet Managers**
  - **Pros:** Ideal fit for Bloodstone Questboard—Base SRD tables are shared seamlessly across all groups, Group Switcher works cleanly via `/g/{group-slug}/...`, migrations run once, and Site Moderator audit-logged inspections are straightforward.
  - **Cons:** Requires strict discipline (custom managers, middleware context, and automated isolation tests) so a developer never writes an unscoped `.objects.all()` query.
  - *Enhancement:* Can optionally add **PostgreSQL Row-Level Security (RLS)** as defense-in-depth at the DB layer.
- **Schema-per-Tenant (`django-tenants`)**
  - **Pros:** Physical schema isolation per group in PostgreSQL.
  - **Cons:** Poor fit for URL-scoped routing (`/g/{group-slug}/...` vs subdomains), painful migrations at scale, complicates shared Base SRD foreign keys/overrides, and complicates Site Moderator cross-group compliance tooling.

### 8.3 RBAC & Object Permissions
- **Explicit Domain Service / Policy Layer (+ optional `django-rules`)**
  - **Pros:** Bloodstone's permissions are relational and contextual (*"Is user Admin in this Group?"*, *"Is user DM of this specific Campaign?"*, *"Is this RulesetEntry elevated to Group scope?"*). Pure Python policy predicates (or `django-rules` predicates) keep rules like **Elevation Lock** and **Multi-Campaign DM Isolation** crystal clear, fast, and trivially unit-testable without extra DB tables.
  - **Cons:** Must consistently invoke policy checks in every view/API endpoint.
- **`django-guardian` (Row-Level DB Permissions)**
  - **Pros:** Fine-grained per-object permission storage in the DB.
  - **Cons:** Massive permission-row explosion and sync bugs whenever a user joins/leaves a campaign, changes role, or when content is elevated from Campaign to Group scope. Over-engineered for role-based scoping.

---

## 9. Search & Structured Filtering (Layered Ruleset)

Must search across `Base SRD → Group Ruleset → Campaign` while respecting SRD Overwrites, SRD Bans, DM-Only visibility, custom tags, and entity-specific filters (Spell level/school/class, Item rarity/attunement, Creature CR/type/size).

### Option A: Native PostgreSQL Full-Text Search (`tsvector` + `pg_trgm` + `JSONB` GIN Indexes)
Built directly into Django via `django.contrib.postgres.search`.
- **Pros:**
  - Zero extra infrastructure and **zero sync lag**—the instant a DM hides an entry, bans an SRD spell, or elevates content, search results reflect the exact transactional visibility rules.
  - Layered resolution (`Base SRD` overridden/banned by `Group` overridden by `Campaign`) is drastically easier to enforce accurately in SQL joins/CTEs than in an external search index.
  - `pg_trgm` provides typo-tolerant fuzzy search (e.g., `"firebal"` → `"Fireball"`), while `JSONB` + GIN indexes handle entity-specific structured filters (spell school, CR, rarity) cleanly.
- **Cons:**
  - Relevance tuning and advanced faceting (e.g., live facet counts across dozens of fields) require more manual SQL/ORM craftsmanship than a dedicated search engine.

### Option B: Meilisearch or Typesense
- **Pros:**
  - Blazing-fast sub-50ms typo-tolerant search-as-you-type and effortless faceted filtering out of the box.
- **Cons:**
  - **Hard to model layered overrides/bans:** An SRD entry might be visible in Group A, overwritten in Group B, and banned in Campaign C. Duplicating or syncing per-tenant overrides into an external index introduces significant complexity and data-leak risk.
  - Extra service to host and keep synced with PostgreSQL.

---

## 10. Printable Classic Character Sheet & PDF Export

Must export a clean, classic-format tabletop D&D character sheet (`MVP.md` Day 0 Checklist).

### Option A: Browser CSS `@media print` (Dedicated Print Route)
Render a dedicated `/characters/{id}/print` classic HTML/CSS sheet and trigger browser Print / Save as PDF (`window.print()`).
- **Pros:**
  - Zero extra backend dependencies, zero server CPU/memory overhead, and reuses the exact desktop classic sheet layout/templates.
  - Instant rendering; users can print directly or save to PDF from desktop and mobile browsers.
- **Cons:**
  - Minor layout/pagination differences across Chrome, Firefox, and Safari (page breaks, background graphics toggling).

### Option B: WeasyPrint (Python HTML/CSS → PDF)
Generates deterministic server-side PDFs directly from Django HTML/CSS templates.
- **Pros:**
  - Pixel-consistent PDF output across all browsers/OSes with full CSS `@page` control (exact A4/Letter margins, page numbers, repeating headers).
  - Reuses Django templates and CSS; great foundation for Phase 3 custom sheet themes.
- **Cons:**
  - Requires native system libraries (`Pango`, `Cairo`, `GDK-PixBuf`)—straightforward in Linux/Docker containers, slightly annoying to install natively on Windows dev machines.
  - CPU/memory intensive under high concurrency (may want a background job or caching if heavily used).

### Option C: Playwright / Headless Chromium PDF Generation
- **Pros:**
  - Supports 100% of modern CSS (Grid, Subgrid, Flexbox, custom fonts) identically to Chrome—no WeasyPrint CSS subset limitations.
- **Cons:**
  - Heavy memory footprint (~150–300MB per browser instance) and slower cold starts; overkill unless WeasyPrint cannot handle the sheet CSS.

### Option D: Fillable PDF Template (`pypdf` / `ReportLab`)
- **Pros:**
  - Can mirror an iconic vector character sheet layout with exact fixed boxes.
- **Cons:**
  - Rigid fixed field lengths—terrible for long custom homebrew features, variable spell lists, or rich Markdown descriptions.

---

## 11. Audit Logging & Content Revision History

Must provide an immutable `AuditLog` (elevations, deletions, role changes, Site Mod inspections) plus basic revision history for `RulesetEntry` edits.

### Option A: Custom Explicit `AuditLog` Model + `django-simple-history` (for Content Revisions)
- **Pros:**
  - A dedicated, append-only `AuditLog` model written via service functions captures domain-level intent (*"Admin X elevated Spell Y from Campaign A to Group-wide"*, *"SiteMod Z inspected Group W — reason: report #42"*) cleanly and cannot be confused with noisy low-level model diffs.
  - `django-simple-history` transparently tracks field-by-field revisions of `RulesetEntry` and `RulesetOverride` with minimal code.
- **Cons:**
  - Two mechanisms (one for compliance/governance events, one for content versioning), though they serve genuinely distinct purposes.

### Option B: `django-auditlog` (Unified Signal-Based Logging)
- **Pros:**
  - Automatically records model create/update/delete JSON diffs via Django signals.
- **Cons:**
  - Signals miss bulk updates (`QuerySet.update()`), don't naturally capture read-only compliance events (like Site Moderator inspections), and mix security audit trails with routine content edits.

---

## 12. PostgreSQL Driver, Media Storage & Hosting

### 12.1 PostgreSQL Python Driver
- **`psycopg` (v3, `psycopg[binary]` for dev / `psycopg[c]` for prod)**
  - **Pros:** Official modern driver supported natively by Django 5.2, native async support (important for ASGI/SSE/Channels), built-in connection pooling (`psycopg_pool`).
  - **Cons:** None significant for a new Django 5.2 project.
- **`psycopg2-binary`**
  - **Pros:** Legacy ubiquity.
  - **Cons:** Older generation, lacks native async support; no reason to choose it over `psycopg` v3 on a greenfield Django 5.2 project.

### 12.2 Media Storage (Portraits & Content Images)
Must enforce file type/size limits, per-group storage quotas, and Site Mod takedowns. Use **Pillow** on upload to verify real image headers, strip EXIF metadata, resize/compress to WebP, and compute exact byte size for quota tracking.
- **S3-Compatible Object Storage (`django-storages`) — Cloudflare R2 / Backblaze B2 / AWS S3 (MinIO in local dev)**
  - **Pros:** Stateless app deployments, zero egress fees on Cloudflare R2, easy CDN caching, simple hard-deletion for Site Mod takedowns.
  - **Cons:** Slight initial config overhead (bucket, IAM/API keys, CORS).
- **Local Filesystem (`MEDIA_ROOT`)**
  - **Pros:** Zero setup for local development or single-VPS MVP.
  - **Cons:** Breaks on ephemeral PaaS filesystems (Render/Railway/Fly without volumes) and complicates backups/scaling. *(Tip: Use `django-storages` abstraction so dev uses local disk and prod swaps cleanly to R2/S3 via env vars.)*

### 12.3 Hosting & Deployment Target
- **PaaS (Railway / Render / Fly.io)**
  - **Pros:** Fast setup with managed PostgreSQL, managed Redis, automatic HTTPS, and git-push deploys; minimal DevOps burden during MVP.
  - **Cons:** Higher cost per GB of RAM than raw VPS as usage grows; watch out for cold starts or ephemeral disk defaults.
- **Single VPS (Hetzner / DigitalOcean) + Docker Compose + Caddy**
  - **Pros:** Very low predictable monthly cost (e.g., \$6–\$15/mo runs Django ASGI + PostgreSQL + Valkey + Caddy with automatic TLS), full control, zero vendor lock-in.
  - **Cons:** You manage OS updates, automated Postgres backups (e.g., `pg_dump` to R2/B2), and uptime monitoring.

---

## 13. Initial Base SRD Dataset (Day 0 Content Decision)

From `MVP.md` §3, the `ruleset_base` schema supports multiple SRDs, but Phase 1 seeds one base SRD first (with CC-BY-4.0 attribution).

### Option A: SRD 5.1 (2014 Ruleset)
- **Pros:**
  - Largest existing player/DM familiarity and rich, clean open-source structured JSON datasets available (e.g., 5e-bits / Open5e CC-BY-4.0 datasets) to speed up Milestone 2 seeding.
  - Simpler base character sheet rules (no Weapon Masteries or 2024 Origin Feat/Background stat coupling to model on Day 1).
- **Cons:**
  - Older edition; groups migrating to 2024 rules will need SRD 5.2 added in Phase 2.

### Option B: SRD 5.2 (2024 Ruleset)
- **Pros:**
  - Current WotC edition under CC-BY-4.0; future-proofs the default group experience.
  - Modeling 2024 constructs (Species, Backgrounds granting ability bonuses/Origin Feats, Weapon Mastery properties) upfront ensures the schema won't need awkward retrofits later.
- **Cons:**
  - Fewer battle-tested community JSON seed datasets compared to 5.1; slightly more upfront data-modeling and seeding work.

---

## 14. Summary & Recommended Starting Stack

If optimizing for **fastest path to a rock-solid Phase 1 MVP** without painting the architecture into a corner for Phases 2 & 3:

| Decision Area | Recommended Choice | Runner-Up / When to Switch |
| :--- | :--- | :--- |
| **Frontend** | **Django Templates + HTMX + Alpine.js** *(or **Inertia.js + Vue/React** if comfortable in JS)* | **React (Vite) SPA** if you want a full client-side app & plan a mobile app later |
| **Styling** | **Tailwind CSS** (standalone CLI or Vite) | **Bootstrap 5** if prioritizing quick admin UIs over bespoke sheet styling |
| **API Layer** | **Django Ninja** (Pydantic v2 validation) | **Plain Django views** (if pure HTMX) or **DRF** (if already deeply familiar) |
| **Real-Time** | **Django Channels (ASGI/Uvicorn) + Redis/Valkey** | **SSE + HTTP POST** if prioritizing simpler mobile reconnection & HTMX native support |
| **Cache / Broker / Jobs** | **Valkey / Redis** (+ **Huey** when async jobs are needed) | **PostgreSQL-only** (`Procrastinate`) if using SSE and minimizing services |
| **WYSIWYG Editor** | **TipTap (ProseMirror)** with custom `r:[...]` & `[[...]]` nodes | **Milkdown** if strict Markdown-AST fidelity outweighs ecosystem maturity |
| **Dice & Markdown** | **Custom Pure-Python Dice Parser** (`secrets`) + **`markdown-it-py` + `nh3`** | **Lark** for dice grammar if you prefer declarative EBNF |
| **Auth & Permissions** | **`django-allauth`** + **Shared-Schema `group_id`** + **Explicit Policy Layer** | Add **PostgreSQL RLS** later as defense-in-depth |
| **Search** | **PostgreSQL Full-Text (`tsvector`) + `pg_trgm` + `JSONB` GIN** | **Meilisearch** only if scale/faceting outgrows Postgres later |
| **Printable Sheet** | **CSS `@media print`** for MVP → add **WeasyPrint** for deterministic PDF download | **WeasyPrint** directly in Docker from Day 1 |
| **Audit & History** | **Custom Append-Only `AuditLog`** + **`django-simple-history`** | **`django-auditlog`** for uniform signal-based tracking |
| **Driver & Media** | **`psycopg` v3** + **Pillow** + **`django-storages` (Cloudflare R2 / S3)** | Local disk in dev, R2/B2 in prod |
| **Hosting** | **Docker Compose on VPS (Hetzner/DO)** or **Railway / Render** | Depends on budget vs zero-ops preference |
| **Initial SRD** | **SRD 5.1 (2014)** *(or **SRD 5.2** if your Bloodstone group actively plays 2024)* | Design `ruleset_base` & modifier schema to accommodate both from Day 1 |
