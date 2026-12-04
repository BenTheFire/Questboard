# Bloodstone Questboard — Canonical Markdown & Custom Syntax Contract

This contract locks down the canonical Markdown format shared between the **TipTap (ProseMirror)** frontend WYSIWYG editor and the **`markdown-it-py` + `nh3`** backend rendering pipeline (Workstream 0.8 of [Phase_0.md](./Phases/Phase_0.md)).

All descriptive text (ruleset entries, campaign notes, character bios, session recaps, and chat messages) is stored canonically as **CommonMark + GFM** with four tabletop extensions below.

---

## 1. Standard Markdown & Tables (GFM)
- Headings (`#`–`####`), bold, italic, strikethrough, inline code, fenced code blocks, ordered/unordered lists, blockquotes, horizontal rules, and **GFM Pipe Tables** (`| Col A | Col B |`).
- Raw HTML inside user-authored Markdown is **never trusted**; backend rendering sanitizes all output through **`nh3`** with an explicit tag/attribute allowlist.

---

## 2. Boxed Read-Aloud Callouts (`:::readaloud`)
Used for boxed narrative text read aloud to players at the table.

```markdown
:::readaloud
The heavy obsidian doors groan open, revealing a vaulted chamber lit by floating crimson embers.
:::
```

- **TipTap Representation:** Custom block node `readAloudBlock`.
- **Rendered HTML:** `<aside class="bq-readaloud">...</aside>` (styled with parchment/crimson border on desktop, mobile, and print).

---

## 3. DM-Only Spoiler Blocks (`:::dm-only`)
Used for hidden DM notes, traps, DCs, or cursed item secrets embedded inside a shared document.

```markdown
:::dm-only
DC 15 Investigation reveals a poisoned needle trap (`r:[2d6 | Trap Damage]`).
:::
```

- **Security Rule (Non-Negotiable):** Backend `markdown-it-py` **strips all `:::dm-only` blocks completely** before returning Markdown or HTML to any user who is *not* the active campaign's DM (or Group Admin on Group-level templates). Never rely on CSS hiding.
- **TipTap Representation:** Custom block node `dmOnlyBlock` (visible with an explicit *"DM Only — Hidden from Players"* badge in DM views).

---

## 4. Inline Dice Expressions (`r:[...]`)
Triggers authoritative backend dice evaluation via `apps.dice`.

- **Syntax:** `r:[<expression> | <optional label>]`
- **Canonical Reference Example:**
  ```markdown
  r:[1d20A + 3d4kh2 + @str_mod + @pb | Attack Roll of @player]
  ```
- **Escaping Literal Text:** Prefix with a backslash (`\r:[1d20]`) to render literal text `r:[1d20]` without turning it into a roll chip.
- **Supported Grammar:**
  - Standard dice: `NdX` (e.g., `1d6`, `2d8`)
  - Advantage / Disadvantage: `1d20A`, `1d20D`
  - Keep / Drop: `khN`, `klN`, `dhN`, `dlN`
  - Arithmetic & Grouping: `+`, `-`, `*`, `/`, `(...)`
  - Character Variables: `@str_mod`, `@dex_mod`, `@con_mod`, `@int_mod`, `@wis_mod`, `@cha_mod`, `@pb`, `@level`, `@spell_dc`, `@spell_mod`, `@ac`, `@player`, `@char`
  - Optional Label: `| <label text with @var interpolation>`
- **Rendered HTML:** `<button type="button" class="bq-roll-chip" data-dice-expr="...">...</button>`
- **Strict Parsing:** Invalid expressions inside `r:[...]` render as plain text rather than broken chips.

---

## 5. Entity Mentions (`[[...]]`)
Links to resolved `Base SRD → Group Ruleset → Campaign` entries with hover (desktop) and tap (mobile) rich preview cards.

- **Forms:**
  1. Untyped lookup: `[[Fireball]]`
  2. Typed canonical reference (preferred by TipTap autocomplete & JSON Export/Import): `[[spell:fireball]]`
  3. Typed + custom display alias: `[[item:longsword|the rusted blade]]`
- **Escaping Literal Text:** `\[[not a link]]` renders literally as `[[not a link]]`.
- **Visibility Enforcement:** If a player views a document containing a mention to a `DM-Only` entry, the backend resolves it as an unlinked plain label (never exposing preview data). Archived entries resolve with `data-deprecated="true"` and render a `Deprecated` badge on the preview card.
