# Phase 1 — MVP Implementation Plan

This document translates [MVP.md](../Pre/MVP.md) into an actionable, milestone-by-milestone **Phase 1 build plan** aligned with our locked stack ([Stack.md](../Stack.md)) and structured backend specification ([backend/Phase_1.md](../backend/Phase_1.md)).

**Prerequisite:** All items in [Phase_0.md](./Phase_0.md) (including the React + TypeScript + Tailwind SPA shell, OpenAPI codegen pipeline, and CI checks) must be complete before starting Milestone 1.

---

## 1. Phase 1 Delivery Principles

1. **Vertical Slices Over Silos:** Each milestone delivers backend models/services/APIs, regenerated OpenAPI TypeScript types (`npm run gen:api`), desktop + mobile React UI, and automated tests before moving to the next milestone.
2. **Non-Negotiable Invariants on Every PR:**
   - Strict `group_id` tenant isolation on every API and query.
   - Strict `campaign_id` multi-campaign DM isolation.
   - Elevation Lock on Group-elevated content.
   - Low-Automation Ceiling (no automated combat resolution, targeting, or scripted spell execution).
   - Phone-first responsiveness verified at `390×844` with zero horizontal overflow.
3. **Quality Over Speed:** Every milestone closes with `ruff`, `mypy`, `pytest` (against PostgreSQL + Valkey), `eslint`, `tsc`, `vitest`, and Playwright desktop + mobile smoke tests passing cleanly.

---

## 2. Ordered Milestones

### Milestone 1 — Multi-Tenant Groups, Invites, Profiles & RBAC
**Backend (`apps.groups`):**
- [ ] Implement `Group`, `GroupMember`, `PlayerProfile`, `GroupInvite`, and `GroupBan` models with unique/partial constraints.
- [ ] Build tenant-resolution Ninja dependency for `/api/v1/g/{group_slug}/...` enforcing membership and ban checks.
- [ ] Build group/invite/ban/profile services, RBAC policy module (Owner / Co-Owner / Admin / Member + SiteMod audit hooks), and mandatory `AuditLog` events.
- [ ] Implement REST endpoints for Group CRUD, Ownership Transfer, Invite lifecycle (expiry, max uses, revoke/regenerate, optional approval queue), Group Bans, and Player Profiles (including Admin/DM-restricted Safety Tools).
- [ ] Add cross-group isolation tests covering every Milestone 1 endpoint.

**Frontend (`features/groups`, `features/profiles`):**
- [ ] Run `npm run gen:api` and build URL-scoped `/g/:groupSlug/*` routing guard + persistent **Quick Group Switcher** in main navigation.
- [ ] Build Group Creation, Group Settings (invites, approval queue, ban list, admin management), Invite Redemption landing flow (`/invite/:token`), and Group Player Profile editor (nickname, pronouns, timezone, availability, Lines & Veils).
- [ ] Verify desktop and mobile (`390×844`) layouts with Playwright.

---

### Milestone 2 — Base SRD 5.1, Layered Ruleset & Submission Queue
**Backend (`apps.rulesets`):**
- [ ] Implement `BaseSrdEntry`, `RulesetEntry` (with `SoftDeleteModel` & `django-simple-history`), `RulesetOverride`, and `ContentSubmission`.
- [ ] Build idempotent `seed_srd_5_1` management command seeding SRD 5.1 (CC-BY-4.0) entries with structured `JSONB` stats and populated `SearchVectorField`.
- [ ] Build layered resolution service (`Base SRD → Group Ruleset → Campaign`) respecting SRD Overwrites, SRD Bans, `DM-Only` filtering, and `Deprecated` archived references.
- [ ] Enforce **Elevation Lock** (`ElevationLockError`) + `ruleset.elevated` / `ruleset.archived` `AuditLog` events.
- [ ] Implement unified PostgreSQL search (`tsvector` + `pg_trgm` + `JSONB` structured filters for Spells, Items, Creatures) and `[[...]]` mention autocomplete endpoint.
- [ ] Implement Submission Queue workflow (`Draft → Pending Review → Needs Changes → Approved / Rejected`) for Group Members (Admin review) and Campaign Players (DM review).

**Frontend (`features/rulesets`):**
- [ ] Build unified Ruleset Library with search bar, source badges (`SRD`, `Group`, `Campaign`, `Override`, `Deprecated`), custom tags, and entity-specific structured filter drawers (responsive on mobile).
- [ ] Build Entry Detail view, Admin/DM creation & override/ban UI, Elevation action with Lock warning, and Archive confirmation.
- [ ] Build Member/Player Submission Queue UI (submit form, reviewer feedback loop, approve/reject controls) and CC-BY-4.0 attribution footer.

---

### Milestone 3 — TipTap Rich Editor, Custom `r:[...]` Dice Engine & `[[...]]` Mentions
**Backend (`apps.dice`, `apps.core/markdown.py`):**
- [ ] Implement pure-Python `apps.dice` (`lexer.py`, `parser.py`, `evaluator.py`) using `secrets.SystemRandom` supporting `NdX`, `1d20A`/`1d20D`, `kh`/`kl`/`dh`/`dl`, arithmetic, parentheses, character `@vars`, `| Label`, `\r:[...]` escaping, and DoS safety caps.
- [ ] Implement `markdown-it-py` + `nh3` rendering pipeline with server-side `:::dm-only` stripping for non-DM users, `:::readaloud` callout boxes, GFM tables, `r:[...]` chip tokens, and `[[...]]` mention resolution.
- [ ] Verify parser corpus against `r:[1d20A + 3d4kh2 + @str_mod + @pb | Attack Roll of @player]` and edge cases.

**Frontend (`features/editor`):**
- [ ] Integrate **TipTap (ProseMirror + `@tiptap/react`)** with canonical Markdown serialization/deserialization, GFM table editing, Read-Aloud callout blocks, and DM-Only spoiler blocks.
- [ ] Build custom TipTap inline nodes & read-view renderers for:
  - `r:[...]` clickable dice chips (dispatching roll requests to backend).
  - `[[...]]` entity mentions with `@tiptap/suggestion` live autocomplete and Floating UI hover (desktop) / tap (mobile) rich preview cards.

---

### Milestone 4 — Campaigns, Classic Character Sheet, Modifier Engine & Transfers
**Backend (`apps.campaigns`, `apps.characters`):**
- [ ] Implement `Campaign` and `CampaignMember` (`dm`, `player`) with strict multi-campaign DM isolation policies and tests.
- [ ] Implement `Character` and `CharacterTransfer` models plus **Declarative Modifier Engine** (`flat`, `min`, `override`, `proficiency`, `expertise`, `half_proficiency`, `conditional`) producing full provenance breakdown payloads.
- [ ] Implement Short Rest / Long Rest reset service, inventory/attunement/currency tracking, Free Character Archive (`active → archived`, no DM approval), and Cross-Campaign Transfer workflow (receiving-DM approval + automatic flagging of campaign-private references with `adopt` / `strip` options).

**Frontend (`features/campaigns`, `features/sheet`):**
- [ ] Build Campaign workspace switcher (strictly scoping all active views to the selected campaign) and DM Campaign Overview (read access to campaign PCs, inventories, and notes).
- [ ] Build the **Classic Visual D&D Character Sheet**:
  - **Desktop Classic Layout:** Ability boxes, saves & skills, combat header (AC, Initiative, Speed, HP/Temp HP, Hit Dice, Death Saves), attacks & spellcasting, equipment/currency/attunement, features/traits, biography/notes.
  - **Provenance Tooltips:** Hover (desktop) / tap (mobile) calculation breakdown popovers on every computed stat.
  - **Phone-First Responsive Layout:** Touch-friendly tabbed sections, large tap targets for resource counters, rest buttons, and clickable `r:[...]` roll chips.
  - **Printable Classic Sheet (`@media print`):** Dedicated `/print` classic layout using Tailwind `print:` utilities (clean browser print / Save as PDF, structured for future WeasyPrint export).
- [ ] Build Group Character Archive view and Receiving-DM Transfer Review UI showing flagged campaign-private items/spells/features.

---

### Milestone 5 — Real-Time Campaign Chat, 5-Mode Roll Log & Initiative Tracker
**Backend (`apps.sessions`):**
- [ ] Implement `ChatMessage`, `RollLogEntry`, and `InitiativeTracker` models.
- [ ] Implement `CampaignLiveConsumer` (`/ws/g/{group_slug}/campaigns/{campaign_id}/live/`) with role/user-scoped Channels groups (`camp_{cid}_all`, `camp_{cid}_dm`, `camp_{cid}_user_{uid}`).
- [ ] Enforce all **5 Roll Visibility Modes** (`character`, `dm_public`, `dm_private`, `hidden`, `pdmp`) across both WebSocket broadcasts and REST history queries.
- [ ] Implement automated wire-level privacy tests proving `PDMP` never leaks results to the rolling player and `DM Private` masks formula/results for players.

**Frontend (`features/live-session`):**
- [ ] Build resilient WebSocket manager hook (auto-reconnect + missed-message catch-up via TanStack Query) scoped to active campaign.
- [ ] Build Campaign Chat + Persistent Roll Log drawer/panel supporting direct chat rolls, sheet-triggered rolls, roll-mode selector (`Character`, `DM Public`, `DM Private`, `Hidden`, `PDMP`), and expandable dice breakdown displays.
- [ ] Build Lightweight Initiative Tracker pulling campaign PCs and resolved creature statblocks with manual HP, condition tags, turn order, and DM hidden-combatant toggle.

---

### Milestone 6 — Questboard & Session Signup
**Backend (`apps.questboard`):**
- [ ] Implement `QuestPost` and `QuestSignup` models, seat cap enforcement, automatic waitlist promotion, and DM roster confirmation/locking services.
- [ ] Expose timezone-aware Questboard API endpoints under `/api/v1/g/{group_slug}/questboard/`.

**Frontend (`features/questboard`):**
- [ ] Build Questboard feed displaying upcoming sessions in the player's local/profile timezone, level tier badges, seat counts, and campaign links.
- [ ] Build DM Session Posting form, Player Character Signup flow (selecting eligible campaign character or triggering a transfer request), Waitlist indicator, and DM Roster Management panel.

---

## 3. Phase 1 Definition of Done (Acceptance Checklist)

Phase 1 is complete when every acceptance criterion from [MVP.md](../Pre/MVP.md) §6 is verified via automated tests and manual desktop + mobile walkthroughs:

- [ ] **Group Isolation:** API, WebSockets, and UI prevent any user from reading, referencing, or querying another group's data.
- [ ] **Multi-Campaign DM Isolation:** A DM managing two campaigns in the same group sees only the active campaign's private content, characters, chat, and initiative.
- [ ] **Elevation Lock:** Content elevated by an Admin to Group-wide cannot be edited or deleted by the originating DM.
- [ ] **Submission Loop:** Members and Players can submit content, receive `Needs Changes` feedback, revise, and be `Approved` into the target layer.
- [ ] **Dice & Mentions:** `r:[1d20A + 3d4kh2 + @str_mod + @pb | Attack Roll of @player]` parses, resolves character variables, rolls authoritatively on the server, and logs; `[[...]]` renders hover/tap preview cards.
- [ ] **All 5 Roll Modes:** `Character`, `DM Public`, `DM Private`, `Hidden`, and `PDMP` verified end-to-end (confirming the rolling player never receives `PDMP` numbers over HTTP or WebSocket).
- [ ] **Character Lifecycle:** Players archive characters freely; cross-campaign transfers require receiving-DM approval and flag campaign-private content.
- [ ] **Classic, Mobile & Printable Sheet:** Desktop classic sheet with stat-breakdown hover tooltips and clean `@media print` output; mobile (`390×844`) delivers full sheet, rest, roll, chat, and questboard usability with zero horizontal overflow.
- [ ] **Initiative & Questboard:** DMs run manual turn order in the Initiative Tracker, post timezone-aware Questboard sessions, and manage signups/waitlists.
