# Bloodstone Questboard — Phase 1 MVP Plan

This document defines the actionable **Phase 1 Minimum Viable Product (MVP)** for **Bloodstone Questboard**, derived from [Documentation.md](./Documentation.md). The goal of Phase 1 is to deliver a complete, usable vertical product for DnD Bloodstone to run real campaigns and live sessions on both desktop and mobile.

---

## 1. Scope Boundary

### In-Scope (MVP)

- **Accounts & Multi-Tenant Groups:** Login/auth, URL-scoped routing (`/g/{group-slug}/...`), quick Group Switcher in the main nav, Invite URLs (expiry, max uses, revoke/regenerate, optional approval queue, group bans), Group Player Profiles, and Platform/Group/Campaign RBAC.
- **Layered Ruleset & Content System:**
  - Single base SRD seed (e.g., SRD 5.1 under CC-BY-4.0, with `ruleset_base` schema ready for future SRD versions).
  - Layered visibility: `Base SRD` → `Group Ruleset` (Group-wide content, SRD Overwrites, SRD Bans) → `Campaign` (Campaign-private, DM-Only Hidden).
  - Elevation Lock (DMs cannot delete content elevated to Group-wide; Admins/Owners only).
  - Soft-delete/archiving with `Deprecated` badges on existing character references.
  - Search & structured filtering across visible layers with source badges.
  - Submission queue (`Draft → Pending Review → Needs Changes → Approved / Rejected`) for Group Members (to Admins) and Campaign Players (to DMs).
- **Rich Editor & Tabletop Syntax:**
  - WYSIWYG ↔ Markdown editor with table rendering, read-aloud boxes, and DM-only spoiler blocks.
  - `r:[...]` dice parser and evaluator (`NdX`, `A`/`D`, `kh`/`kl`/`dh`/`dl`, arithmetic, `@stat` / `@pb` / `@player` variables, `| Label`) rendered as clickable roll chips.
  - `[[...]]` entity mentions with hover/tap preview cards.
- **Campaigns & Classic Character Sheet:**
  - Strict multi-campaign DM isolation.
  - Classic visual D&D character sheet (desktop classic layout, phone-first responsive layout, and printable/PDF classic sheet export).
  - Declarative Modifier Engine with provenance hover/tap tooltips.
  - Resource tracking + Short/Long Rest reset triggers, item/attunement/currency tracking.
  - Free Character Archive (no approval needed) and Cross-Campaign Transfer (receiving-DM approval with flagged campaign-private content).
- **Live Session Tools:**
  - Real-time Campaign Chat + Campaign Roll Log supporting all **5 Roll Visibility Modes** (`Character`, `DM Public`, `DM Private`, `Hidden`, `PDMP`).
  - Lightweight Initiative Tracker (manual HP, conditions, turn order).
- **Questboard & Session Signup:** DM session/quest postings with timezone-aware scheduling, seat caps, character signups, waitlists, and DM roster confirmation.

### Explicitly Deferred (Post-MVP)

- **DM Tools:** Party Stash & Loot Handoff, Handouts with per-player reveal toggles, Session Recaps, DM Screen.
- **Discord Integration:** Discord OAuth login and Campaign Webhooks.
- **Cross-Group Portability:** Manual JSON Library Export / Import.
- **Full Site Moderator UI:** Keep backend `AuditLog` and platform moderator role hooks in MVP; defer the full moderation dashboard.
- **Second Base SRD Seed:** Build the `ruleset_base` abstraction in MVP, seed one SRD version first.

---

## 2. Non-Negotiable Architecture Invariants

Enforce these rules from Day 1—retrofitting them later is high-risk:

1. **Tenant Isolation:** Every tenant-scoped table and API endpoint must enforce `group_id` authorization on the server. Zero cross-group query paths.
2. **Multi-Campaign DM Isolation:** Every campaign-scoped query must filter strictly by `campaign_id` so a DM running multiple campaigns in one group never sees sibling campaign content leaked into the wrong workspace.
3. **Elevation Lock:** Once a `RulesetEntry` is elevated to `group` scope, `DM` delete/edit permissions are revoked; only `Admin` or `Owner` can modify or archive it.
4. **Low-Automation Ceiling:** No automated combat resolution, targeting, or scripted spell effects—only declarative modifiers, resource/item tracking, rest resets, and dice evaluation.
5. **Phone-First Responsiveness:** Every player-facing screen (character sheet, roll log/chat, questboard, library lookup) must be tested and usable on mobile phone viewports.

---

## 3. Pre-Development Decisions (Day 0 Checklist)

Lock these in before scaffolding the project:

- [ ] **Tech Stack:** Choose frontend framework, backend/API runtime ((DJANGO)), relational database (e.g., PostgreSQL) ((PSQL)), and ORM.
- [ ] **Real-Time Layer:** Choose WebSockets or Server-Sent Events (SSE) for Campaign Chat, Roll Log, and Initiative Tracker.
- [ ] **WYSIWYG / Markdown Editor:** Select editor foundation (e.g., TipTap / ProseMirror or Milkdown) and verify custom inline node support for `r:[...]` and `[[...]]`.
- [X] **Initial Base SRD:** Choose **SRD 5.1 (2014)** or **SRD 5.2 (2024)** as the first seeded dataset (with CC-BY-4.0 attribution). 
  - ((SRD 2024))
- [ ] **Printable Classic Sheet:** Choose CSS `@media print` classic layout vs. server-side PDF generation.
- [ ] **Hosting & Media Storage:** Decide deployment target and object storage for portraits/content images.
  - Hosting is done through a private server on civil ISP, while because https/email/etc, traffic is routed through a hetzner VPS in germany 

---

## 4. Ordered Development Milestones

### Milestone 1: Foundation, Auth & Multi-Tenant Groups
- User registration, login, and session management.
- `Group`, `GroupInvite` (expiry, max uses, revoke, approval queue, ban list), and `GroupMember` / `PlayerProfile`.
- URL-scoped routing (`/g/{group-slug}/...`) and main-nav Group Switcher.
- Platform/Group/Campaign RBAC middleware and `AuditLog` foundation.

### Milestone 2: Base SRD, Layered Ruleset & Submission Queue
- Seed base SRD dataset with CC-BY-4.0 attribution.
- Implement layered resolution (`Base SRD` → `Group Ruleset` → `Campaign`), SRD Overwrites, SRD Bans, and `DM-Only (Hidden)` flags.
- Elevation workflow (Campaign → Group-wide with Elevation Lock) and soft-delete (`Deprecated` badge).
- Unified search, source badges, and entity-specific structured filters.
- Member/Player submission queue (`Draft → Pending → Needs Changes → Approved/Rejected`).

### Milestone 3: Rich Editor, `r:[...]` Dice Engine & `[[...]]` Mentions
- WYSIWYG ↔ Markdown editor with tables, read-aloud callouts, and DM-only spoilers.
- `r:[...]` lexer, parser, and evaluator supporting `NdX`, `A`/`D`, `kh`/`kl`/`dh`/`dl`, arithmetic, `@vars`, and `| Label` (verified against `r:[1d20A + 3d4kh2 + @str_mod + @pb | Attack Roll of @player]`).
- Clickable roll chips and `[[...]]` entity mention hover/tap preview cards.

### Milestone 4: Campaigns, Classic Character Sheet & Transfers
- Campaign creation/management with strict multi-campaign DM isolation.
- Declarative Modifier Engine with full source-breakdown hover/tap tooltips.
- Classic visual D&D character sheet (desktop classic layout, phone-first responsive layout, and printable/PDF classic sheet export).
- Resource tracking + Short/Long Rest triggers, inventory/attunement/currency tracking.
- Character Archive (free, no DM approval) and Cross-Campaign Transfer (receiving-DM approval + private-content flagging).

### Milestone 5: Campaign Chat, 5-Mode Roll Log & Initiative Tracker
- Real-time Campaign Chat and persistent Roll Log.
- Enforce all 5 roll visibility modes (`Character`, `DM Public`, `DM Private`, `Hidden`, `PDMP` where the rolling player does *not* see the result).
- Lightweight Initiative Tracker pulling PCs and statblocks with manual HP, conditions, and turn order.

### Milestone 6: Questboard & Session Signup
- DM Quest/Session posting (campaign link, level tier, seat cap, timezone-aware schedule, synopsis).
- Player character signup, automatic waitlist, and DM roster confirmation.

---

## 5. Core Domain Entities Checklist

| Entity | Key Relationships & Invariants |
| :--- | :--- |
| `User` | Global account; holds platform role (`User`, `SiteModerator`). |
| `Group` | Top-level tenant; stores `slug`, `ruleset_base`, `owner_id`. |
| `GroupInvite` | Scoped to `group_id`; stores token, `expires_at`, `max_uses`, `revoked_at`. |
| `GroupMember` / `PlayerProfile` | Scoped to `(group_id, user_id)`; stores group role, nickname, pronouns, timezone, safety tools, ban status. |
| `Campaign` | Scoped to `group_id`; isolates all campaign-private data. |
| `CampaignMember` | Scoped to `(campaign_id, user_id)`; holds campaign role (`DM`, `Player`). |
| `RulesetEntry` | Scoped to `group_id` (and nullable `campaign_id`); stores type, visibility tier, Markdown body, structured stats, `archived_at`. |
| `RulesetOverride` | Scoped to `group_id` or `campaign_id`; targets a Base SRD or Group entry for modification or ban. |
| `ContentSubmission` | Scoped to `group_id` (and nullable `campaign_id`); tracks `status` and reviewer feedback. |
| `Character` | Scoped to `(group_id, campaign_id)` or `archived_by_user_id`; stores stats, modifiers, resources, inventory, notes. |
| `CharacterTransfer` | Tracks cross-campaign transfer requests and `receiving_dm_approved` state. |
| `ChatMessage` & `RollLogEntry` | Scoped to `campaign_id`; enforces `visibility_mode` (`character`, `dm_public`, `dm_private`, `hidden`, `pdmp`) at query time. |
| `InitiativeTracker` | Scoped to `campaign_id`; stores ordered combatants, manual HP, and conditions. |
| `QuestPost` & `QuestSignup` | Scoped to `(group_id, campaign_id)`; manages session slots, waitlists, and character signups. |
| `AuditLog` | Immutable log of elevations, deletions, role changes, and Site Mod inspections. |

---

## 6. MVP Definition of Done (Acceptance Checklist)

- [ ] **Group Isolation:** API and UI prevent any user from reading, referencing, or querying data belonging to another group.
- [ ] **Multi-Campaign DM Isolation:** A DM managing two campaigns in the same group sees only the active campaign's private content, characters, and chat.
- [ ] **Elevation Lock:** Content elevated by an Admin to Group-wide cannot be deleted by the originating DM.
- [ ] **Submission Loop:** Players/Members can submit content, receive `Needs Changes` feedback, revise, and get `Approved` into the target layer.
- [ ] **Dice & Mentions:** `r:[1d20A + 3d4kh2 + @str_mod + @pb | Attack Roll of @player]` parses, resolves character variables, rolls accurately, and logs; `[[...]]` renders hover/tap preview cards.
- [ ] **All 5 Roll Modes:** `Character`, `DM Public`, `DM Private`, `Hidden`, and `PDMP` (verified that the rolling player does *not* receive the result of a `PDMP` roll, while the DM does).
- [ ] **Character Lifecycle:** Players can archive a character freely; cross-campaign transfers require receiving-DM approval and flag campaign-private content.
- [ ] **Classic & Mobile Sheet:** Desktop renders a classic D&D character sheet with printable output and stat-breakdown hover tooltips; mobile viewports provide full sheet, rest, roll, and chat usability without horizontal overflow.
- [ ] **Initiative & Questboard:** DMs can run manual turn order in the Initiative Tracker, post Questboard sessions, and manage character signups/waitlists.
