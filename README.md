# Bloodstone Questboard

A multi-tenant D&D Content, Character, Campaign, and Session ("Questboard") manager built with **Django 5.2 (ASGI) + Django Ninja + Django Channels + PostgreSQL + Valkey** and a standalone **React + TypeScript + Tailwind CSS** SPA.

See [Docs/Stack.md](./Docs/Stack.md) for the full architecture and [Docs/Phases/Phase_0.md](./Docs/Phases/Phase_0.md) for the foundation plan.

---

## Local Development Setup

### Prerequisites
- Python 3.11+
- Docker Desktop (for local PostgreSQL 17 & Valkey 8)
- Node.js 22+ / npm (for the frontend SPA)

### 1. Environment Variables
Copy the example environment file to `.env`:

```powershell
Copy-Item .env.example .env
```

### 2. Start Backing Services (PostgreSQL + Valkey)
Ensure Docker Desktop is running, then launch the database and cache/channel broker:

```powershell
docker compose up -d
```

### 3. Backend Setup & Run
From the repository root (using the local `venv`):

```powershell
.\venv\Scripts\pip.exe install -e ".\backend[dev]"
.\venv\Scripts\python.exe backend\manage.py migrate
.\venv\Scripts\uvicorn.exe config.asgi:application --app-dir backend --reload --host 127.0.0.1 --port 8000
```

Useful backend URLs:
- Health check: `http://127.0.0.1:8000/api/v1/health`
- Interactive OpenAPI docs: `http://127.0.0.1:8000/api/v1/docs`
- Django Admin: `http://127.0.0.1:8000/admin/`
- Headless Auth API: `http://127.0.0.1:8000/_allauth/browser/v1/config`

### 4. Frontend Setup & Run

```powershell
npm --prefix frontend install
npm --prefix frontend run dev
```

Open **`http://127.0.0.1:5173`** (Vite proxies `/api`, `/_allauth`, `/accounts`, `/media`, and `/ws` directly to Django on port `8000`).

### 5. Verification & Hands-On Testing
See **[Docs/test.md](./Docs/test.md)** for the complete hands-on browser & automated testing walkthrough.

```powershell
# Backend (against Docker PostgreSQL 17 + Valkey 8)
$env:USE_REDIS_FOR_TESTS="1"; .\venv\Scripts\pytest.exe -v backend; Remove-Item Env:USE_REDIS_FOR_TESTS
.\venv\Scripts\ruff.exe check backend
.\venv\Scripts\mypy.exe --config-file backend\pyproject.toml backend

# Frontend
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend run test
npm --prefix frontend run build
```
