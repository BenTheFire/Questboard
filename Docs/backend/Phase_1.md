# Bloodstone Questboard — Backend Architecture & Phase 1 Specification

Structured backend documentation for **Bloodstone Questboard**, covering both the **implemented Phase 0 baseline** and the complete **Phase 1 (MVP) backend specification** derived from [Documentation.md](../Pre/Documentation.md), [MVP.md](../Pre/MVP.md), and [Stack.md](../Stack.md).

---

## 1. Implemented Phase 0 Backend Baseline

The backend lives under `backend/` as a unified **Django 5.2 ASGI** application (`Uvicorn`) serving **Django Ninja** REST APIs, **`django-allauth` Headless** authentication, and **Django Channels** WebSockets over **PostgreSQL 17** (`psycopg` v3) and **Valkey 8**.

| Module | File(s) | Current Responsibility |
| :--- | :--- | :--- |
| **Settings** | `backend/config/settings/{base,dev,test,prod}.py` | 12-factor `django-environ` config, PostgreSQL (`psycopg` v3), Valkey cache & Channels layer, `django-allauth` headless + env-gated Discord OAuth2, HTTPS & S3/R2 prod storage |
| **ASGI / WS** | `backend/config/asgi.py`, `backend/config/routing.py` | `ProtocolTypeRouter` unifying HTTP and session-authenticated WebSockets (`AllowedHostsOriginValidator` + `AuthMiddlewareStack`) |
| **Root API** | `backend/config/api.py`, `backend/config/urls.py` | `NinjaAPI` at `/api/v1/`, global `DomainError` handlers, `GET /api/v1/health`, `/_allauth/` headless routes, `/accounts/` OAuth callbacks |
| **Accounts** | `backend/apps/accounts/{models,api,schemas,admin}.py` | Custom UUID `User` model with `PlatformRole` (`user`, `site_moderator`), `GET /api/v1/me` returning user profile & connected social providers |
| **Core Primitives** | `backend/apps/core/{models,tenancy,policies,audit,media,consumers,constants}.py` | `UUIDModel`, `TimeStampedModel`, `SoftDeleteModel`, immutable `AuditLog` + `record_audit_event()`, `GroupScopedQuerySet`/`CampaignScopedQuerySet`, `DomainError`/`ElevationLockError`/`TenantIsolationError`, Pillow WebP image validator, `SystemPingConsumer` (`/ws/system/ping/`), CC-BY-4.0 SRD 5.1 notice, `export_openapi` command |
| **PostgreSQL Extensions** | `backend/apps/core/migrations/0001_enable_pg_trgm.py` | Idempotent `pg_trgm` extension activation for typo-tolerant search |

---

## 2. Phase 1 Django App Architecture & Dependency Graph

Phase 1 introduces **7 domain apps** under `backend/apps/`, organized as a strict directed acyclic graph (DAG) to prevent circular imports and isolate responsibilities.

```mermaid
flowchart TD
    core["apps.core\n(Base models, Tenancy, Policies, AuditLog, Media)"]
    accounts["apps.accounts\n(Custom User, PlatformRole, allauth)"]
    groups["apps.groups\n(Group, GroupInvite, GroupMember, PlayerProfile, GroupBan)"]
    rulesets["apps.rulesets\n(BaseSRD, RulesetEntry, RulesetOverride, ContentSubmission)"]
    dice["apps.dice\n(Pure-Python r:[...] Lexer, Parser, CSPRNG Evaluator)"]
    campaigns["apps.campaigns\n(Campaign, CampaignMember, DM Isolation)"]
    characters["apps.characters\n(Character, Modifier Engine, Resources, Inventory, Transfers)"]
    sessions["apps.sessions\n(ChatMessage, RollLogEntry, InitiativeTracker, WS Consumers)"]
    questboard["apps.questboard\n(QuestPost, QuestSignup, Waitlists)"]

    accounts --> core
    groups --> accounts
    groups --> core
    rulesets --> groups
    campaigns --> groups
    characters --> campaigns
    characters --> rulesets
    sessions --> campaigns
    sessions --> characters
    sessions --> dice
    questboard --> campaigns
    questboard --> characters
```

### App Conventions (Enforced Across Every App)
Each domain app follows a clean, predictable layout:
- `models.py` — Database models, indexes, constraints, and scoped managers (no heavy business workflows).
- `services.py` — Transactional business operations (`@transaction.atomic`), invariant enforcement, and `record_audit_event(...)` calls.
- `policies.py` — Pure authorization & isolation checks raising `PermissionDeniedError`, `ElevationLockError`, or `TenantIsolationError`.
- `schemas.py` — Pydantic v2 / Django Ninja input & output schemas (source of truth for frontend OpenAPI TypeScript codegen).
- `api.py` — Thin Django Ninja routers delegating to `policies.py` and `services.py`.
- `consumers.py` *(where real-time applies)* — Django Channels async WebSocket consumers.
- `tests/` — Co-located unit, API, policy, and tenant-isolation tests.

---

## 3. Core Domain Data Model & PostgreSQL Design

All models inherit from `UUIDModel` / `TimeStampedModel` (or `SoftDeleteModel` where archiving applies) so primary keys are non-enumerable UUIDs.

### 3.1 `apps.groups` (Milestone 1)

| Model | Key Fields & Constraints | Notes |
| :--- | :--- | :--- |
| `Group` | `slug` (unique, URL-safe), `name`, `description`, `ruleset_base` (`srd_5_1` default), `owner` (FK `User`), `require_invite_approval` (bool), `storage_quota_bytes` (BigInt), `storage_used_bytes` (BigInt) | Top-level tenant boundary (`/g/{group_slug}/...`). |
| `GroupMember` | `group` (FK), `user` (FK), `role` (`owner`, `co_owner`, `admin`, `member`), `status` (`active`, `pending_approval`), `joined_at`. Unique `(group, user)`. | Holds group-level RBAC. One user can belong to many groups with independent roles. |
| `PlayerProfile` | `membership` (OneToOne `GroupMember`), `group` (FK), `nickname`, `pronouns`, `timezone` (IANA string), `availability_notes`, `safety_lines_veils` (JSONB/Text, restricted visibility to Group Admins & Campaign DMs), `metadata` (JSONB) | Per-group player profile; never leaks across groups. |
| `GroupInvite` | `group` (FK), `token` (unique URL-safe cryptographic token), `created_by` (FK `User`), `expires_at` (nullable), `max_uses` (nullable int), `use_count` (int), `revoked_at` (nullable) | Atomic use-count increment (`F("use_count") + 1` with `select_for_update()`). |
| `GroupBan` | `group` (FK), `user` (FK), `banned_by` (FK `User`), `reason`, `revoked_at` (nullable). Partial unique index on `(group, user)` where `revoked_at IS NULL`. | Checked on every invite redemption and group-scoped request. |

### 3.2 `apps.rulesets` (Milestone 2)

| Model | Key Fields & Constraints | Notes |
| :--- | :--- | :--- |
| `BaseSrdEntry` | `ruleset_base` (`srd_5_1`, future `srd_5_2`), `entry_type` (enum: `spell`, `item`, `creature`, `class`, `subclass`, `species`, `background`, `feat`, `condition`, `rule`, `rollable_table`), `slug`, `name`, `body_markdown`, `structured_data` (JSONB), `tags` (ArrayField/JSONB), `search_vector` (`SearchVectorField`). Unique `(ruleset_base, entry_type, slug)`. | Read-only platform baseline seeded via idempotent management command. |
| `RulesetEntry` | Inherits `SoftDeleteModel`. `group` (FK, required), `campaign` (FK, nullable), `visibility_tier` (`group_wide`, `campaign_private`, `dm_only`), `entry_type`, `slug`, `name`, `body_markdown`, `structured_data` (JSONB), `tags` (JSONB), `created_by` (FK), `elevated_at` (nullable), `elevated_by` (nullable FK), `search_vector` (`SearchVectorField`), `history = HistoricalRecords()`. | **Check constraint:** `visibility_tier == 'group_wide'` requires `campaign IS NULL`; `campaign_private` / `dm_only` requires `campaign IS NOT NULL`. **Elevation Lock:** once `visibility_tier == 'group_wide'`, DM edit/archive is rejected with `ElevationLockError`. |
| `RulesetOverride` | Inherits `SoftDeleteModel`. `group` (FK), `campaign` (FK, nullable), `target_base_entry` (nullable FK `BaseSrdEntry`), `target_group_entry` (nullable FK `RulesetEntry`), `override_type` (`overwrite`, `ban`), `patch_name`, `patch_markdown`, `patch_structured_data` (JSONB), `history = HistoricalRecords()`. | **Check constraint:** exactly one of `target_base_entry` or `target_group_entry` is set; a Campaign override can target a Base SRD or Group entry, while a Group override targets Base SRD only. |
| `ContentSubmission` | `group` (FK), `campaign` (FK, nullable), `target_scope` (`group_wide`, `campaign_private`), `submitted_by` (FK), `entry_type`, `title`, `body_markdown`, `structured_data` (JSONB), `tags` (JSONB), `status` (`draft`, `pending_review`, `needs_changes`, `approved`, `rejected`), `reviewer` (nullable FK), `reviewer_feedback` (Text), `approved_entry` (nullable FK `RulesetEntry`). | Supports `Draft → Pending Review → Needs Changes ↔ Pending Review → Approved / Rejected`. Approval atomically creates the target `RulesetEntry`. |

**PostgreSQL Search Indexes:**
- GIN index on `search_vector` (`BaseSrdEntry`, `RulesetEntry`)
- GIN `gin_trgm_ops` index on `name` (powered by `pg_trgm` enabled in Phase 0)
- GIN `jsonb_path_ops` index on `structured_data` for fast structured filtering (Spell `level`/`school`/`concentration`/`ritual`/`classes`; Item `item_type`/`rarity`/`requires_attunement`/`is_magic`; Creature `cr`/`creature_type`/`size`).

### 3.3 `apps.campaigns` (Milestone 4)

| Model | Key Fields & Constraints | Notes |
| :--- | :--- | :--- |
| `Campaign` | Inherits `SoftDeleteModel`. `group` (FK), `slug`, `name`, `synopsis_markdown`, `created_by` (FK), `is_active` (bool). Unique `(group, slug)`. | Strict isolation boundary for characters, campaign-private rules, DM-only prep, chat, roll log, and initiative. |
| `CampaignMember` | `group` (FK), `campaign` (FK), `user` (FK), `role` (`dm`, `player`), `joined_at`. Unique `(campaign, user)`. | Denormalizes `group_id` for single-table tenant guards. A user can be `dm` in Campaign A and `player` in Campaign B simultaneously. |

### 3.4 `apps.characters` (Milestone 4)

| Model | Key Fields & Constraints | Notes |
| :--- | :--- | :--- |
| `Character` | Inherits `SoftDeleteModel`. `group` (FK), `campaign` (nullable FK — `NULL` when in Group Archive), `owner` (FK `User`), `state` (`active`, `archived`), `name`, `portrait` (ImageField), `sheet_data` (JSONB: base ability scores, classes/levels, skills/saves proficiencies, HP/temp/max override, hit dice, death saves, exhaustion, spell slots, custom counters, currency, attunement cap, bio/notes), `modifiers` (JSONB list of declarative modifiers), `inventory` (JSONB or normalized `CharacterItem` table referencing `RulesetEntry`/`BaseSrdEntry` with snapshot fallback for `Deprecated` badges), `notes_markdown`, `dm_private_notes_markdown`. | **Archive:** owner can transition `active → archived` (`campaign = NULL`) freely without DM approval. **DM Read Access:** active campaign's DM has read access to full sheet, inventory, and player notes. |
| `CharacterTransfer` | `group` (FK), `character` (FK), `from_campaign` (nullable FK), `to_campaign` (FK), `requested_by` (FK `User`), `status` (`pending`, `approved`, `rejected`, `cancelled`), `flagged_private_refs` (JSONB list of campaign-private entries attached to the character), `resolution_choices` (JSONB: per-item `adopt` vs `strip`), `reviewed_by` (nullable FK `User`), `reviewed_at`. | Enforces **Receiving-DM Approval** and flags any campaign-private content from `from_campaign` so it never leaks silently into `to_campaign`. |

### 3.5 `apps.sessions` (Milestone 5)

| Model | Key Fields & Constraints | Notes |
| :--- | :--- | :--- |
| `ChatMessage` | `group` (FK), `campaign` (FK), `sender` (FK `User`), `character` (nullable FK `Character`), `body_markdown`, `body_html_sanitized`, `created_at` (indexed `(campaign, -created_at)`). | Persistent campaign-wide chat. |
| `RollLogEntry` | `group` (FK), `campaign` (FK), `roller` (FK `User`), `character` (nullable FK `Character`), `visibility_mode` (`character`, `dm_public`, `dm_private`, `pdmp`), `raw_expression`, `resolved_label`, `total` (Decimal/Int), `breakdown` (JSONB: individual dice faces, kept/dropped flags, resolved `@vars`), `created_at`. | **`hidden` rolls are never persisted.** `visibility_mode` is enforced at query time AND WebSocket serialization time. |
| `InitiativeTracker` | `group` (FK), `campaign` (OneToOne `Campaign`), `round_number` (int), `active_turn_index` (int), `is_active` (bool), `combatants` (JSONB ordered list: `id`, `name`, `source_type` (`pc`/`creature`/`custom`), `source_id`, `initiative`, `hp_current`, `hp_max`, `temp_hp`, `conditions[]`, `is_hidden_from_players`, `notes`). | Lightweight manual tracker — zero automated combat math or targeting. |

### 3.6 `apps.questboard` (Milestone 6)

| Model | Key Fields & Constraints | Notes |
| :--- | :--- | :--- |
| `QuestPost` | Inherits `SoftDeleteModel`. `group` (FK), `campaign` (FK), `posted_by` (FK `User` — Campaign DM), `title`, `synopsis_markdown`, `level_tier`, `seat_cap` (PositiveSmallInt), `scheduled_at` (UTC `DateTimeField`), `duration_minutes`, `rewards_notes`, `status` (`open`, `locked`, `completed`, `cancelled`). | Timezone-aware UTC storage; rendered in each player's local/profile timezone. |
| `QuestSignup` | `group` (FK), `quest_post` (FK), `player` (FK `User`), `character` (nullable FK `Character`), `status` (`confirmed`, `waitlisted`, `pending_approval`, `withdrawn`, `declined`), `waitlist_position` (nullable int), `notes`, `created_at`. Unique active signup per `(quest_post, player)`. | Automatic waitlist promotion when confirmed seats open, with DM roster lock override. |

---

## 4. Layered Ruleset Resolution & Caching Strategy

Content visible in any context resolves deterministically in 3 ordered layers:

1. **Layer 1 — Base SRD (`BaseSrdEntry`):** filtered by `group.ruleset_base`.
2. **Layer 2 — Group Ruleset (`RulesetEntry` where `visibility_tier='group_wide'` + `RulesetOverride` where `campaign IS NULL`):**
   - Adds Group-wide custom entries.
   - Applies Group `overwrite` patches (tagged with source badge `Override`).
   - Removes Group `ban` entries from default catalogs.
3. **Layer 3 — Campaign Layer (`RulesetEntry` + `RulesetOverride` where `campaign_id = active_campaign_id`):**
   - Adds `campaign_private` entries.
   - If the requesting user is the **active campaign's DM**, includes `dm_only` entries; otherwise excludes them strictly in SQL.
   - Applies Campaign `overwrite` and `ban` rules on top of Layers 1 and 2.

### Guarantees & Performance
- **Zero Cross-Campaign Leakage:** Every campaign ruleset query binds `(group_id, campaign_id)` explicitly via `CampaignScopedQuerySet`. Sibling campaign entries are excluded at the SQL `WHERE` clause level.
- **Soft-Delete Integrity:** Archiving a `RulesetEntry` sets `archived_at` instead of deleting the row. New searches filter `.active()`, while existing `Character` references resolve the archived entry with `is_deprecated: true` so sheets never break.
- **Valkey Caching:** Resolved group/campaign lookup tables for `[[...]]` autocomplete and hover cards are cached in Valkey under versioned keys (`ruleset:v{group_rev}:g:{group_id}:c:{campaign_id}:dm:{0|1}`) and bumped on any entry/override write.

---

## 5. Custom Dice Engine (`apps.dice`) & Server Markdown Pipeline

### 5.1 Authoritative Dice Engine (`backend/apps/dice/`)
All `r:[...]` evaluations execute exclusively on the backend using `secrets.SystemRandom` (CSPRNG).

- **Architecture:**
  1. `lexer.py` — Tokenizes dice (`NdX`, `1d20A`, `1d20D`), keep/drop modifiers (`khN`, `klN`, `dhN`, `dlN`), operators (`+`, `-`, `*`, `/`, `(`, `)`), variables (`@[a-z_]+`), and label separator (`| ...`). Respects `\r:[...]` escaping during Markdown extraction.
  2. `parser.py` — Pure-Python recursive-descent parser enforcing standard operator precedence and strict safety limits (e.g., max 100 dice per term, max 1000 sides, max 32 AST nodes, max expression length 256 chars, division-by-zero protection).
  3. `evaluator.py` — Resolves `@str_mod`, `@dex_mod`, `@con_mod`, `@int_mod`, `@wis_mod`, `@cha_mod`, `@pb`, `@level`, `@spell_dc`, `@spell_mod`, `@ac`, `@player`, `@char` from the active `Character` context (calculated by the Declarative Modifier Engine), executes dice rolls, and outputs a structured `RollResult`:
     ```json
     {
       "raw": "1d20A + 3d4kh2 + @str_mod + @pb | Attack Roll of @player",
       "label": "Attack Roll of Kael",
       "total": 26,
       "terms": [
         {"kind": "dice", "expr": "1d20A", "rolls": [{"value": 14, "kept": true}, {"value": 6, "kept": false}], "subtotal": 14},
         {"kind": "dice", "expr": "3d4kh2", "rolls": [{"value": 4, "kept": true}, {"value": 3, "kept": true}, {"value": 1, "kept": false}], "subtotal": 7},
         {"kind": "var", "name": "@str_mod", "value": 3},
         {"kind": "var", "name": "@pb", "value": 2}
       ]
     }
     ```

### 5.2 Server-Side Markdown Rendering (`markdown-it-py` + `nh3`)
- Stored canonically as Markdown.
- Before rendering or returning Markdown/HTML to non-DM users, the backend strips `:::dm-only ... :::` blocks at the AST/token layer—never relying on client-side CSS hiding.
- Renders GFM tables, `:::readaloud` callout blocks, clickable `r:[...]` chip spans (`data-dice-expr`), and `[[type:slug|alias]]` mention anchors (`data-mention-ref`), then sanitizes all HTML through Rust-backed **`nh3`** with an explicit allowlist.

---

## 6. Declarative Modifier Engine (`apps.characters/modifiers.py`)

Implements Bloodstone's low-automation stat calculation with full provenance transparency:

- **Supported Modifier Types:**
  1. `flat` — Additive integer bonus (e.g., `+2 AC` from Shield)
  2. `min` — Floor value (e.g., *Gauntlets of Ogre Power* sets STR floor to `19`)
  3. `override` — Explicit manual or feature override (takes highest precedence)
  4. `proficiency` / `expertise` / `half_proficiency` — Derived from `@pb`
  5. `conditional` — Non-automated situational note attached to a stat (e.g., `"+2 vs. spells"`)
- **Evaluation Pipeline:** `Base Value → Apply min floors → Sum flat bonuses / proficiency multipliers → Apply explicit overrides (if present) → Attach conditional notes`.
- **Provenance Output:** Every computed stat returns `{value, sources: [{label, kind, delta, origin_ref}], conditionals: [...]}` powering both desktop hover tooltips and mobile tap popovers.
- **Rest Reset Service:** `trigger_rest(character, rest_type="short" | "long")` resets only resources tagged with `reset_on: "short"` or `"long"` (plus HP and half Hit Dice on Long Rest) inside an atomic transaction while preserving manual override fields.

---

## 7. Django Ninja REST API Contract (`/api/v1/`)

All group-scoped routes share `/api/v1/g/{group_slug}/...` and pass through a shared tenant-resolution dependency verifying: (1) user is authenticated, (2) group exists, (3) user is an active `GroupMember` and not in `GroupBan` (or is a `SiteModerator` recording an audit-logged inspection).

| Domain | Endpoints | Auth / Policy |
| :--- | :--- | :--- |
| **System & Auth** | `GET /health`, `GET /me`, `/_allauth/browser/v1/*` | Public (`health`), Authenticated (`me`) |
| **Groups & Invites** | `GET/POST /groups`, `GET/PATCH/DELETE /g/{slug}`, `POST /g/{slug}/transfer-ownership`, `GET/POST /g/{slug}/invites`, `POST /g/{slug}/invites/{id}/revoke`, `POST /invites/{token}/redeem`, `GET/POST /g/{slug}/bans`, `DELETE /g/{slug}/bans/{id}` | Group Owner / Admin (per RBAC matrix) |
| **Members & Profiles** | `GET /g/{slug}/members`, `PATCH /g/{slug}/members/{id}/role`, `POST /g/{slug}/members/{id}/approve`, `GET/PATCH /g/{slug}/profile/me`, `GET /g/{slug}/members/{id}/profile` | Member (own profile); Admin/DM (safety tools) |
| **Rulesets & Search** | `GET /g/{slug}/ruleset/search`, `GET /g/{slug}/ruleset/entries/{id}`, `POST/PATCH/DELETE /g/{slug}/ruleset/entries`, `POST /g/{slug}/ruleset/entries/{id}/elevate`, `POST/DELETE /g/{slug}/ruleset/overrides`, `GET /g/{slug}/ruleset/mentions/autocomplete` | Layered visibility; Elevation Lock enforced on PATCH/DELETE |
| **Submissions** | `GET/POST /g/{slug}/submissions`, `PATCH /g/{slug}/submissions/{id}`, `POST /g/{slug}/submissions/{id}/review` (`needs_changes` / `approve` / `reject`) | Member/Player (own drafts); Admin (group scope) / Campaign DM (campaign scope) |
| **Campaigns** | `GET/POST /g/{slug}/campaigns`, `GET/PATCH/DELETE /g/{slug}/campaigns/{cid}`, `POST/DELETE /g/{slug}/campaigns/{cid}/members` | Group Admin/Owner (create/manage); Campaign DM/Player (read own) |
| **Characters & Transfers** | `GET/POST /g/{slug}/campaigns/{cid}/characters`, `GET/PATCH /g/{slug}/characters/{id}`, `POST /g/{slug}/characters/{id}/rest`, `POST /g/{slug}/characters/{id}/archive`, `POST /g/{slug}/characters/{id}/transfers`, `POST /g/{slug}/transfers/{tid}/review` | Owner (edit/archive); Campaign DM (read campaign sheets & approve incoming transfers) |
| **Dice, Chat & Initiative** | `POST /g/{slug}/campaigns/{cid}/rolls`, `GET /g/{slug}/campaigns/{cid}/chat`, `GET /g/{slug}/campaigns/{cid}/rolls`, `GET/PATCH /g/{slug}/campaigns/{cid}/initiative` | Campaign Member (strictly filtered by `visibility_mode` & `campaign_id`) |
| **Questboard** | `GET/POST /g/{slug}/questboard`, `GET/PATCH/DELETE /g/{slug}/questboard/{qid}`, `POST/DELETE /g/{slug}/questboard/{qid}/signup`, `PATCH /g/{slug}/questboard/{qid}/roster` | Group Member (view/signup); Campaign DM (post/manage roster) |

---

## 8. Django Channels WebSocket Protocol & 5-Mode Roll Privacy

- **Endpoint:** `/ws/g/{group_slug}/campaigns/{campaign_id}/live/`
- **Connection Handshake (`connect()`):**
  1. Verifies authenticated Django session (`scope["user"]`).
  2. Verifies active `GroupMember` (not banned) AND active `CampaignMember` for `(group_id, campaign_id)`. Rejects otherwise with `4403`.
  3. Subscribes the socket to **role- and user-scoped Channels groups** (never a single unsegregated raw channel):
     - `camp_{campaign_id}_all` (public chat, public initiative updates, public rolls)
     - `camp_{campaign_id}_dm` *(only if user's campaign role is `dm`)*
     - `camp_{campaign_id}_user_{user_id}` *(for private confirmations like `PDMP` acks or `hidden` results)*

### 5-Mode Roll Routing Table (Server-Enforced)

| `visibility_mode` | Persisted in `RollLogEntry`? | Sent to `camp_{cid}_dm` | Sent to Rolling Player (`user_{uid}`) | Sent to Other Players (`camp_{cid}_all`) |
| :--- | :---: | :--- | :--- | :--- |
| `character` | Yes | Full roll + breakdown | Full roll + breakdown | Full roll + breakdown (attributed to character) |
| `dm_public` | Yes | Full roll + breakdown | Full roll + breakdown | Full roll + breakdown (attributed to DM) |
| `dm_private` | Yes (flagged) | Full roll + breakdown | Full roll + breakdown *(roller is DM)* | Masked stub only: `{"kind": "dm_private_stub", "message": "DM rolled"}` (no formula/total/dice!) |
| `hidden` | **No** | Nothing *(unless roller is DM)* | Full roll + breakdown (ephemeral) | Nothing |
| `pdmp` | Yes (DM-only query filter) | Full roll + breakdown + roller identity | **Confirmation only:** `{"kind": "pdmp_ack", "label": "..."}` (**zero numbers/faces/total!**) | Nothing |

> **Hard Security Invariant:** Both the WebSocket serializer and the `GET /rolls` history serializer must enforce identical visibility projections—players querying roll history must never receive `pdmp` rows or unmasked `dm_private` payloads.

---

## 9. Mandatory AuditLog Actions (Phase 1)

Every governance/security event calls `apps.core.audit.record_audit_event(...)` inside the same database transaction as the mutation:

- `group.created`, `group.ownership_transferred`, `group.member_role_changed`, `group.member_banned`, `group.invite_revoked`
- `ruleset.elevated` *(locks entry against DM modification)*, `ruleset.archived`, `ruleset.submission_approved`, `ruleset.submission_rejected`
- `campaign.created`, `campaign.member_role_changed`
- `character.archived`, `character.transfer_approved`, `character.transfer_rejected`
- `sitemod.compliance_inspection` *(requires non-empty `reason`)*

---

## 10. Backend Testing Requirements (Non-Negotiable Suites)

Every Phase 1 milestone must ship with automated `pytest` tests verifying:
1. **Cross-Group Isolation:** Authenticated user in Group A receives `404` for every endpoint referencing Group B's IDs/slugs.
2. **Multi-Campaign DM Isolation:** A DM managing Campaign A and Campaign B in the same group sees zero Campaign B entries, characters, chat, or rolls when querying Campaign A.
3. **Elevation Lock:** Originating DM attempting `PATCH` or `DELETE` on an elevated `RulesetEntry` receives `403` (`elevation_locked`), while Group Admin succeeds.
4. **PDMP Wire Privacy:** Automated Channels `WebsocketCommunicator` + REST `GET /rolls` tests asserting that the rolling player's received JSON contains **no** total, die values, or breakdown for `PDMP` rolls, while the DM receives the full breakdown.
5. **Dice Corpus:** Unit tests verifying `r:[1d20A + 3d4kh2 + @str_mod + @pb | Attack Roll of @player]`, `\r:[...]` escaping, keep/drop edge cases, and DoS limit rejections.
6. **OpenAPI Contract Sync:** CI check asserting `manage.py export_openapi` matches the committed schema used to generate frontend TypeScript types.
