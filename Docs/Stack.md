# Bloodstone Questboard — Technology Stack & Architectural Reasoning

This document defines the locked technology stack for **Bloodstone Questboard** and documents the engineering rationale behind each choice. It is derived from [Documentation.md](./Pre/Documentation.md), [MVP.md](./Pre/MVP.md), and the trade-off analysis in [Choices.md](./Pre/Choices.md).

**Design Mandate:** Bloodstone Questboard is built as a long-lived, large-scale platform for running campaigns, managing layered rulesets, tracking classic character sheets, and coordinating sessions on desktop and mobile. Every choice below prioritizes **long-term architecture quality, strict security/tenant isolation, maintainability, and UX polish** over short-term shortcuts.

---

## 1. High-Level System Architecture

```mermaid
flowchart LR
    Browser["React SPA (Desktop & Mobile)\nVite + TypeScript + Tailwind"]
    Proxy["Reverse Proxy\n(Vite Proxy in Dev / Caddy or Nginx in Prod)"]
    ASGI["Django 5.2 ASGI Server (Uvicorn)"]
    Ninja["Django Ninja REST API\n(/api/v1/*)"]
    Allauth["django-allauth Headless\n(/_allauth/* + Discord OAuth)"]
    Channels["Django Channels\n(/ws/* WebSockets)"]
    PG["PostgreSQL 16/17\n(Data, Full-Text Search, JSONB)"]
    Valkey["Valkey / Redis\n(Channel Layer, Cache, Future Queue)"]
    Storage["Media Storage\n(Local Dev / Cloudflare R2 or S3 Prod)"]

    Browser <-->|"HTTPS + HttpOnly Session Cookie"| Proxy
    Browser <-->|"WSS (Same-Origin Cookie Auth)"| Proxy
    Proxy --> ASGI
    ASGI --> Ninja
    ASGI --> Allauth
    ASGI --> Channels
    Ninja --> PG
    Ninja --> Valkey
    Ninja --> Storage
    Allauth --> PG
    Channels --> PG
    Channels <--> Valkey
```

**Why Same-Origin Proxying Matters:** Serving the React SPA and proxying `/api/*`, `/_allauth/*`, `/ws/*`, and `/media/*` under the same origin (via Vite's dev proxy locally and Caddy/Nginx in production) lets us use **secure `HttpOnly` Django session cookies + CSRF protection** for *both* REST requests and Django Channels WebSockets—avoiding fragile JWT-in-localStorage patterns and awkward WebSocket query-string tokens.

---

## 2. Locked Stack Summary

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Backend Framework** | **Django 5.2** (Python 3.11+) | Core domain models, ORM, migrations, admin, security, business services |
| **ASGI Server** | **Uvicorn** | Runs HTTP (Django Ninja / allauth) and WebSockets (Django Channels) concurrently |
| **Primary Database** | **PostgreSQL 16/17** + **`psycopg` v3** | Relational data, strict tenant scoping, full-text search, trigram fuzzy match, `JSONB` |
| **API Layer** | **Django Ninja** (Pydantic v2) | Typed REST API, strict schema validation, automatic OpenAPI 3.1 spec |
| **Frontend SPA** | **React 19 + TypeScript (strict) + Vite** | Standalone, modular, long-lived single-page application |
| **Frontend State & Routing** | **React Router v7**, **TanStack Query**, **Zustand** | `/g/:groupSlug/...` routing, server cache/sync, lightweight client UI state |
| **API Type Safety** | **`openapi-typescript` + `openapi-fetch`** | Auto-generates TypeScript API types directly from Django Ninja's OpenAPI spec |
| **Styling & UI Primitives** | **Tailwind CSS v4** + **Radix UI / shadcn/ui** + **Floating UI** | Classic sheet layouts, phone-first responsive UI, accessible popovers/tooltips, print CSS |
| **Real-Time Transport** | **Django Channels** + **`channels_redis`** | Live Campaign Chat, 5-mode Roll Log (`PDMP`-safe), and Initiative Tracker |
| **Cache & Message Broker** | **Valkey** (or Redis) | Channels layer, layered ruleset caching, rate limiting, future background task broker |
| **Authentication & Socials** | **`django-allauth`** (**`allauth.headless`**) | Email/password now + turnkey **Discord OAuth2** & social account linking later |
| **WYSIWYG ↔ Markdown Editor** | **TipTap (ProseMirror)** (`@tiptap/react`) | Tables, read-aloud callouts, DM spoilers, custom `r:[...]` & `[[...]]` inline nodes |
| **Server Markdown & Safety** | **`markdown-it-py`** + **`nh3`** | Canonical Markdown parsing, server-side DM-spoiler stripping, Rust-fast XSS sanitization |
| **Dice Engine (`r:[...]`)** | **Custom Pure-Python Engine** (`secrets.SystemRandom`) | Authoritative server-side lexer/parser/evaluator with `@var` interpolation & breakdown trees |
| **Multi-Tenancy & RBAC** | **Shared-Schema `group_id` + Explicit Policy Layer** | Strict tenant & multi-campaign DM isolation, Elevation Lock, testable permission policies |
| **Search & Filtering** | **PostgreSQL `tsvector` + `pg_trgm` + `JSONB` GIN** | Zero-lag search across layered `Base SRD → Group → Campaign` rulesets |
| **Audit & Revision History** | **Custom Append-Only `AuditLog`** + **`django-simple-history`** | Immutable compliance/governance audit log + field-level ruleset entry revisions |
| **Character Sheet Print / PDF** | **CSS `@media print`** (MVP) → **WeasyPrint** (Future) | Clean printable classic sheet on Day 1 without locking out server-side PDF exports later |
| **Media & Image Handling** | **Pillow** + **`django-storages`** (Local Dev / R2 or S3 Prod) | Image validation, EXIF stripping, WebP optimization, per-group storage quota tracking |
| **Initial Base SRD** | **SRD 5.1 (2014, CC-BY-4.0)** | First seeded dataset; `ruleset_base` schema designed to support SRD 5.2 (2024) |
| **Testing & Quality** | **pytest**, **Ruff**, **mypy**, **Vitest**, **Playwright**, **ESLint** | Automated backend, frontend, tenant-isolation, and mobile-viewport E2E verification |

---

## 3. Detailed Technology Choices & Reasoning

### 3.1 Frontend: Standalone React SPA (TypeScript + Vite)
- **Why:** Bloodstone Questboard has rich, stateful desktop and mobile surfaces—a classic D&D character sheet with instant resource toggles and modifier provenance popovers, a persistent live Campaign Chat & Roll Log drawer, a custom WYSIWYG editor with inline dice chips and entity mention autocomplete, and an interactive Initiative Tracker. A standalone React SPA gives us full architectural headroom to grow cleanly over years without fighting server-template workarounds.
- **Supporting Frontend Choices:**
  - **TypeScript (strict mode):** Essential for a large codebase with complex domain objects (declarative modifiers, multi-layer ruleset entries, 5 roll visibility states).
  - **React Router v7:** Cleanly implements URL-scoped multi-tenant routes (`/g/:groupSlug/campaigns/:campaignId/...`) so deep links and multi-tab DM workflows work reliably.
  - **TanStack Query (React Query):** Handles server state caching, background refetching, optimistic UI updates (e.g., spending a spell slot or toggling HP), and clean query-key invalidation scoped by `[groupSlug, campaignId]`.
  - **Zustand:** Minimal, boilerplate-free store strictly for ephemeral client UI state (selected roll mode, open chat/inspector drawers, active mobile sheet tab, WebSocket connection status).
  - **`openapi-typescript` + `openapi-fetch`:** Generates TypeScript types directly from Django Ninja's `/api/v1/openapi.json`. If a backend schema changes, `tsc` immediately flags every affected frontend component at compile time.

### 3.2 Styling & UI: Tailwind CSS v4 + Radix UI / shadcn/ui + Floating UI
- **Why:**
  - **Tailwind CSS** gives fine-grained control to craft a bespoke, authentic tabletop character sheet on desktop while simultaneously delivering crisp phone-first layouts (`sm:`, `md:`, `lg:`) and print rules (`print:`) in a single coherent design system.
  - **Radix UI / shadcn/ui** provides accessible, unstyled-by-default primitives (dialogs, drawers/sheets for mobile, tabs, dropdowns for the Group Switcher, hover cards/popovers for `[[...]]` entity previews and modifier breakdown tooltips) whose source lives directly in our repo—giving full ownership and zero vendor lock-in.
  - **Floating UI** powers reliable viewport-aware positioning for stat breakdown tooltips and mention cards on both desktop hover and mobile tap.

### 3.3 Backend Core & API: Django 5.2 + Django Ninja (Pydantic v2) + Uvicorn
- **Why:**
  - **Django 5.2** provides a mature ORM, rock-solid migrations, security defaults, admin tooling, and growing async support.
  - **Django Ninja** pairs Django with Pydantic v2 validation and clean Python type annotations. This is especially valuable for Bloodstone's structured JSON schemas:
    - Declarative Modifier Engine definitions (`flat`, `min`, `override`, `proficiency`, `conditional`)
    - Structured entity stats (spells, items, creatures)
    - Phase 2 versioned JSON Library Export/Import validation
    - Automatic OpenAPI 3.1 generation feeding our frontend TypeScript client
  - **Uvicorn** runs Django as a unified ASGI application serving both HTTP API requests and Django Channels WebSockets cleanly.

### 3.4 Real-Time Layer: Django Channels + Valkey (Redis)
- **Why:**
  - **Django Channels** integrates natively with Django's auth/session stack and ORM, providing true bidirectional WebSockets for Campaign Chat, the persistent Roll Log, and the Initiative Tracker.
  - **Valkey** (the open-source Redis fork, 100% protocol-compatible with `channels_redis` and `django.core.cache`) powers the Channels layer, caches resolved layered rulesets, supports rate limiting, and is ready to act as a broker for future Phase 2/3 background tasks (e.g., Discord webhooks, session reminders, async PDF rendering via **Celery** or **Huey**).
  - **Roll Privacy Guarantee (`PDMP` & `DM Private`):** Consumers enforce server-side campaign membership on `connect()` and never blindly broadcast a raw roll payload to a single shared channel. Instead, outbound roll payloads are serialized per recipient role/user:
    - `DM Private`: DM receives full formula + breakdown + total; players receive only *"DM rolled"*.
    - `PDMP`: DM receives full roll result and logs it to the DM-only feed; the rolling player receives only a confirmation acknowledgement (never the rolled numbers); other players receive nothing.
    - `Hidden`: Returned only over the rolling user's private response and never persisted or broadcast.

### 3.5 Authentication & Future Discord/Social Integration: `django-allauth` (`allauth.headless`)
- **Why:**
  - **`django-allauth`** is the gold standard for Django authentication with first-party support for **Discord OAuth2** (`allauth.socialaccount.providers.discord`) as well as Google, GitHub, and other social providers.
  - Its built-in **`allauth.headless`** module is designed specifically for standalone SPAs (like our React app): it exposes clean JSON APIs (`/_allauth/browser/v1/...`) for registration, login, logout, password reset, email verification, and OAuth2 social login/account-linking flows using standard Django session cookies and CSRF tokens.
  - **Zero Auth Rewrite Later:** In Phase 1, users sign in with email/password. When Phase 3 enables Discord login (and linking existing accounts to Discord profiles), it is a configuration + UI button addition rather than a painful authentication migration.

### 3.6 Custom Dice Engine (`r:[...]`)
- **Why:** Built as a dedicated, pure-Python module (`apps/dice/`) with zero third-party dice dependencies:
  - **Authoritative Server Execution:** All logged and `PDMP` rolls evaluate exclusively on the Django backend using Python's `secrets.SystemRandom` (CSPRNG) so players cannot inspect `PDMP` results or fudge rolls client-side.
  - **Exact Grammar Fidelity:** Clean two-stage **Lexer → Recursive-Descent Parser → Evaluator** supporting `NdX`, `1d20A`/`1d20D`, `khN`/`klN`/`dhN`/`dlN`, arithmetic `+ - * / (...)`, character variable resolution (`@str_mod`, `@pb`, `@level`, `@spell_dc`, `@player`, etc.), `| Label` interpolation, and `\r:[...]` escaping.
  - **Safety & Transparency:** Enforces hard bounds (max dice count, max die faces, max AST depth) to prevent DoS expressions, and returns a structured JSON roll-breakdown tree (individual die faces, kept vs. dropped markers, resolved variable values) for rich Roll Log rendering.

### 3.7 Rich Editor & Markdown Pipeline: TipTap + `markdown-it-py` + `nh3`
- **Why:**
  - **TipTap (ProseMirror + `@tiptap/react`)** provides a polished, mobile-capable WYSIWYG editor with first-class extensibility for GFM tables, boxed **Read-Aloud Callouts**, **DM-Only Spoiler Blocks**, and custom inline interactive nodes:
    - `r:[...]` clickable dice roll chips
    - `[[...]]` entity mentions with `@tiptap/suggestion` live autocomplete and hover/tap preview cards
  - **Canonical Markdown Storage:** All content persists as clean Markdown in PostgreSQL so data remains portable, diffable in revision history, and ready for Phase 2 JSON Export/Import.
  - **`markdown-it-py` + `nh3` (Backend):** Provides authoritative server-side Markdown parsing, strips `DM-Only` spoiler blocks before serving content to non-DM players (never relying on frontend CSS hiding!), and sanitizes HTML via Rust-backed `nh3` to eliminate XSS risks.

### 3.8 Multi-Tenancy, RBAC & Auditability
- **Shared-Schema Multi-Tenancy (`group_id` + `campaign_id`):** Superior to schema-per-tenant (`django-tenants`) because Base SRD tables are shared seamlessly across all groups, `/g/{group-slug}/...` routing and Group Switching are effortless, migrations run once, and Site Moderator compliance inspections work cleanly.
- **Custom Scoped Managers + Explicit Policy Layer:** Every tenant-scoped model uses custom QuerySet methods (`.for_group(...)`, `.for_campaign(...)`), paired with pure-Python domain policy modules enforcing Platform / Group / Campaign RBAC, **Elevation Lock**, and **Strict Multi-Campaign DM Isolation**. Cross-tenant isolation is verified by automated test suites.
- **Audit & History:**
  - **Custom Append-Only `AuditLog` Model:** Records governance and compliance actions (content elevations, deletions/archives, role changes, bans, Site Mod inspections) via explicit service calls, protected against accidental updates/deletes.
  - **`django-simple-history`:** Tracks field-by-field revision history on `RulesetEntry` and `RulesetOverride` models without cluttering the security `AuditLog`.

### 3.9 Search & Structured Filtering: Native PostgreSQL
- **Why:** Using PostgreSQL's built-in `SearchVector` / `tsvector`, `pg_trgm` (trigram typo tolerance), and `JSONB` GIN indexes (via `django.contrib.postgres`) guarantees **zero sync lag** and exact transactional accuracy when resolving layered visibility (`Base SRD` → `Group Overwrites/Bans` → `Campaign Private/DM-Only`). Adding Meilisearch/Typesense would introduce multi-tenant sync complexity and leak risks for minimal gain at this stage.

### 3.10 Character Sheet Print & Future PDF Export
- **MVP Strategy (CSS `@media print`):** Build a dedicated printable classic sheet view styled with Tailwind `print:` utilities and `@page` CSS rules so users can cleanly print or "Save as PDF" directly from their browser with zero backend PDF infrastructure overhead.
- **Future PDF Export Readiness:** Keep sheet calculation and layout cleanly separated in a structured JSON/HTML representation so adding deterministic server-side PDF export later (via **WeasyPrint** in Docker or **Playwright/Chromium**) slots in cleanly without changing the character data model.

### 3.11 Media Storage, PostgreSQL Driver & Initial SRD
- **`psycopg` v3:** Modern official PostgreSQL driver for Django 5.2 with native async support (critical under ASGI) and connection pooling (`psycopg_pool`).
- **Pillow + `django-storages`:** Validates real image file headers, strips EXIF metadata, converts/optimizes portraits and content images to WebP, tracks exact byte usage per group for quota enforcement, and swaps seamlessly between local disk (dev) and **Cloudflare R2 / S3-compatible object storage** (prod).
- **Initial Base SRD — SRD 5.1 (2014, CC-BY-4.0):** Chosen as the first seeded dataset due to mature, clean CC-BY-4.0 structured datasets and broad player familiarity, while modeling `ruleset_base` cleanly from Day 1 so **SRD 5.2 (2024)** can be seeded in Phase 2 without schema rework.

---

## 4. Target Monorepo Structure

```text
Bloodstone-Questboard/
├── backend/
│   ├── config/                 # Django project config (asgi.py, urls.py, settings/{base,dev,test,prod}.py)
│   ├── apps/
│   │   ├── core/               # Base models, tenant managers, policy helpers, AuditLog
│   │   ├── accounts/           # Custom User model, allauth headless config, platform roles
│   │   ├── groups/             # Groups, invites, bans, members, PlayerProfiles (Phase 1 M1)
│   │   ├── rulesets/           # Base SRD, layered entries, overrides, submissions (Phase 1 M2)
│   │   ├── dice/               # Custom r:[...] lexer, parser, evaluator (Phase 1 M3)
│   │   ├── campaigns/          # Campaigns, campaign roles, DM isolation (Phase 1 M4)
│   │   ├── characters/         # Characters, modifier engine, resources, transfers (Phase 1 M4)
│   │   ├── sessions/           # Real-time Chat, 5-mode Roll Log, Initiative Tracker (Phase 1 M5)
│   │   └── questboard/         # Quest posts, signups, waitlists, rosters (Phase 1 M6)
│   ├── manage.py
│   └── pyproject.toml
├── frontend/
│   ├── src/
│   │   ├── api/                # Generated OpenAPI types + typed fetch client + allauth client
│   │   ├── components/         # Shared UI primitives (shadcn/ui), layout shells, tooltips
│   │   ├── features/           # Feature modules (auth, groups, rulesets, editor, sheet, chat, questboard)
│   │   ├── hooks/              # Shared hooks (WebSocket manager, mobile breakpoints, permissions)
│   │   ├── stores/             # Zustand UI state stores
│   │   └── routes/             # React Router v7 definitions (/g/:groupSlug/...)
│   ├── e2e/                    # Playwright desktop & mobile viewport E2E tests
│   ├── package.json
│   └── vite.config.ts
├── Docs/
│   ├── Pre/                    # Original Documentation.md & MVP.md
│   ├── Phases/                 # Detailed phase implementation plans (Phase_0.md, ...)
│   ├── Choices.md              # Technology evaluation & pros/cons
│   └── Stack.md                # This document
├── docker-compose.yml          # PostgreSQL 16/17 + Valkey for local dev
└── .github/workflows/          # CI pipelines (lint, typecheck, pytest, vitest, build)
```
