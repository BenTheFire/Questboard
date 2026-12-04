# Bloodstone Questboard — Frontend Architecture & Phase 0 Documentation

Structured documentation for the standalone **React 19 + TypeScript + Vite + Tailwind CSS v4** frontend under `frontend/`, mirroring the backend documentation in [Docs/backend/Phase_1.md](../backend/Phase_1.md).

---

## 1. Architecture & Same-Origin Proxy Model

The frontend runs as a standalone SPA served by **Vite** (`http://127.0.0.1:5173` in development) and built as static assets behind Caddy/Nginx in production.

In development, `frontend/vite.config.ts` proxies all backend paths under the same browser origin:
- `/api/*` → `http://127.0.0.1:8000` (Django Ninja REST API)
- `/_allauth/*` → `http://127.0.0.1:8000` (`django-allauth` Headless SPA auth)
- `/accounts/*` → `http://127.0.0.1:8000` (Social OAuth2 callbacks, e.g., Discord)
- `/media/*` → `http://127.0.0.1:8000` (User-uploaded media in dev)
- `/ws/*` → `ws://127.0.0.1:8000` (Django Channels WebSockets, `ws: true`)

**Benefit:** Both HTTP API requests and WebSockets automatically authenticate via Django's `HttpOnly` session cookie + `csrftoken` cookie with zero JWT-in-localStorage exposure.

---

## 2. Implemented Module Map (`frontend/src/`)

| Path | Purpose |
| :--- | :--- |
| `src/api/openapi.json` & `src/api/schema.d.ts` | Exported Django Ninja OpenAPI 3.1 schema and auto-generated TypeScript definitions (`npm run gen:api`). Verified for drift in GitHub Actions CI. |
| `src/api/client.ts` | Typed `openapi-fetch` client sending `credentials: "include"` and automatically injecting `X-CSRFToken` on non-GET requests. |
| `src/api/allauth.ts` | Typed wrapper around `/_allauth/browser/v1/*` (`config`, `auth/login`, `auth/signup`, `auth/session` logout) with automatic CSRF bootstrapping and structured `AllauthApiError` parsing. |
| `src/features/auth/` | `useAuth.ts` (TanStack Query hooks for `/api/v1/me` & auth mutations), `LoginPage.tsx` (username/email login + dynamic Discord OAuth button slot), `RegisterPage.tsx`. |
| `src/features/dashboard/DashboardPage.tsx` | Phase 0 System Hub verifying live `/api/v1/me`, `/api/v1/health`, `@media print` baseline, and interactive `/ws/system/ping/` WebSocket ping/pong round-trips. |
| `src/features/groups/GroupPlaceholderPage.tsx` | URL-scoped `/g/:groupSlug/*` route placeholder ready for Phase 1 Milestone 1. |
| `src/components/layout/AppShell.tsx` | Responsive desktop topbar + mobile phone-first drawer (`390×844` zero horizontal overflow), Group Switcher slot, `no-print` chrome hiding, and CC-BY-4.0 SRD attribution footer. |
| `src/components/ui/` | Reusable Tailwind v4 + Radix Slot `Button` and `Card` primitives with ≥44px mobile touch targets. |
| `src/stores/uiStore.ts` | Zustand store for ephemeral UI state (mobile nav drawer). |
| `src/index.css` | Tailwind CSS v4 `@theme` design tokens (crimson & parchment palette), horizontal overflow clip guard, and `@media print` classic print baseline. |

---

## 3. OpenAPI → TypeScript Regeneration Workflow

Whenever a Django Ninja schema or endpoint changes in `backend/`:

```powershell
# 1. Export deterministic OpenAPI JSON from Django
.\venv\Scripts\python.exe backend\manage.py export_openapi --output frontend\src\api\openapi.json

# 2. Regenerate strict TypeScript definitions
npm --prefix frontend run gen:api

# 3. Verify zero TypeScript breakage across the SPA
npm --prefix frontend run typecheck
```

---

## 4. Testing & Quality Gates

- **Unit / Component Tests (`Vitest` + Testing Library):** `frontend/src/__tests__/App.test.tsx`
- **E2E Desktop & Mobile Tests (`Playwright`):** `frontend/playwright.config.ts` (`1440×900` desktop + `390×844` mobile Chromium) + `frontend/e2e/smoke.spec.ts` asserting zero horizontal overflow.
- **Lint & Format:** `ESLint` (`eslint.config.js`), `Prettier` (`.prettierrc`), and strict `tsc --noEmit`.
