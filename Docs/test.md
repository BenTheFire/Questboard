# Bloodstone Questboard — Hands-On Testing Guide

Use this guide to test **everything built so far** (Phase 0 full-stack foundation: Docker PostgreSQL 17 + `pg_trgm`, Valkey 8, Django 5.2 ASGI, Django Ninja, `django-allauth` Headless, Django Channels WebSockets, and the React 19 + TypeScript + Tailwind v4 SPA).

---

## 1. Prerequisites Check

Ensure **Docker Desktop** is running, then verify the local containers from the repository root (`D:\Projects\PyCharm_Projects\Bloodstone-Questboard`):

```powershell
docker compose up -d --wait
docker compose ps
```

Expected: Both `bloodstone-postgres` (port `5433 -> 5432`) and `bloodstone-valkey` (port `6379`) show **`Up ... (healthy)`**.

*(If `.env` does not exist yet, copy `.env.example` to `.env` and ensure `POSTGRES_PORT=5433` and `DATABASE_URL` match your Postgres port.)*

---

## 2. Run the Full Automated Verification Suite

### 2.1 Backend (PostgreSQL 17 + Valkey 8)
Runs Django checks, Ruff linting, Mypy typechecking, and all 10 integration tests (health check, `allauth.headless` CSRF signup/login/logout, `/api/v1/me`, immutable `AuditLog`, tenancy isolation guards, Pillow WebP media validation, authenticated & unauthenticated WebSockets over Valkey, and OpenAPI export):

```powershell
.\venv\Scripts\python.exe backend\manage.py check
.\venv\Scripts\python.exe backend\manage.py migrate
.\venv\Scripts\ruff.exe check backend
.\venv\Scripts\mypy.exe --config-file backend\pyproject.toml backend

$env:USE_REDIS_FOR_TESTS="1"
.\venv\Scripts\pytest.exe -v backend
Remove-Item Env:USE_REDIS_FOR_TESTS
```

Expected: **0 issues** from Django/Ruff/Mypy and **10 passed, 0 warnings** from `pytest`.

### 2.2 Frontend (Lint, Strict Typecheck, Vitest, Production Build)

```powershell
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend run test
npm --prefix frontend run build
```

Expected: All 4 commands exit with code `0`.

---

## 3. Interactive End-to-End Testing in the Browser

Open **two terminals** at the repository root:

### Terminal 1 — Start Django ASGI Backend (Uvicorn)
```powershell
.\venv\Scripts\uvicorn.exe config.asgi:application --app-dir backend --reload --host 127.0.0.1 --port 8000
```

### Terminal 2 — Start React SPA Dev Server (Vite)
```powershell
npm --prefix frontend run dev
```

Now open **`http://127.0.0.1:5173`** in your browser and walk through these manual checks:

### Checklist A — Auth Gate & Account Creation (`django-allauth` Headless)
1. Visiting `http://127.0.0.1:5173/` while logged out automatically redirects you to **`/login`**.
2. Notice the **Discord Login** button slot is present and cleanly disabled until `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` are added in `.env`.
3. Click **Create an account** (`/register`), enter a username, email, and strong password (8+ chars), and submit.
4. You should be signed in via `HttpOnly` session cookie + CSRF and redirected to the **Phase 0 System Hub (`/`)**.
5. Refresh the browser (`F5`) — your session persists cleanly.

### Checklist B — Typed API & Live Infrastructure Verification
1. **Authenticated Session Card (`/api/v1/me`):** Verify your username, email, UUID primary key, and `platform_role` (`user`) appear.
2. **Backend Readiness Card (`/api/v1/health`):** Verify `status: ok`, `PostgreSQL 17: ok`, and `Valkey 8 Cache: ok`.
3. **Interactive API Docs:** Open `http://127.0.0.1:8000/api/v1/docs` in a new tab to browse the auto-generated Django Ninja OpenAPI Swagger UI.

### Checklist C — Live Django Channels WebSocket Round-Trip
1. On the System Hub (`/`), verify the **Live Channels WebSocket (`/ws/system/ping/`)** badge displays **`connected`** (green).
2. Type a custom message into the ping input and click **Send Ping**.
3. Verify a **pong** entry appears immediately below with your message, timestamp, and truncated User UUID — proving your Django session cookie authenticated the WebSocket and routed the message through **Valkey 8**.

### Checklist D — URL-Scoped Routing, Mobile Responsiveness & Print Baseline
1. Click **Group Shell (`/g/bloodstone`)** in the navbar to verify URL-scoped routing (`/g/:groupSlug/*`).
2. Open Browser DevTools (`F12`) → Toggle Device Toolbar → select **iPhone 12 / 390×844**:
   - Confirm **zero horizontal scrolling** across `/`, `/g/bloodstone`, `/login`, and `/register`.
   - Tap the mobile menu button (`☰`) to verify the slide-out mobile nav drawer works cleanly.
3. Back on `/`, click **Test Print Baseline** (or press `Ctrl+P`) to verify navigation chrome hides cleanly (`.no-print`) and cards render in print-friendly ink-on-white formatting.
4. Click **Sign out** → verify you are redirected to `/login` and `/api/v1/me` now returns `401`.

---

## 4. Optional — Run Playwright Browser E2E Tests (Desktop + Mobile)

First-time setup installs Playwright's Chromium binary:

```powershell
npx --prefix frontend playwright install chromium
```

With **Terminal 2** (`npm --prefix frontend run dev`) running, execute:

```powershell
npm --prefix frontend run test:e2e
```

Expected: Both **`desktop-chromium` (1440×900)** and **`mobile-chromium` (390×844)** pass with zero horizontal overflow verified programmatically.

---

## 5. Optional — Test Django Admin & AuditLog Immutability
Create a superuser and inspect `AuditLog` in Django Admin:

```powershell
.\venv\Scripts\python.exe backend\manage.py createsuperuser
```

Visit **`http://127.0.0.1:8000/admin/`** to confirm custom UUID `Users` (`PlatformRole`) and read-only `Audit logs` appear cleanly.
