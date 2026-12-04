# Phase 2 Pre-Documentation — DM Tools, Cross-Group Portability & Multi-SRD

This pre-documentation defines the **product scope, architectural concepts, security constraints, and open design decisions** for **Phase 2** of **Bloodstone Questboard**, derived from [Documentation.md](../Pre/Documentation.md) §12.

Its purpose is twofold:
1. Ensure **Phase 1** builds clean extension hooks so Phase 2 requires zero painful schema rewrites.
2. Capture open product/UX decisions to resolve before writing the actionable `Docs/Phases/Phase_2.md` implementation plan.

---

## 1. Phase 2 Vision & Pillars

While Phase 1 delivers the core platform to run campaigns and live sessions, **Phase 2 elevates the Dungeon Master experience and unlocks long-term ecosystem flexibility** without violating our Low-Automation Ceiling or Strict Group Isolation rules:

1. **DM Tools Suite:** Party Stash & Loot Handoff, Campaign Handouts (per-player reveal), Session Recaps, and a customizable DM Screen.
2. **Cross-Group Portability:** Manual, Owner/Admin-controlled **JSON Library Export & Import** with schema validation, dependency checking, and conflict resolution.
3. **Multi-SRD Support:** First-class support for selecting between **SRD 5.1 (2014)** and **SRD 5.2 (2024)** per group.

*(Discord OAuth/Webhooks, the full Site Moderator Compliance UI, and additional printable sheet themes remain scheduled for **Phase 3**, though Phase 0 already wired `django-allauth` for Discord.)*

---

## 2. Pillar A — DM Tools Suite

Every DM Tool is **strictly campaign-scoped** (`(group_id, campaign_id)`), preserving Multi-Campaign DM Isolation and zero combat automation.

### 2.1 Party Stash & Loot Handoff
Replaces messy spreadsheet/chat tracking of shared treasure and unidentified loot.

- **Core Capabilities:**
  - **Shared Campaign Stash:** Holds unclaimed items (linked to `BaseSrdEntry` / `RulesetEntry` or freeform custom items) and pooled party currency (`cp`, `sp`, `ep`, `gp`, `pp`).
  - **DM Loot Drops & Unidentified Items:** DMs can drop items directly from the `DM-Only (Hidden)` layer or mark a stash item as **Unidentified** (showing players a public label/description while keeping the true `RulesetEntry` and cursed/magical properties DM-only until revealed/identified).
  - **Loot Handoff:**
    - DM can directly assign an item or currency split to a specific `Character`.
    - Players can claim/deposit items to/from the Party Stash (configurable per campaign: *Open Party Stash* vs. *DM-Approved Claims*).
  - **Lightweight Activity Log:** Tracks who deposited, claimed, or transferred loot inside the campaign.

### 2.2 Campaign Handouts (Per-Player Reveal Toggles)
Enables DMs to prepare letters, lore excerpts, maps, puzzles, and visual clues ahead of sessions and reveal them selectively during live play.

- **Core Capabilities:**
  - Rich content built with the same **TipTap WYSIWYG ↔ Markdown editor** (supporting `[[...]]` mentions, read-aloud boxes, tables, and attached Pillow-validated WebP images).
  - **Granular Reveal Matrix:** Each handout has a per-campaign visibility control:
    - `DM-Only` (hidden prep)
    - `Specific Players` (toggleable per `CampaignMember`, e.g., only the Rogue who read the cipher sees the note)
    - `All Campaign Players`
  - **Live Reveal Notifications:** Toggling a handout visible pushes a lightweight WebSocket toast/update via Django Channels (`camp_{cid}_user_{uid}` or `camp_{cid}_all`) so players see it immediately on desktop or phone.
  - **Strict Server Filtering:** Non-revealed handouts return `404` and never appear in search or mention autocomplete for unentitled players.

### 2.3 Session Recaps
Creates a clean, searchable campaign chronicle tied to live play.

- **Core Capabilities:**
  - Chronological campaign session entries (optionally linked to a completed `QuestPost` from the Questboard, automatically pulling date and participating PCs).
  - Supports **DM Official Recap** plus optional **Player Recap / Journal Notes** (respecting campaign permissions).
  - Full `[[...]]` entity mentions (e.g., linking NPCs, locations, and magic items introduced in that session) and optional `:::dm-only` private DM continuity notes appended to the same session record (stripped server-side for players).

### 2.4 Customizable DM Screen
A fast, low-clutter live-table cockpit strictly scoped to the active campaign.

- **Core Capabilities:**
  - **Desktop Modular Grid / Mobile Tabbed Cockpit** saved per `(DM, campaign_id)` (so each campaign keeps its own tailored DM screen!).
  - **Phase 2 Widget Set:**
    - **Party Snapshot Strip:** Read-only live summary of active campaign PCs (HP/Temp HP, AC, Passive Perception / Investigation / Insight, active conditions, exhaustion).
    - **Pinned Reference Cards:** Quick-access pinned `[[...]]` entries (Conditions, Actions, Rollable Tables, custom house rules, active monster statblocks).
    - **Compact Initiative Tracker:** Embedded live view of `InitiativeTracker`.
    - **Quick DM Dice & Roll Tray:** One-click `DM Public` and `DM Private` `r:[...]` macros + rollable table triggers.
    - **Scratchpad:** Campaign-private quick notes auto-saved to the backend.

---

## 3. Pillar B — Cross-Group Portability (JSON Library Export / Import)

Per [Documentation.md](../Pre/Documentation.md) §4, cross-group linking and global homebrew hubs are **strictly forbidden**. Manual, Owner/Admin-restricted **Library Export / Import** is the *only* permitted portability mechanism.

### 3.1 Security & Policy Boundaries
- **Permission:** Strictly `Group Owner` or `Group Admin` only (never Members or Campaign DMs).
- **Scope:** Exports selected **Group-wide** `RulesetEntry` and `RulesetOverride` records only (never Campaign-private content, DM-only secrets, characters, player profiles, or Base SRD copyrighted text beyond slug references).
- **Mandatory Audit Trail:** Both export and import operations write immutable `AuditLog` entries (`ruleset.library_exported`, `ruleset.library_imported`) capturing entry counts and actor.

### 3.2 Versioned Bundle Format (Pydantic v2 Validated)
```json
{
  "schema_version": "1.0",
  "exported_at": "2026-12-04T20:00:00Z",
  "ruleset_base": "srd_5_1",
  "entries": [
    {
      "export_key": "spell:bloodstone-bolt",
      "entry_type": "spell",
      "slug": "bloodstone-bolt",
      "name": "Bloodstone Bolt",
      "body_markdown": "...",
      "structured_data": {},
      "tags": ["blood-magic"],
      "references": ["condition:poisoned"]
    }
  ],
  "overrides": []
}
```

### 3.3 Import Pipeline (Dry-Run → Conflict Resolution → Atomic Commit)
1. **Schema & Bounds Validation:** Pydantic v2 validates JSON structure, enforces file size/entry count caps, and sanitizes Markdown.
2. **Ruleset Base Compatibility Check:** Warns clearly if importing a bundle exported from `srd_5_1` into an `srd_5_2` group (or vice versa).
3. **Dependency Graph Check:** Scans `references` and `[[...]]` mentions inside the bundle to flag internal dependencies (e.g., a Subclass referencing a custom Spell not included in the bundle or missing in the target group).
4. **Interactive Conflict Resolution:** For any `(entry_type, slug)` or name collision in the destination group, the Admin chooses per-item or bulk policy:
   - `skip` (keep existing target entry)
   - `rename` (import alongside with new slug/name)
   - `overwrite` (update existing Group-wide entry, preserving `django-simple-history` revision!)
5. **Atomic Commit:** Applies all resolved creations/updates inside a single PostgreSQL transaction.

---

## 4. Pillar C — Multi-SRD Support (SRD 5.1 / 2014 & SRD 5.2 / 2024)

Phase 1 seeds **SRD 5.1 (2014)** while building the `ruleset_base` discriminator into `Group` and `BaseSrdEntry`. Phase 2 introduces **SRD 5.2 (2024)** as a full peer base dataset.

### 4.1 Key Ruleset Deltas to Account For
| Area | SRD 5.1 (2014) | SRD 5.2 (2024) | Platform Impact |
| :--- | :--- | :--- | :--- |
| **Ancestry Naming** | Race / Subrace | Species | UI label switching driven by `group.ruleset_base`; unified `species` internal `entry_type`. |
| **Backgrounds & ASIs** | Ability bonuses primarily on Race | Ability bonuses + **Origin Feat** on Background | Declarative Modifier Engine already handles modifiers regardless of source (`species` vs. `background`)! |
| **Weapon Masteries** | N/A | Weapon Mastery properties (`Vex`, `Topple`, `Nick`, etc.) | Stored as structured tags/reference descriptions in `Item.structured_data` (low-automation: displayed on attacks with `[[...]]` tooltips, never auto-resolved). |
| **Exhaustion** | 6 discrete condition table levels | Linear `-2` per level to d20 Tests & `-5 ft` speed (levels 1–6) | Conditional ruleset display + optional declarative modifier toggle on Character Sheet. |
| **Licensing Notice** | CC-BY-4.0 (SRD 5.1) | CC-BY-4.0 (SRD 5.2) | Dynamic footer attribution displaying the exact WotC CC-BY-4.0 notice for the group's active `ruleset_base`. |

### 4.2 Group Base SRD Switching Policy
- Newly created groups choose `srd_5_1` or `srd_5_2` during setup.
- Switching `ruleset_base` on an *existing* group with active campaigns/overrides is an **Owner-only** action requiring a dry-run impact preview (listing Group `RulesetOverride` targets whose `BaseSrdEntry` slug changed or disappeared).

---

## 5. Phase 1 Hooks to Preserve Now (Zero-Rework Checklist)

Keep these lightweight habits during Phase 1 so Phase 2 drops in effortlessly:

1. **Keep `ruleset_base` Explicit Everywhere:** Never hardcode `"srd_5_1"` in queries; always read `group.ruleset_base`.
2. **Use Stable Typed Mention Keys (`[[type:slug]]`):** Ensures JSON Export/Import can resolve and remap `[[...]]` dependencies cleanly across groups without relying on database UUIDs.
3. **Keep Character Inventory Entries Linkable & Snapshot-Aware:** Storing both `source_ref` (`base_srd` / `ruleset_entry` / `custom`) and fallback display snapshots lets Party Stash handoffs and Unidentified Items reuse the exact same inventory item schema.
4. **Keep `QuestPost` IDs Cleanly Referencable:** Allows Phase 2 Session Recaps to attach an optional `OneToOne`/`ForeignKey` to `QuestPost` with zero migration friction.
5. **Keep Campaign-Scoped WebSocket Router Extensible:** Structure `CampaignLiveConsumer` event payloads with a versioned `{"event": "<domain>.<action>", "data": ...}` envelope so Phase 2 Handout Reveals and Party Stash updates plug straight into the existing socket.

---

## 6. Open Design Decisions (Resolve Before Writing `Docs/Phases/Phase_2.md`)

Lock these in as Phase 1 nears completion:

- [ ] **Media in JSON Library Exports:** Should Phase 2 JSON exports strip image attachments (text + structured stats only for small, safe JSON files) or support an optional `.zip` bundle with WebP assets subject to the importing group's storage quota?
- [ ] **Unidentified Items in Inventory:** Should an Unidentified Item remain a hidden reference on the `Character`'s inventory (revealing automatically when the DM clicks *Identify*), or stay a plain stub until the DM swaps it?
- [ ] **Party Stash Claim Policy Default:** Default new campaigns to *Open Party Stash* (any player can take/deposit freely, tabletop trust model) or *DM-Approved Claims*?
- [ ] **Mixed-SRD Groups:** Should a group strictly pick *one* base SRD (`5.1` **or** `5.2`), or allow a hybrid mode (e.g., `5.2` core with legacy `5.1` opt-in)? *(Single base per group is strongly recommended for clarity and clean overrides.)*
- [ ] **DM Screen Layout Persistence:** Fixed preset templates (2-column / 3-column) vs. freeform drag-and-resize grid (e.g., `react-grid-layout`)?
- [ ] **Server-Side PDF Export Timing:** Evaluate whether to pull **WeasyPrint** PDF character sheet export into Phase 2 alongside DM Tools or keep it in Phase 3 depending on player feedback from Phase 1 `@media print`.
