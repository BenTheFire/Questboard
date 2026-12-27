# Bloodstone Questboard — Foundry VTT v14 Companion & Scheduler Architecture

## 1. Vision & Scope
Bloodstone Questboard is a lightweight, phone-first (`390×844`) and desktop web companion for **Foundry VTT Version 14 (Build 366)** (`dnd5e`, compatible with 5etools / Plutonium-imported actors & items), plus a built-in **World Session Scheduler** with `.ics` calendar export.

- **Foundry VTT is the single source of truth** for character sheets, items, spells, features, active effects, macros, and chat/dice resolution.
- **Bloodstone replaces Groups & Campaigns with Foundry Worlds.** Each Foundry World hosted on the Foundry VM pairs with a `World` record in Bloodstone.
- **24/7 Availability across World Switches:** Because the Foundry VM stays online 24/7 but switches Worlds between tables, Bloodstone caches full computed Actor snapshots, Macros, Chat history, and proxied portraits/icons in PostgreSQL so players can inspect their characters and check/export schedules even when another table's World is currently loaded.
- **Live Two-Way Play:** Whenever a World is active in Foundry and a GM client is connected, players can edit HP/slots/uses/resources, send text messages, trigger native `dnd5e` rolls/item activations, and execute authorized Foundry Macros directly from their phone or PC — attributed to their linked **Foundry User** and **Foundry Actor**.

---

## 2. High-Level Topology

```mermaid
flowchart LR
    Phone["Phone / Desktop Browser\n(React 19 + Tailwind v4)"] <-->|"HTTPS REST + WSS\n(Django Session / Discord OAuth)"| API["Bloodstone ASGI Server\n(Django 5.2 + Ninja + Channels)"]
    API <--> DB["PostgreSQL 17\n(Users, Worlds, Snapshots, Schedule)"]
    API <--> Valkey["Valkey 8\n(Cache + Channel Layer)"]
    Bridge["Foundry VTT v14.366 VM\n(bloodstone-bridge Module)"] <-->|"Outbound WSS + Bridge Token\n(/ws/foundry/bridge/)"| API
```

### Three Components
1. **`foundry-module/bloodstone-bridge/`** — Lightweight Foundry VTT v14 module (`compatibility: { minimum: "14", verified: "14.366" }`) installed on the Foundry VM.
2. **`backend/apps/worlds/` (Foundry Worlds, Linking & Bridge Relay)** — Django models, REST API, asset proxy, and two WebSocket consumers:
   - Bridge Consumer (`/ws/foundry/bridge/`): authenticated with a per-world `bridge_token`, maintains online status, receives snapshots & real-time document hooks, and dispatches two-way commands with correlation IDs.
   - Client Live Consumer (`/ws/worlds/{world_slug}/live/`): authenticated via Django session cookies, streams actor updates, chat messages, and world online/offline status to linked players & DMs.
3. **`backend/apps/scheduler/` (DM & Player Availability Calendar + `.ics` Export)** — World-scoped calendar with strict server-side player-privacy enforcement and RFC 5545 `.ics` export.

---

## 3. Data Model Overview

### 3.1 Database Entity-Relationship Diagram

```mermaid
erDiagram
    USER ||--o{ WORLD_MEMBER : "joins"
    USER ||--o{ WORLD_AVAILABILITY : "marks free days"
    USER ||--o{ SCHEDULED_SESSION : "creates (DM)"
    USER ||--o{ CALENDAR_FEED_TOKEN : "owns feed token"
    USER ||--o{ WORLD_INVITE : "generates"

    FOUNDRY_WORLD ||--o{ WORLD_MEMBER : "has members"
    FOUNDRY_WORLD ||--o{ WORLD_INVITE : "has invites"
    FOUNDRY_WORLD ||--o{ FOUNDRY_USER_SNAPSHOT : "syncs users"
    FOUNDRY_WORLD ||--o{ FOUNDRY_ACTOR_SNAPSHOT : "caches actors"
    FOUNDRY_WORLD ||--o{ FOUNDRY_MACRO_SNAPSHOT : "caches macros"
    FOUNDRY_WORLD ||--o{ FOUNDRY_CHAT_MESSAGE : "caches chat"
    FOUNDRY_WORLD ||--o{ WORLD_AVAILABILITY : "tracks availability"
    FOUNDRY_WORLD ||--o{ SCHEDULED_SESSION : "schedules sessions"

    USER {
        uuid id PK
        string username
        string email
        string platform_role
    }

    FOUNDRY_WORLD {
        uuid id PK
        string slug UK
        string title
        string foundry_world_id
        string foundry_base_url
        string bridge_token_hash
        string system_id
        string core_version
        boolean is_online
        datetime last_synced_at
    }

    WORLD_MEMBER {
        uuid id PK
        uuid world_id FK
        uuid user_id FK
        string role
        string foundry_user_id
        jsonb assigned_actor_ids
        string color
    }

    WORLD_INVITE {
        uuid id PK
        uuid world_id FK
        uuid created_by_id FK
        string token UK
        string default_role
        string prebound_foundry_user_id
        datetime expires_at
    }

    FOUNDRY_USER_SNAPSHOT {
        uuid id PK
        uuid world_id FK
        string foundry_user_id
        string name
        int foundry_role
        string color
        string default_actor_id
        boolean is_active
    }

    FOUNDRY_ACTOR_SNAPSHOT {
        uuid id PK
        uuid world_id FK
        string foundry_actor_id
        string foundry_uuid
        string name
        string actor_type
        string img_path
        jsonb ownership
        jsonb normalized_data
        jsonb raw_summary
        datetime synced_at
    }

    FOUNDRY_MACRO_SNAPSHOT {
        uuid id PK
        uuid world_id FK
        string foundry_macro_id
        string name
        string macro_type
        string img_path
        jsonb ownership
        jsonb hotbar_slots
    }

    FOUNDRY_CHAT_MESSAGE {
        uuid id PK
        uuid world_id FK
        string foundry_message_id
        string author_foundry_user_id
        string speaker_actor_id
        string speaker_alias
        string flavor
        text content_html
        jsonb rolls_summary
        jsonb whisper_user_ids
        boolean is_blind
        datetime timestamp
    }

    WORLD_AVAILABILITY {
        uuid id PK
        uuid world_id FK
        uuid user_id FK
        date date
        string note
    }

    SCHEDULED_SESSION {
        uuid id PK
        uuid world_id FK
        uuid created_by_id FK
        string title
        text description
        datetime start_at
        datetime end_at
        string location
        string status
    }

    CALENDAR_FEED_TOKEN {
        uuid id PK
        uuid user_id FK
        uuid world_id FK
        string token UK
        datetime created_at
    }
```

### 3.2 Auth (Retained)
- `apps.accounts.User` (UUID PK, email/username login + `django-allauth` headless + Discord OAuth ready).

### 3.3 Foundry Worlds & Account Linking (`apps.worlds`)
- **`FoundryWorld`**
  - `id` (UUID), `slug` (unique), `title`, `foundry_world_id` (e.g. `curse-of-strahd`)
  - `foundry_base_url` (internal/public URL on the Foundry VM for asset proxying)
  - `bridge_token_hash` (high-entropy bearer token for the Foundry module; rotatable by DM/Admin)
  - `system_id` (`dnd5e`), `system_version`, `core_version` (`14.366`)
  - `is_online` (boolean, live state based on active bridge connection), `last_synced_at`
- **`WorldMember`**
  - `world` (FK), `user` (FK to Bloodstone `User`), `role` (`dm` | `player`)
  - `foundry_user_id` (nullable `CharField` — Foundry `User._id`, required to post chat/rolls/macros as that Foundry User)
  - `assigned_actor_ids` (`JSONField` list of Foundry `Actor._id`s — supplements Foundry's synced `ownership` map)
  - `color` (display color for scheduler bars, synced from Foundry User color or customizable)
- **`WorldInvite`**
  - Tokenized invite links generated by the World DM (optional pre-bound `foundry_user_id` and `role` so a player joining via invite is linked automatically).
- **`FoundryUserSnapshot`**
  - Synced directory of Foundry `User` documents per World (`foundry_user_id`, `name`, `role`, `color`, `default_actor_id`, `is_active`) so the DM can map Bloodstone accounts to Foundry Users in a dropdown.
- **`FoundryActorSnapshot`**
  - `world` (FK), `foundry_actor_id`, `foundry_uuid`, `name`, `actor_type` (`character`, `npc`, `vehicle`), `img_path`
  - `ownership` (`JSONField` — Foundry `foundry_user_id -> level` map; level `3` = Owner, `2` = Observer)
  - `normalized_data` (`JSONField` — clean mobile-friendly projection: HP/temp/max, AC, speed, init, PB, abilities, saves, skills, senses, currency, spell slots, traits/resistances, grouped items/spells/features with pre-enriched HTML descriptions, Active Effects v2 [`system.changes`], biography)
  - `raw_summary` (`JSONField` — additional metadata/flags from Foundry/Plutonium), `synced_at`
- **`FoundryMacroSnapshot`**
  - `world` (FK), `foundry_macro_id`, `name`, `macro_type` (`chat` | `script`), `img_path`, `ownership`, `command_preview`, `hotbar_slots`
- **`FoundryChatMessage`**
  - Cached recent Foundry `ChatMessage` feed (`foundry_message_id`, `author_foundry_user_id`, `speaker_actor_id`, `speaker_alias`, `flavor`, `content_html`, `rolls_summary`, `whisper_user_ids`, `is_blind`, `timestamp`).
  - Server-side whisper & blind-roll filtering guarantees players never receive GM whispers or other players' secret whispers over REST or WebSockets.

### 3.4 World Availability Scheduler (`apps.scheduler`)
- **`WorldAvailability`**
  - `world` (FK), `user` (FK), `date` (`DateField`), `note` (optional short string)
  - Unique constraint on `(world, user, date)`.
  - Represents DM available days (when `member.role == "dm"`) and Player "Free Days" (when `member.role == "player"`).
- **`ScheduledSession`**
  - `world` (FK), `created_by` (FK), `title`, `description`, `start_at` (`DateTimeField` UTC), `end_at` (`DateTimeField` UTC), `location` (optional Foundry link / voice channel), `status` (`scheduled` | `cancelled`).
- **`CalendarFeedToken`** (optional subscription)
  - Per-user secret token enabling live `.ics` calendar subscriptions in Google/Apple/Outlook calendars alongside direct `.ics` file downloads.

#### Strict Scheduler Privacy & Highlighting Rules
1. **Players** receive:
   - Their own marked Free Days (toggleable with one tap).
   - The DM's marked available days.
   - All Scheduled Sessions assigned by the DM.
   - **Zero visibility** into other players' Free Days (stripped server-side in queries/serializers).
2. **DMs** receive:
   - Everything above, PLUS **all players' Free Days**, rendered as **stacked colored horizontal bars under one another** inside each calendar day.
   - **All-Players-Free Highlight:** Any day where **every active player in the World** has marked themselves free is flagged (`all_players_free: true`) and visually highlighted on the DM's calendar.
   - DMs can assign a session to **any day** (whether or not everyone is free).
3. **`.ics` Export (All Roles):**
   - `GET /api/v1/worlds/{world_slug}/calendar.ics` — full world session calendar download.
   - `GET /api/v1/worlds/{world_slug}/sessions/{session_id}.ics` — single session `.ics` event download.

---

## 4. User Visibility & Access Matrix

All privacy rules are enforced **server-side** in both REST queries and WebSocket broadcasts (never hidden only in CSS/React).

```mermaid
flowchart TD
    subgraph ROLES["User Roles (Scoped Per Foundry World)"]
        DM["World DM"]
        P1["Linked Player (Self)"]
        P2["Other World Player"]
        OUT["Non-Member / Outsider"]
    end

    subgraph ACTORS["Foundry Actors & Macros"]
        A_ALL["All World Actors & Macros\n(PCs, NPCs, All Macros)"]
        A_OWN["Owned / Assigned Actors\n& Accessible Macros\n(via foundry_user_id + ownership)"]
    end

    subgraph CHAT["Foundry Chat & Rolls"]
        C_PUB["Public Messages & Rolls"]
        C_SELF["Whispers To/From Self\n(non-blind)"]
        C_DM["GM Whispers & Blind Rolls"]
    end

    subgraph SCHED["World Scheduler & Calendar"]
        S_SESS["Scheduled Sessions\n+ .ics Export (Single / Full)"]
        S_DM_DAYS["DM Available Days"]
        S_SELF_FREE["Own Free Days\n(Toggleable)"]
        S_ALL_FREE["All Players' Free Days\n(Stacked Colored Bars)\n+ All-Players-Free Highlight"]
    end

    subgraph ADMIN["World Bridge & Admin"]
        W_CFG["Bridge Token, Invites,\nFoundry User/Actor Linking,\nAssign/Cancel Sessions"]
    end

    DM -->|"Read + Live Edit/Roll/Macro"| A_ALL
    DM -->|"Full Visibility"| C_PUB
    DM -->|"Full Visibility"| C_SELF
    DM -->|"Full Visibility"| C_DM
    DM -->|"Read + Manage + .ics"| S_SESS
    DM -->|"Mark / Edit"| S_DM_DAYS
    DM -->|"DM-Only Stacked Bars & Highlight"| S_ALL_FREE
    DM -->|"Full Control"| W_CFG

    P1 -->|"Read 24/7 + Live Edit/Roll/Macro (When Online)"| A_OWN
    P1 -->|"Read + Send as Linked Foundry User"| C_PUB
    P1 -->|"Read + Send"| C_SELF
    P1 -->|"Read + .ics Export"| S_SESS
    P1 -->|"Read"| S_DM_DAYS
    P1 -->|"Read + Toggle Own"| S_SELF_FREE

    P2 -->|"Public Chat Only"| C_PUB
    P2 -->|"Read + .ics Export"| S_SESS
    P2 -->|"Read"| S_DM_DAYS
    P2 -.->|"BLOCKED Server-Side\n(Never Sees P1 Free Days)"| S_SELF_FREE
    P1 -.->|"BLOCKED Server-Side\n(Never Sees GM/Blind)"| C_DM

    OUT -.->|"404 Not Found (HTTP)\n4403 Forbidden (WS)"| A_ALL
```

---

## 5. Data Source Structure & Two-Way Foundry Transfer Paths

### 5.1 Data Source & Sync Structure

Foundry VTT v14.366 owns all canonical game documents and rules evaluation; Bloodstone acts as the **authenticated mobile cache, privacy filter, and command relay**.

```mermaid
flowchart TD
    subgraph FOUNDRY["Foundry VTT v14.366 VM (Authoritative Source of Truth)"]
        F_DB["World LevelDB\n(Actors, Items, Users,\nMacros, ChatMessages)"]
        F_ENG["Foundry Core + dnd5e Engine\n(Derived Stats, Active Effects V2,\nRoll Evaluation, TextEditor.enrichHTML)"]
        F_MOD["bloodstone-bridge Module\n(Active Primary GM Only:\ngame.users.activeGM)"]
        F_ASSETS["Foundry Static Assets\n(Portraits, Item & Spell Icons)"]
        F_DB <--> F_ENG
        F_ENG <--> F_MOD
    end

    subgraph BLOODSTONE["Bloodstone Backend (Django 5.2 ASGI + Channels)"]
        B_BRIDGE["Bridge WS Consumer\n(/ws/foundry/bridge/)\nToken Auth + Command Correlator"]
        B_PG["PostgreSQL 17 Snapshot Store\n(24/7 Readable Across World Switches)"]
        B_VALKEY["Valkey 8 Channel Layer\n(Per-World & Per-User Pub/Sub)"]
        B_API["Ninja REST API + Asset Proxy\n(/api/v1/worlds/...)"]
        B_CLIENT_WS["Client Live WS Consumer\n(/ws/worlds/slug/live/)\nSession Auth + Privacy Filter"]

        B_BRIDGE <--> B_PG
        B_BRIDGE <--> B_VALKEY
        B_API <--> B_PG
        B_API <-->|"Command Dispatch\n(if world.is_online)"| B_BRIDGE
        B_VALKEY <--> B_CLIENT_WS
    end

    subgraph CLIENTS["User Devices (Phone 390x844 & PC)"]
        UI["React 19 SPA\n(Character Sheet, Chat,\nMacro Bar, Scheduler)"]
    end

    F_MOD <-->|"Outbound WSS\n1. Snapshots & Hook Deltas ->\n2. <- Signed Action Commands"| B_BRIDGE
    F_ASSETS -->|"Internal VM Fetch & Cache"| B_API
    B_API <-->|"HTTPS REST\n(Snapshots, Edits, Rolls, .ics)"| UI
    B_CLIENT_WS -->|"Live Push\n(Actor Updates, Chat, Online Status)"| UI
```

### 5.2 Two-Way Action & Result Transfer Paths

```mermaid
sequenceDiagram
    autonumber
    participant Client as Phone / PC Client
    participant API as Bloodstone API + Channels
    participant DB as PostgreSQL Snapshot Cache
    participant Bridge as Foundry v14.366 (bloodstone-bridge)

    rect rgb(30, 41, 59)
        note over Client,Bridge: Path 1 — World Startup & Passive Sync (Foundry -> Bloodstone)
        Bridge->>API: WSS Connect (/ws/foundry/bridge/ + bridge_token)
        API->>DB: Mark World is_online = true
        API-->>Client: WS world.status (online: true)
        Bridge->>API: sync.full (World, Users, Enriched Actors, Macros, Recent Chat)
        API->>DB: Upsert Snapshots (24/7 Cache)
        API-->>Client: WS sync.updated (filtered per user)
    end

    rect rgb(39, 39, 42)
        note over Client,Bridge: Path 2 — Sheet Mutation (actor.update: HP, Spell Slots, Uses, Rests, Conditions)
        Client->>API: POST /worlds/{slug}/actors/{id}/actions (action: actor.update)
        API->>API: Verify WorldMember + Actor Ownership + world.is_online
        API->>Bridge: WS cmd (request_id, type: actor.update, foundry_user_id, actor_id, patch)
        Bridge->>Bridge: Validate allow-list & run actor.update() / item.update() / rest()
        Bridge-->>API: WS cmd.result (request_id, ok: true)
        API-->>Client: HTTP 200 OK (action acknowledged)
        Bridge->>API: Hook updateActor -> actor.snapshot (new computed HP/AC/slots)
        API->>DB: Update FoundryActorSnapshot
        API-->>Client: WS actor.updated (live UI refresh on all authorized devices)
    end

    rect rgb(49, 25, 35)
        note over Client,Bridge: Path 3 — Native Roll / Item Use (actor.roll)
        Client->>API: POST /worlds/{slug}/actors/{id}/actions (action: actor.roll, skill/save/item)
        API->>API: Verify WorldMember + Linked foundry_user_id + Actor Ownership
        API->>Bridge: WS cmd (request_id, type: actor.roll, foundry_user_id, actor_id, payload)
        Bridge->>Bridge: Execute dnd5e roll / item.use() with author=foundry_user_id & speaker=actor
        Bridge-->>API: WS cmd.result (request_id, ok: true, roll_summary)
        API-->>Client: HTTP 200 OK (roll_summary)
        Bridge->>API: Hook createChatMessage -> chat.message (enriched HTML + dice faces)
        API->>DB: Save FoundryChatMessage
        API-->>Client: WS chat.message (filtered by whisper / blind rules)
    end

    rect rgb(28, 45, 40)
        note over Client,Bridge: Path 4 — Chat Message / Formula Roll / Macro (chat.send & macro.execute)
        Client->>API: POST /worlds/{slug}/chat or /macros/{id}/execute
        API->>API: Verify WorldMember + Linked foundry_user_id (+ Macro Ownership)
        API->>Bridge: WS cmd (request_id, type: chat.send or macro.execute, foundry_user_id, actor_id)
        Bridge->>Bridge: ChatMessage.create(author, speaker, rolls) OR macro.execute(actor)
        Bridge-->>API: WS cmd.result (request_id, ok: true / error)
        API-->>Client: HTTP 200 OK (or 400/502 error detail)
        Bridge->>API: Side-effect hooks (createChatMessage / updateActor)
        API->>DB: Persist updated Chat & Actor snapshots
        API-->>Client: WS live broadcast (privacy-filtered)
    end

    rect rgb(63, 33, 24)
        note over Client,Bridge: Path 5 — World Switched / Offline Fallback
        Bridge--xAPI: WSS Disconnect (Foundry switched to another World)
        API->>DB: Mark World is_online = false
        API-->>Client: WS world.status (online: false — Read-Only Snapshot Mode)
        Client->>API: GET /worlds/{slug}/actors/{id} (Read)
        API->>DB: Serve latest FoundryActorSnapshot
        API-->>Client: HTTP 200 OK (Full sheet & items viewable 24/7)
        Client->>API: POST /worlds/{slug}/actors/{id}/actions (Write / Roll)
        API-->>Client: HTTP 503 world_offline ("World is currently offline in Foundry")
    end
```

### 5.3 General Action & Result Reference

| Action Category | Triggered From | Foundry v14 Execution (`bloodstone-bridge`) | Immediate Command Result | Async Hook Side-Effect Synced Back |
| :--- | :--- | :--- | :--- | :--- |
| **`actor.update`** | HP +/-, Temp HP, Death Saves, Spell Slots, Item Uses/Qty/Equip/Attune, Currency, Rests, Conditions | `actor.update(...)`, `item.update(...)`, `actor.shortRest()`, `actor.longRest()`, `actor.toggleStatusEffect(...)` | `{ ok: true }` or `{ ok: false, error }` | `updateActor` / `updateItem` / `ActiveEffect` hook pushes updated `FoundryActorSnapshot` |
| **`actor.roll`** | Ability Test, Saving Throw, Skill Check, Initiative, Death Save, Item/Spell/Feature Use | Native `dnd5e` roll (`actor.rollSkill`, `actor.rollSavingThrow`, `item.use`) with `author: foundry_user_id` & `speaker` | `{ ok: true, total, formula, label }` | `createChatMessage` hook pushes roll card to Bloodstone chat & Foundry VTT (+ 3D dice) |
| **`chat.send`** | Chat text, `/r` dice formula, whisper to DM/player | `await new Roll(...).evaluate()` (if roll) + `ChatMessage.create({ author, speaker, content, rolls, whisper })` | `{ ok: true, foundry_message_id }` | `createChatMessage` hook saves & fans out message (filtered by `whisper_user_ids` / `is_blind`) |
| **`macro.execute`** | Character Macro Bar | Verifies `macro.testUserPermission(foundryUser, "OBSERVER")` then runs `await macro.execute({ actor })` | `{ ok: true }` or `{ ok: false, error }` | Any resulting `createChatMessage` / `updateActor` hooks sync automatically |
| **Read / Browse** | Sheet tabs, Inventory, Spells, Bio, Chat History, Scheduler, `.ics` Export | None (served directly from Bloodstone PostgreSQL cache + Asset Proxy) | `HTTP 200` (works 24/7 even when Foundry switched Worlds) | N/A |

---

## 6. Foundry VTT v14 Build 366 Bridge Module Specification

Location: `foundry-module/bloodstone-bridge/`

- **Manifest (`module.json`):**
  ```json
  {
    "id": "bloodstone-bridge",
    "title": "Bloodstone Companion Bridge",
    "version": "0.1.0",
    "compatibility": { "minimum": "14", "verified": "14.366" },
    "esmodules": ["scripts/bridge.mjs"]
  }
  ```
- **Primary-GM Election:** Only `game.users.activeGM` (the single active primary GM client) maintains the outbound WebSocket connection to avoid duplicate syncs or double-executed commands when multiple GMs are connected.
- **V14-Safe APIs Used:**
  - Enrich item/spell/feature/bio HTML via `foundry.applications.ux.TextEditor.implementation.enrichHTML(...)` (with `TextEditor.enrichHTML` fallback) before pushing snapshots.
  - Read Active Effects V2 via `effect.system?.changes ?? effect.changes ?? []` and `ActiveEffect.registry`.
  - Async dice evaluation (`await new Roll(formula, actor.getRollData()).evaluate()`).
  - Real Foundry attribution on chat/rolls: `ChatMessage.create({ author: foundryUserId, speaker: ChatMessage.getSpeaker({ actor }), content, rolls, whisper })`.
  - Native `dnd5e` rolls (`actor.rollAbilityTest`, `actor.rollSavingThrow`, `actor.rollSkill`, `actor.rollInitiative`, `actor.rollDeathSave`, item/activity rolls) and `macro.execute({ actor, token })` with strict ownership checks against `foundryUserId`.
- **Resilient Sync:**
  - Initial full sync on `ready` + debounced incremental sync on `updateActor`, `createItem`, `updateItem`, `deleteItem`, `createActiveEffect`, `updateActiveEffect`, `deleteActiveEffect`, `createChatMessage`, `updateUser`, `createMacro`, `updateMacro`, `deleteMacro`.
  - Automatic exponential-backoff WebSocket reconnect when the server restarts or worlds switch.

---

## 7. Build Milestones

1. **[x] Milestone 1 — Foundry Worlds, Membership, Account ↔ Foundry User/Actor Linking & Bridge Protocol (`apps.worlds` + `bloodstone-bridge`):**
   - World CRUD, invite links, DM-to-Foundry User/Actor mapping UI, bridge token rotation, `/ws/foundry/bridge/` consumer + snapshot ingestion, asset proxy, and Foundry v14.366 bridge module.
2. **[x] Milestone 2 — Mobile & Desktop Foundry Character Viewer + Live Two-Way Controls:**
   - Phone-first (`390×844`) & desktop sheet rendering synced Foundry `dnd5e` documents (stats, HP/temp HP, AC, skills, saves, spells & slots, inventory & enriched item details, features, active effects, biography) + live two-way HP/slot/resource edits & rests when the World is online (read-only snapshot mode when switched/offline).
3. **[x] Milestone 3 — Live Foundry Chat, Rolls & Macro Execution:**
   - Real-time chat drawer/tab synced with Foundry `ChatMessage`, sending messages/whispers/rolls attributed to the linked Foundry User & Actor, one-tap skill/save/ability/item rolls, and authorized Foundry Macro execution bar.
4. **[x] Milestone 4 — World Availability Scheduler & `.ics` Export (`apps.scheduler`):**
   - Interactive monthly calendar for DMs & Players, strict DM-only stacked player Free-Day bars, All-Players-Free day highlighting, DM session assignment modal, and `.ics` download/export for all users.
