# Phase 0 — Foundation, Scaffolding & Architectural Guardrails

This document defines **Phase 0** for **Bloodstone Questboard** — the engineering groundwork executed *before* Phase 1 feature milestones ([MVP.md](../Pre/MVP.md)) begin.

All technology selections follow [Stack.md](../Stack.md): **Django 5.2 (ASGI) + Django Ninja + Django Channels + `django-allauth` Headless + PostgreSQL + Valkey** on the backend, and **React 19 + TypeScript + Vite + Tailwind CSS + shadcn/ui** on the frontend.

---

## 1. Objective & Philosophy

Because Bloodstone Questboard is designed as a long-lived, multi-tenant platform prioritizing **quality over speed**, Phase 0 establishes:

1. A clean, scalable **monorepo structure** (`backend/` + `frontend/`).
2. One-command **local containerized infrastructure** (PostgreSQL + Valkey).
3. Production-grade **authentication & session/WebSocket plumbing** ready for Discord OAuth later.
4. End-to-end **type safety** between Django Ninja and React via automated OpenAPI TypeScript generation.
5. Reusable **multi-tenancy, RBAC, soft-delete, and immutable audit primitives** so non-negotiable security invariants are enforced by convention from the very first domain model.
6. Automated **testing, linting, typing, and mobile-viewport E2E tooling** in CI from Day 0.

---

## 2. Scope Boundary

### In-Scope (Phase 0)
- Monorepo restructuring (`backend/` + `frontend/`), split Django settings, `.env` configuration.
- `docker-compose.yml` for PostgreSQL (with `pg_trgm`) and Valkey.
- Custom `accounts.User` model (locked in *before* the first persistent migration).
- `django-allauth` + `allauth.headless` cookie-based SPA auth + Discord OAuth2 provider wiring (env-gated).
- Django Ninja API mount (`/api/v1/`), health check, `/api/v1/me`, and OpenAPI schema export.
- Django Channels ASGI setup (`/ws/`) + Valkey channel layer + authenticated WebSocket smoke test.
- `apps/core` architectural primitives: `TimeStampedModel`, `SoftDeleteModel`, `TenantScopedQuerySet`, Policy exception/base layer, and immutable `AuditLog`.
- React + TypeScript + Vite + Tailwind CSS v4 + shadcn/ui + React Router + TanStack Query + Zustand scaffold.
- Same-origin Vite dev proxy (`/api`, `/_allauth`, `/ws`, `/media`) + `openapi-typescript` codegen pipeline.
- Responsive App Shell (desktop layout + phone-first navigation shell + print CSS baseline) and basic Login/Register/Logout flow connected to `allauth.headless`.
- Quality toolchain & GitHub Actions CI (`pytest`, `Ruff`, `mypy`, `ESLint`, `Vitest`, `Playwright`).

### Explicitly Out-of-Scope (Starts in Phase 1)
- Groups, Invite URLs, Group Switcher data, Player Profiles, Group/Campaign RBAC business models (Milestone 1).
- SRD seeding, layered ruleset resolution, submission queue (Milestone 2).
- TipTap WYSIWYG editor, `r:[...]` custom dice engine, `[[...]]` mentions (Milestone 3).
- Campaigns, Character Sheet, Modifier Engine, Transfers (Milestone 4).
- Campaign Chat, 5-mode Roll Log, Initiative Tracker (Milestone 5).
- Questboard & Session Signups (Milestone 6).

---

## 3. Ordered Workstreams

### Workstream 0.1 — Monorepo Structure & Configuration Hygiene
Migrate the initial starter scaffold (`Bloodstone_Questboard/`, `manage.py`) into a clean monorepo layout.

- [x] Move Django project into `backend/` and rename the config module cleanly to `backend/config/` (with `backend/apps/` added to Python path or namespaced as `apps.*`).
- [x] Replace ad-hoc requirements with `backend/pyproject.toml` defining core dependencies, dev dependencies, Ruff rules, mypy config, and pytest settings.
- [x] Split settings into `backend/config/settings/`:
  - `base.py` (shared defaults, installed apps, middleware, timezone `UTC`, `USE_TZ = True`)
  - `dev.py` (DEBUG, local CORS/CSRF trusted origins, console email backend)
  - `test.py` (fast password hasher, isolated test DB/channel settings)
  - `prod.py` (strict security headers, HTTPS cookies, R2/S3 `django-storages` config)
- [x] Adopt `django-environ` (or `pydantic-settings`) so **zero secrets** live in source code; provide a documented `.env.example` at the repo root.
- [x] Update `.gitignore` for Python, Node/Vite, Playwright reports, `.env`, and local media uploads.

---

### Workstream 0.2 — Local Infrastructure (PostgreSQL & Valkey)
Stand up local backing services so development mirrors production behavior (no SQLite drift).

- [x] Create `docker-compose.yml` at the repo root with:
  - **PostgreSQL 16/17** (named volume, health check, dev credentials via `.env`).
  - **Valkey 8** (Redis-compatible, named volume, health check).
- [x] Configure Django `DATABASES` using **`psycopg` v3** (`django.db.backends.postgresql`).
- [x] Create an initial PostgreSQL migration enabling the `pg_trgm` extension (`TrigramExtension`) so fuzzy ruleset search works out of the box in Phase 1.
- [x] Configure Django `CACHES` (`django.core.cache.backends.redis.RedisCache`) and `CHANNEL_LAYERS` (`channels_redis.core.RedisChannelLayer`) pointing to Valkey.
- [x] Verify `python manage.py check` and `python manage.py migrate` succeed cleanly against PostgreSQL *(verified against Docker PostgreSQL 17 + `pg_trgm 1.6` + Valkey 8)*.

---

### Workstream 0.3 — Custom User Model & Discord-Ready Headless Auth
Lock in `AUTH_USER_MODEL` and the SPA auth contract before creating any domain tables.

- [x] Create `backend/apps/accounts/` with a custom `User(AbstractUser)` model:
  - UUID primary key (or `BigAutoField` + indexed `uuid` public identifier—pick one convention consistently across all models; UUIDv4/v7 PKs prevent ID enumeration across tenants).
  - Unique, case-insensitive `email` login support alongside display `username`.
  - `platform_role` field (`USER`, `SITE_MODERATOR`) ready for compliance/audit workflows.
- [x] Install and configure **`django-allauth`** with:
  - `allauth.account` (email/password signup, login, password reset, email verification hooks).
  - `allauth.socialaccount` + `allauth.socialaccount.providers.discord` (configured via `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` env vars, cleanly dormant until Phase 3 credentials are supplied).
  - `allauth.headless` mounted at `/_allauth/` in `browser` mode (HttpOnly session cookies + CSRF token).
- [x] Configure `SESSION_COOKIE_HTTPONLY = True`, `SESSION_COOKIE_SAMESITE = "Lax"`, and `CSRF_COOKIE_SAMESITE = "Lax"` so both HTTP API calls and WebSockets share the exact same authenticated session cleanly.
- [x] Configure `django-cors-headers` strictly for local dev/configurable origins without opening wildcard credentials.

---

### Workstream 0.4 — Django Ninja API & Django Channels (ASGI) Plumbing
Wire the unified ASGI server handling HTTP APIs and WebSockets concurrently.

- [x] Configure `backend/config/asgi.py` with Channels' `ProtocolTypeRouter`:
  - `"http"` → Django ASGI application
  - `"websocket"` → `AllowedHostsOriginValidator(AuthMiddlewareStack(URLRouter(websocket_urlpatterns)))`
- [x] Verify running locally via **Uvicorn**:
  `uvicorn config.asgi:application --reload --host 127.0.0.1 --port 8000`
- [x] Create `backend/config/api.py` mounting a `NinjaAPI` instance at `/api/v1/` with:
  - Session + CSRF authentication (`django_auth`) as the default auth handler.
  - Consistent global exception handlers (mapping domain `PolicyError` → `403`, `NotFoundError` → `404`, Pydantic validation errors → `422`).
  - OpenAPI schema exposed at `/api/v1/openapi.json` (and interactive docs at `/api/v1/docs` in dev).
- [x] Implement initial system endpoints:
  - `GET /api/v1/health` (unauthenticated; checks PostgreSQL + Valkey liveness).
  - `GET /api/v1/me` (authenticated; returns current user summary + `platform_role`).
- [x] Implement a minimal authenticated WebSocket smoke-test consumer at `/ws/system/ping/`:
  - Rejects unauthenticated connections with close code `4401`.
  - Echoes ping messages via the Valkey channel layer to prove ASGI + Session Auth + Valkey work end-to-end.

---

### Workstream 0.5 — Architectural Guardrails (`apps/core`)
Build shared base classes enforcing Bloodstone's non-negotiable invariants from [MVP.md](../Pre/MVP.md) §2 before domain apps are created.

- [x] **Base Models (`apps/core/models.py`):**
  - `UUIDModel` (or shared PK base) + `TimeStampedModel` (`created_at`, `updated_at`).
  - `SoftDeleteModel` (`archived_at`, `archived_by`, `.active()` / `.archived()` queryset helpers) to support non-destructive archiving and `Deprecated` badges.
- [x] **Tenant & Campaign Scoping Helpers (`apps/core/tenancy.py`):**
  - `GroupScopedQuerySet` / `GroupScopedManager` with mandatory `.for_group(group_id)` helper and strict helper utilities to prevent unscoped queries.
  - `CampaignScopedQuerySet` enforcing `.for_campaign(group_id, campaign_id)` so multi-campaign DM isolation is built into the query layer.
- [x] **Domain Policy Base (`apps/core/policies.py`):**
  - Lightweight policy/permission interface + custom exceptions (`TenantIsolationError`, `PermissionDeniedError`, `ElevationLockError`) wired cleanly into Django Ninja error handlers.
- [x] **Immutable `AuditLog` Foundation (`apps/core/audit.py`):**
  - Append-only `AuditLog` model (`actor`, `action`, `group_id`, `campaign_id`, `target_type`, `target_id`, `metadata` JSONB, `reason`, `created_at`).
  - Override `delete()` and disallow mutating updates on `AuditLog` instances/querysets.
  - Provide `record_audit_event(...)` service helper for all future elevation, deletion, role-change, and Site Mod inspection events.
- [x] **Media Upload Validator Stub (`apps/core/media.py`):**
  - Configure `MEDIA_URL` / `MEDIA_ROOT` for dev and `django-storages` settings block for prod.
  - Add reusable Pillow image-validation utility (magic-byte verification, max size limit, EXIF stripping, WebP conversion helper).

---

### Workstream 0.6 — Frontend SPA Scaffold & Type-Safe API Pipeline
Create the standalone React + TypeScript + Tailwind SPA wired to Django.

- [x] Scaffold `frontend/` with **Vite + React 19 + TypeScript (strict mode)**.
- [x] Install and configure:
  - **Tailwind CSS v4** (including custom design tokens/CSS variables for desktop, mobile, and `@media print` baselines).
  - **shadcn/ui** (Radix UI primitives) + **Lucide Icons** *(Floating UI ready to add in Milestone 3 for tooltips/preview cards)*.
  - **React Router v7** (with placeholder route tree: `/login`, `/register`, `/g/:groupSlug/*`).
  - **TanStack Query** (configured with sensible retry/stale defaults and auth-error handling).
  - **Zustand** (initial `useUiStore` for mobile drawer/navigation state).
- [x] Configure `vite.config.ts` dev proxy forwarding `/api`, `/_allauth`, `/ws`, and `/media` to `http://127.0.0.1:8000` (with `ws: true` for `/ws`).
- [x] Set up **OpenAPI → TypeScript generation**:
  - Add `npm run gen:api` script using `openapi-typescript` to generate `frontend/src/api/schema.d.ts` from Django Ninja's OpenAPI spec (exported via `manage.py export_openapi` so CI verifies schema sync without running a server).
  - Create a typed `openapi-fetch` client in `frontend/src/api/client.ts` that automatically sends `credentials: "include"` and attaches the `X-CSRFToken` header from Django's CSRF cookie on mutating requests.
  - Create a thin `frontend/src/api/allauth.ts` client wrapping `allauth.headless` browser endpoints (`config`, `login`, `signup`, `logout`).
- [x] Build the initial **Responsive App Shell**:
  - Desktop top navigation skeleton (with placeholder Group Switcher slot) and mobile phone-first navigation bar/drawer (tested at `390×844` with zero horizontal overflow).
  - Working Login, Registration, and Logout screens backed by `allauth.headless`.
  - Authenticated landing/status view displaying the logged-in user from `/api/v1/me`, `/api/v1/health`, and a live interactive WebSocket ping/pong tester connected to `/ws/system/ping/`.

---

### Workstream 0.7 — Testing, Linting, Typing & CI Pipeline
Lock in automated quality gates while the codebase is small and clean.

- [x] **Backend Quality:**
  - Configure `pytest`, `pytest-django`, `pytest-asyncio`, and `factory-boy`.
  - Configure **Ruff** (linting + formatting) and **mypy** (with `django-stubs`).
  - Write Phase 0 baseline tests:
    - `GET /api/v1/health` returns `200` with DB + Valkey OK.
    - `allauth.headless` register → login → `/api/v1/me` → logout flow works with cookies + CSRF.
    - Unauthenticated `/ws/system/ping/` is rejected; authenticated user connects and receives channel-layer echo.
    - `AuditLog` refuses updates and deletes.
- [x] **Frontend Quality:**
  - Configure **ESLint** (strict TypeScript + React Hooks rules) and **Prettier**.
  - Configure **Vitest** + React Testing Library for unit/component tests.
  - Configure **Playwright** with two default projects:
    - `desktop-chromium` (`1440×900`)
    - `mobile-chromium` (`390×844` touch viewport — asserting zero horizontal overflow on core views)
  - Write Playwright smoke tests verifying login/register rendering and zero horizontal overflow on desktop & mobile.
- [x] **CI Workflow (`.github/workflows/ci.yml`):**
  - Backend job: Postgres + Valkey service containers → `ruff check` → `mypy` → `pytest` → verify OpenAPI schema has no uncommitted drift.
  - Frontend job: `eslint` → `tsc --noEmit` → `vitest run` → `vite build`.
- [x] **Developer Ergonomics:**
  - Add root `README.md` and `Docs/test.md` documenting local setup, dev servers, `gen:api`, and manual/automated testing steps.

---

### Workstream 0.8 — Pre-Phase-1 Technical Alignment Notes
Quick documentation/design artifacts to finalize before Milestone 1 & 2 begin:

- [x] **SRD 5.1 Attribution:** Official CC-BY-4.0 attribution notice text added to `backend/apps/core/constants.py` and rendered in the frontend `AppShell` footer.
- [x] **Markdown Custom Syntax Contract:** Locked canonical Markdown syntax for `:::readaloud`, `:::dm-only`, `r:[...]`, `\r:[...]`, and `[[...]]` in [Docs/Markdown_Syntax.md](../Markdown_Syntax.md).

---

## 4. Phase 0 Definition of Done (Acceptance Checklist)

Phase 0 is complete—and **Phase 1, Milestone 1** can begin—only when every item below passes:

- [x] `docker compose up -d` starts PostgreSQL (with `pg_trgm`) and Valkey cleanly from scratch.
- [x] `backend/` runs under Uvicorn (ASGI) with zero hardcoded secrets, custom `accounts.User` migrated on PostgreSQL, and `GET /api/v1/health` passing.
- [x] `django-allauth` headless registration, login, session persistence, CSRF protection, and logout work end-to-end from the React SPA, with Discord OAuth2 provider wired and ready for credentials.
- [x] Authenticated WebSocket connection (`/ws/system/ping/`) authenticates via the Django session cookie and round-trips through Valkey; unauthenticated connections are rejected.
- [x] `npm run gen:api` regenerates `frontend/src/api/schema.d.ts` cleanly from Django Ninja's OpenAPI schema, and `tsc --noEmit` passes with zero errors.
- [x] `apps/core` provides tested `SoftDeleteModel`, `GroupScopedQuerySet` / `CampaignScopedQuerySet`, Policy exception handlers, and append-only `AuditLog`.
- [x] Frontend responsive shell renders cleanly on both desktop (`1440×900`) and mobile (`390×844`) with zero horizontal overflow, and includes a clean `@media print` baseline.
- [x] Backend (`ruff`, `mypy`, `pytest`) and frontend (`eslint`, `tsc`, `vitest`, `vite build`) all pass locally and are wired into `.github/workflows/ci.yml`.
