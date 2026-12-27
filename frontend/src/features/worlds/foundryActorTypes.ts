/** Normalized TypeScript shapes & D&D 5e label constants for Foundry v14 Actor Snapshots. */

export type AbilityKey = "str" | "dex" | "con" | "int" | "wis" | "cha";

export const ABILITY_KEYS: AbilityKey[] = ["str", "dex", "con", "int", "wis", "cha"];

export const ABILITY_LABELS: Record<AbilityKey, string> = {
  str: "Strength",
  dex: "Dexterity",
  con: "Constitution",
  int: "Intelligence",
  wis: "Wisdom",
  cha: "Charisma",
};

export const SKILL_LABELS: Record<string, string> = {
  acr: "Acrobatics",
  ani: "Animal Handling",
  arc: "Arcana",
  ath: "Athletics",
  dec: "Deception",
  his: "History",
  ins: "Insight",
  itm: "Intimidation",
  inv: "Investigation",
  med: "Medicine",
  nat: "Nature",
  prc: "Perception",
  prf: "Performance",
  per: "Persuasion",
  rel: "Religion",
  slt: "Sleight of Hand",
  ste: "Stealth",
  sur: "Survival",
};

export const QUICK_CONDITIONS: Array<{ id: string; label: string }> = [
  { id: "concentrating", label: "Concentrating" },
  { id: "poisoned", label: "Poisoned" },
  { id: "prone", label: "Prone" },
  { id: "stunned", label: "Stunned" },
  { id: "blinded", label: "Blinded" },
  { id: "restrained", label: "Restrained" },
  { id: "frightened", label: "Frightened" },
  { id: "invisible", label: "Invisible" },
];

export interface FoundryAbility {
  value: number;
  mod: number;
  save: number;
  proficient: number;
}

export interface FoundrySkill {
  ability: string;
  value: number;
  total: number;
  passive: number;
}

export interface FoundrySpellSlot {
  value: number;
  max: number;
  level: number | null;
}

export interface FoundryItemUses {
  value: number | null;
  max: number | string;
  spent: number;
  recovery: string | null;
}

export interface FoundryItem {
  id: string;
  name: string;
  type: string;
  img: string;
  quantity: number;
  weight: number;
  equipped: boolean;
  attuned: boolean;
  attunement_required: boolean;
  rarity: string;
  spell_level: number | null;
  school: string;
  prepared: boolean;
  preparation_mode: string;
  activation_type: string;
  range: string;
  uses: FoundryItemUses | null;
  activities: Array<{ id: string; name: string; type: string }>;
  description_html: string;
}

export interface FoundryEffect {
  id: string;
  name: string;
  img: string;
  disabled: boolean;
  is_suppressed: boolean;
  statuses: string[];
  changes: Array<{ key: string; mode: string | number; value: string }>;
}

export interface NormalizedFoundryActor {
  level: number | null;
  class_summary: string;
  species: string;
  background: string;
  alignment: string;
  hp: { value: number; max: number; temp: number; tempmax: number };
  ac: number;
  initiative: number;
  proficiency_bonus: number;
  inspiration: boolean;
  exhaustion: number;
  death: { success: number; failure: number };
  spellcasting_ability: string;
  spell_dc: number;
  movement: Record<string, number>;
  senses: Record<string, unknown>;
  abilities: Record<AbilityKey, FoundryAbility>;
  skills: Record<string, FoundrySkill>;
  currency: { cp: number; sp: number; ep: number; gp: number; pp: number };
  spell_slots: Record<string, FoundrySpellSlot>;
  traits: {
    size: string;
    di: string[];
    dr: string[];
    dv: string[];
    ci: string[];
    languages: string[];
  };
  items: FoundryItem[];
  effects: FoundryEffect[];
  biography_html: string;
}

export function formatSigned(n: number): string {
  return n >= 0 ? `+${n}` : String(n);
}

export function parseNormalizedActor(
  raw: Record<string, unknown> | undefined,
): NormalizedFoundryActor {
  const d = (raw ?? {}) as Record<string, unknown>;
  const rawHp = (d.hp ?? {}) as Record<string, unknown>;
  const rawDeath = (d.death ?? {}) as Record<string, unknown>;
  const rawCurr = (d.currency ?? {}) as Record<string, unknown>;
  const rawTraits = (d.traits ?? {}) as Record<string, unknown>;
  const rawAbilities = (d.abilities ?? {}) as Record<string, Record<string, unknown>>;

  const abilities = {} as Record<AbilityKey, FoundryAbility>;
  for (const key of ABILITY_KEYS) {
    const ab = rawAbilities[key] ?? {};
    const val = Number(ab.value ?? 10);
    const mod = Number(ab.mod ?? Math.floor((val - 10) / 2));
    abilities[key] = {
      value: val,
      mod,
      save: Number(ab.save ?? mod),
      proficient: Number(ab.proficient ?? 0),
    };
  }

  const rawSkills = (d.skills ?? {}) as Record<string, Record<string, unknown>>;
  const skills: Record<string, FoundrySkill> = {};
  for (const [k, sk] of Object.entries(rawSkills)) {
    if (!sk || typeof sk !== "object") continue;
    skills[k] = {
      ability: String(sk.ability ?? ""),
      value: Number(sk.value ?? 0),
      total: Number(sk.total ?? 0),
      passive: Number(sk.passive ?? 10 + Number(sk.total ?? 0)),
    };
  }

  const rawSlots = (d.spell_slots ?? {}) as Record<string, Record<string, unknown>>;
  const spell_slots: Record<string, FoundrySpellSlot> = {};
  for (const [k, sl] of Object.entries(rawSlots)) {
    if (!sl || typeof sl !== "object") continue;
    spell_slots[k] = {
      value: Number(sl.value ?? 0),
      max: Number(sl.max ?? 0),
      level: sl.level !== undefined && sl.level !== null ? Number(sl.level) : null,
    };
  }

  const rawItems = Array.isArray(d.items) ? (d.items as Array<Record<string, unknown>>) : [];
  const items: FoundryItem[] = rawItems.map((it) => {
    const u = it.uses && typeof it.uses === "object" ? (it.uses as Record<string, unknown>) : null;
    return {
      id: String(it.id ?? ""),
      name: String(it.name ?? "Item"),
      type: String(it.type ?? "loot"),
      img: String(it.img ?? ""),
      quantity: Number(it.quantity ?? 1),
      weight: Number(it.weight ?? 0),
      equipped: Boolean(it.equipped),
      attuned: Boolean(it.attuned),
      attunement_required: Boolean(it.attunement_required),
      rarity: String(it.rarity ?? ""),
      spell_level:
        it.spell_level !== undefined && it.spell_level !== null ? Number(it.spell_level) : null,
      school: String(it.school ?? ""),
      prepared: Boolean(it.prepared),
      preparation_mode: String(it.preparation_mode ?? ""),
      activation_type: String(it.activation_type ?? ""),
      range: String(it.range ?? ""),
      uses: u
        ? {
            value: u.value !== undefined && u.value !== null ? Number(u.value) : null,
            max: typeof u.max === "number" ? u.max : String(u.max ?? ""),
            spent: Number(u.spent ?? 0),
            recovery: u.recovery ? String(u.recovery) : null,
          }
        : null,
      activities: Array.isArray(it.activities)
        ? (it.activities as Array<{ id: string; name: string; type: string }>)
        : [],
      description_html: String(it.description_html ?? ""),
    };
  });

  const rawEffects = Array.isArray(d.effects) ? (d.effects as Array<Record<string, unknown>>) : [];
  const effects: FoundryEffect[] = rawEffects.map((e) => ({
    id: String(e.id ?? ""),
    name: String(e.name ?? "Effect"),
    img: String(e.img ?? ""),
    disabled: Boolean(e.disabled),
    is_suppressed: Boolean(e.is_suppressed),
    statuses: Array.isArray(e.statuses) ? e.statuses.map(String) : [],
    changes: Array.isArray(e.changes)
      ? (e.changes as Array<{ key: string; mode: string | number; value: string }>)
      : [],
  }));

  const rawMove = (d.movement ?? {}) as Record<string, unknown>;
  const movement: Record<string, number> = {};
  for (const [mk, mv] of Object.entries(rawMove)) {
    if (typeof mv === "number" && mv > 0) movement[mk] = mv;
  }

  return {
    level: d.level !== undefined && d.level !== null ? Number(d.level) : null,
    class_summary: String(d.class_summary ?? ""),
    species: String(d.species ?? ""),
    background: String(d.background ?? ""),
    alignment: String(d.alignment ?? ""),
    hp: {
      value: Number(rawHp.value ?? 0),
      max: Number(rawHp.max ?? 0),
      temp: Number(rawHp.temp ?? 0),
      tempmax: Number(rawHp.tempmax ?? 0),
    },
    ac: Number(d.ac ?? 10),
    initiative: Number(d.initiative ?? 0),
    proficiency_bonus: Number(d.proficiency_bonus ?? 2),
    inspiration: Boolean(d.inspiration),
    exhaustion: Number(d.exhaustion ?? 0),
    death: {
      success: Number(rawDeath.success ?? 0),
      failure: Number(rawDeath.failure ?? 0),
    },
    spellcasting_ability: String(d.spellcasting_ability ?? ""),
    spell_dc: Number(d.spell_dc ?? 0),
    movement,
    senses: (d.senses && typeof d.senses === "object" ? d.senses : {}) as Record<string, unknown>,
    abilities,
    skills,
    currency: {
      cp: Number(rawCurr.cp ?? 0),
      sp: Number(rawCurr.sp ?? 0),
      ep: Number(rawCurr.ep ?? 0),
      gp: Number(rawCurr.gp ?? 0),
      pp: Number(rawCurr.pp ?? 0),
    },
    spell_slots,
    traits: {
      size: String(rawTraits.size ?? ""),
      di: Array.isArray(rawTraits.di) ? rawTraits.di.map(String) : [],
      dr: Array.isArray(rawTraits.dr) ? rawTraits.dr.map(String) : [],
      dv: Array.isArray(rawTraits.dv) ? rawTraits.dv.map(String) : [],
      ci: Array.isArray(rawTraits.ci) ? rawTraits.ci.map(String) : [],
      languages: Array.isArray(rawTraits.languages) ? rawTraits.languages.map(String) : [],
    },
    items,
    effects,
    biography_html: String(d.biography_html ?? ""),
  };
}
