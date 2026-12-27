# Local Development Environment (Without a Live Foundry VM)

You can develop and test the full two-way Foundry VTT v14.366 workflow locally without needing the real Foundry VM online by using the built-in **Dev Seeder (`seed_dev_world`)** and **Mock Foundry Bridge Simulator (`run_mock_foundry`)**.

---

## 1. Environment File (`.env`)
A local `.env` is configured at the project root (gitignored) with:
- **PostgreSQL 17** via Docker Compose (`DATABASE_URL=postgres://bloodstone:bloodstone_dev_password@127.0.0.1:5433/bloodstone_questboard`, `POSTGRES_PORT=5433`)
- **Valkey 8** via Docker Compose (`VALKEY_URL=redis://127.0.0.1:6379/0`, `CHANNEL_REDIS_URL=redis://127.0.0.1:6379/1`)
- **Frontend origin & CSRF** (`http://localhost:5173`, `http://127.0.0.1:5173`)

---

## 2. One-Time Startup & Seed (With Docker Desktop Running)

```powershell
# 1. Start PostgreSQL 17 & Valkey 8
docker compose up -d

# 2. Apply migrations
.\venv\Scripts\python.exe backend\manage.py migrate

# 3. Seed local dev users, 2 Foundry Worlds, and 5etools-style dnd5e snapshots
.\venv\Scripts\python.exe backend\manage.py seed_dev_world
```

### Seeded Dev Accounts (Password: `bloodstone123!`)
| Username | Email | World Role | Linked Foundry User | Linked Character(s) |
| :--- | :--- | :--- | :--- | :--- |
| `dm` | `dm@bloodstone.dev` | **DM** (both Worlds) | `fu_dm` (Gamemaster) | All actors + DM-only boss NPC |
| `alice` | `alice@bloodstone.dev` | **Player** | `fu_alice` (Alice) | **Lyra Dusk** (Lv 5 Arcane Trickster) / **Seren Starweaver** (Vault of Echoes) |
| `bob` | `bob@bloodstone.dev` | **Player** | `fu_bob` (Bob) | **Thorin Stonebeard** (Lv 5 Oath of Vengeance Paladin) |

### Seeded Worlds & Dev Bridge Tokens
- **`curse-of-bloodstone`** — Token: `bsb_dev_curse_of_bloodstone_local_token_01`
- **`vault-of-echoes`** — Token: `bsb_dev_vault_of_echoes_local_token_02`

---

## 3. Running the 3-Terminal Local Stack

### Terminal 1 — Bloodstone Backend (ASGI + WebSockets on `:8000`)
```powershell
.\venv\Scripts\uvicorn.exe config.asgi:application --app-dir backend --host 127.0.0.1 --port 8000 --reload
```

### Terminal 2 — Frontend SPA (Vite on `:5173`)
```powershell
npm --prefix frontend run dev
```

### Terminal 3 — Mock Foundry VTT v14.366 Bridge + Asset Server (`:30000`)
```powershell
.\venv\Scripts\python.exe backend\manage.py run_mock_foundry --world curse-of-bloodstone
```

What this simulates:
1. Starts a local Foundry asset server on `http://127.0.0.1:30000` serving crisp SVG portraits and item/spell icons through Bloodstone's cached `/api/v1/worlds/{slug}/assets` proxy.
2. Connects outbound to `ws://127.0.0.1:8000/ws/foundry/bridge/` using the exact same `bridge.auth` → `sync.full` → `cmd` / `cmd.result` protocol as `foundry-module/bloodstone-bridge/`.
3. Flips **Curse of Bloodstone** to **`Online in Foundry`** in real time while **Vault of Echoes** stays in **`Offline — Cached Snapshot`** mode.
4. **Testing World Switching:** Press `Ctrl+C` in Terminal 3 (Curse of Bloodstone immediately flips to `Offline — Cached Snapshot`), then run:
   ```powershell
   .\venv\Scripts\python.exe backend\manage.py run_mock_foundry --world vault-of-echoes
   ```

---

## 4. Running Automated Tests Without Docker (Optional)
If Docker Desktop is stopped, backend tests can run against in-memory SQLite + InMemoryChannelLayer:
```powershell
$env:USE_SQLITE_FOR_TESTS="1"; .\venv\Scripts\python.exe -m pytest backend -v
```
