/**
 * Bloodstone Companion Bridge — Foundry VTT v14 (Build 366) Document Serializers.
 * Normalizes dnd5e (including 5etools/Plutonium) Actors, Items, Active Effects V2,
 * Users, Macros, and ChatMessages into compact JSON snapshots for mobile/desktop play.
 */

async function enrichHtmlSafe(raw, rollData = {}) {
  if (!raw || typeof raw !== "string") return "";
  try {
    const impl = foundry?.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    if (impl && typeof impl.enrichHTML === "function") {
      return await impl.enrichHTML(raw, { async: true, secrets: false, rollData });
    }
  } catch (err) {
    console.warn("[Bloodstone Bridge] TextEditor.enrichHTML failed:", err);
  }
  return raw;
}

export function serializeUser(user) {
  return {
    id: user.id,
    name: user.name ?? "Foundry User",
    role: Number(user.role ?? 1),
    color: user.color ? String(user.color) : "",
    default_actor_id: user.character?.id ?? "",
    is_active: Boolean(user.active),
  };
}

function serializeActiveEffect(effect) {
  // Foundry v14 Active Effects V2 stores changes under effect.system.changes
  const changes = effect.system?.changes ?? effect.changes ?? [];
  return {
    id: effect.id,
    name: effect.name ?? "Effect",
    img: effect.img ?? "",
    disabled: Boolean(effect.disabled),
    is_suppressed: Boolean(effect.isSuppressed),
    statuses: Array.from(effect.statuses ?? []),
    changes: Array.isArray(changes)
      ? changes.map((c) => ({
          key: c.key ?? "",
          mode: c.mode ?? c.type ?? "",
          value: c.value ?? "",
        }))
      : [],
  };
}

async function serializeItem(item, rollData) {
  const sys = item.system ?? {};
  const uses = sys.uses ?? {};
  const maxUses = uses.max !== undefined && uses.max !== null ? String(uses.max) : "";
  const spent = Number(uses.spent ?? 0);
  const numericMax = Number.parseInt(maxUses, 10);
  const value =
    uses.value !== undefined && uses.value !== null
      ? Number(uses.value)
      : Number.isFinite(numericMax)
        ? Math.max(0, numericMax - spent)
        : null;

  const descRaw = sys.description?.value ?? "";
  const descriptionHtml = await enrichHtmlSafe(descRaw, rollData);

  // Extract dnd5e v4+ Activities summary if present
  const activities = [];
  if (sys.activities && typeof sys.activities === "object") {
    for (const act of Object.values(sys.activities)) {
      if (!act || typeof act !== "object") continue;
      activities.push({
        id: act._id ?? act.id ?? "",
        name: act.name ?? act.type ?? "Use",
        type: act.type ?? "",
      });
    }
  }

  return {
    id: item.id,
    name: item.name ?? "Item",
    type: item.type ?? "loot",
    img: item.img ?? "",
    quantity: Number(sys.quantity ?? 1),
    weight: Number(sys.weight?.value ?? sys.weight ?? 0),
    equipped: Boolean(sys.equipped),
    attuned: Boolean(sys.attuned || sys.attunement === 2),
    attunement_required: Boolean(sys.attunement),
    rarity: sys.rarity ?? "",
    spell_level: sys.level !== undefined ? Number(sys.level) : null,
    school: sys.school ?? "",
    prepared: Boolean(sys.preparation?.prepared ?? sys.prepared),
    preparation_mode: sys.preparation?.mode ?? "",
    activation_type: sys.activation?.type ?? "",
    range: sys.range?.value ? `${sys.range.value} ${sys.range.units ?? ""}`.trim() : "",
    uses:
      maxUses || value !== null
        ? {
            value,
            max: Number.isFinite(numericMax) ? numericMax : maxUses,
            spent,
            recovery: uses.recovery ?? uses.per ?? null,
          }
        : null,
    activities,
    description_html: descriptionHtml,
  };
}

export async function serializeActor(actor) {
  const sys = actor.system ?? {};
  const attrs = sys.attributes ?? {};
  const details = sys.details ?? {};
  const rollData = typeof actor.getRollData === "function" ? actor.getRollData() : {};

  // Build class summary (e.g., "Paladin 5 / Warlock 2")
  const classItems = actor.items.filter((i) => i.type === "class");
  const classSummary =
    classItems.length > 0
      ? classItems
          .map((c) => `${c.name} ${c.system?.levels ?? ""}`.trim())
          .join(" / ")
      : String(details.type?.value ?? actor.type ?? "");

  const level =
    details.level !== undefined
      ? Number(details.level)
      : classItems.reduce((sum, c) => sum + Number(c.system?.levels ?? 0), 0) || null;

  // Abilities
  const abilities = {};
  for (const [key, ab] of Object.entries(sys.abilities ?? {})) {
    abilities[key] = {
      value: Number(ab.value ?? 10),
      mod: Number(ab.mod ?? Math.floor((Number(ab.value ?? 10) - 10) / 2)),
      save: Number(ab.save?.value ?? ab.save ?? ab.mod ?? 0),
      proficient: Number(ab.proficient ?? 0),
    };
  }

  // Skills
  const skills = {};
  for (const [key, sk] of Object.entries(sys.skills ?? {})) {
    skills[key] = {
      ability: sk.ability ?? "",
      value: Number(sk.value ?? 0),
      total: Number(sk.total ?? sk.mod ?? 0),
      passive: Number(sk.passive ?? 10 + Number(sk.total ?? 0)),
    };
  }

  // Spell slots & Pact slots
  const spellSlots = {};
  for (const [slotKey, slot] of Object.entries(sys.spells ?? {})) {
    if (!slot || typeof slot !== "object") continue;
    const max = Number(slot.max ?? 0);
    if (max > 0 || slotKey === "pact") {
      spellSlots[slotKey] = {
        value: Number(slot.value ?? 0),
        max,
        level: slot.level !== undefined ? Number(slot.level) : null,
      };
    }
  }

  // Movement speeds
  const movement = {};
  for (const [mKey, mVal] of Object.entries(attrs.movement ?? {})) {
    if (typeof mVal === "number" && mVal > 0) {
      movement[mKey] = mVal;
    }
  }

  // Enrich items & biography
  const items = [];
  for (const item of actor.items) {
    items.push(await serializeItem(item, rollData));
  }

  const effects = [];
  for (const eff of actor.effects ?? []) {
    effects.push(serializeActiveEffect(eff));
  }

  const biographyHtml = await enrichHtmlSafe(details.biography?.value ?? "", rollData);

  return {
    foundry_actor_id: actor.id,
    foundry_uuid: actor.uuid ?? `Actor.${actor.id}`,
    name: actor.name ?? "Unnamed Actor",
    actor_type: actor.type ?? "character",
    img_path: actor.img ?? "",
    ownership: { ...(actor.ownership ?? {}) },
    normalized_data: {
      level,
      class_summary: classSummary,
      species: details.race?.name ?? details.race ?? details.species?.name ?? "",
      background: details.background?.name ?? details.background ?? "",
      alignment: details.alignment ?? "",
      hp: {
        value: Number(attrs.hp?.value ?? 0),
        max: Number(attrs.hp?.effectiveMax ?? attrs.hp?.max ?? 0),
        temp: Number(attrs.hp?.temp ?? 0),
        tempmax: Number(attrs.hp?.tempmax ?? 0),
      },
      ac: Number(attrs.ac?.value ?? 10),
      initiative: Number(attrs.init?.total ?? attrs.init?.mod ?? 0),
      proficiency_bonus: Number(attrs.prof ?? 2),
      inspiration: Boolean(attrs.inspiration),
      exhaustion: Number(attrs.exhaustion ?? 0),
      death: {
        success: Number(attrs.death?.success ?? 0),
        failure: Number(attrs.death?.failure ?? 0),
      },
      spellcasting_ability: attrs.spellcasting ?? "",
      spell_dc: Number(attrs.spelldc ?? 0),
      movement,
      senses: attrs.senses ?? {},
      abilities,
      skills,
      currency: {
        cp: Number(sys.currency?.cp ?? 0),
        sp: Number(sys.currency?.sp ?? 0),
        ep: Number(sys.currency?.ep ?? 0),
        gp: Number(sys.currency?.gp ?? 0),
        pp: Number(sys.currency?.pp ?? 0),
      },
      spell_slots: spellSlots,
      traits: {
        size: sys.traits?.size ?? "",
        di: Array.from(sys.traits?.di?.value ?? []),
        dr: Array.from(sys.traits?.dr?.value ?? []),
        dv: Array.from(sys.traits?.dv?.value ?? []),
        ci: Array.from(sys.traits?.ci?.value ?? []),
        languages: Array.from(sys.traits?.languages?.value ?? []),
      },
      items,
      effects,
      biography_html: biographyHtml,
    },
    raw_summary: {
      system_id: game.system?.id ?? "dnd5e",
      folder: actor.folder?.name ?? null,
    },
  };
}

export function serializeMacro(macro) {
  const hotbarSlots = {};
  for (const user of game.users ?? []) {
    const slots = [];
    for (const [slotNum, macroId] of Object.entries(user.hotbar ?? {})) {
      if (macroId === macro.id) slots.push(Number(slotNum));
    }
    if (slots.length > 0) {
      hotbarSlots[user.id] = slots;
    }
  }
  return {
    foundry_macro_id: macro.id,
    name: macro.name ?? "Macro",
    macro_type: macro.type ?? "script",
    img_path: macro.img ?? "",
    ownership: { ...(macro.ownership ?? {}) },
    hotbar_slots: hotbarSlots,
  };
}

export function serializeChatMessage(msg) {
  const rollsSummary = [];
  for (const roll of msg.rolls ?? []) {
    const diceTerms = [];
    for (const term of roll.terms ?? []) {
      if (Array.isArray(term.results)) {
        diceTerms.push({
          faces: term.faces ?? null,
          number: term.number ?? null,
          results: term.results.map((r) => ({
            result: r.result,
            active: r.active !== false,
            discarded: Boolean(r.discarded),
          })),
        });
      }
    }
    rollsSummary.push({
      formula: roll.formula ?? "",
      total: roll.total ?? null,
      dice: diceTerms,
    });
  }

  return {
    foundry_message_id: msg.id,
    author_foundry_user_id: msg.author?.id ?? msg.user?.id ?? "",
    speaker_actor_id: msg.speaker?.actor ?? "",
    speaker_alias: msg.alias ?? msg.speaker?.alias ?? "",
    flavor: msg.flavor ?? "",
    content_html: msg.content ?? "",
    rolls_summary: rollsSummary,
    whisper_user_ids: Array.isArray(msg.whisper) ? msg.whisper.map(String) : [],
    is_blind: Boolean(msg.blind),
    timestamp: msg.timestamp ?? Date.now(),
  };
}

export async function buildFullSyncPayload(chatLimit = 50) {
  const users = game.users.map(serializeUser);
  const actors = [];
  for (const actor of game.actors) {
    // Sync all characters plus any actor with explicit non-zero player ownership
    const hasPlayerOwner = Object.entries(actor.ownership ?? {}).some(
      ([k, lvl]) => k !== "default" && Number(lvl) >= 2
    );
    if (actor.type === "character" || hasPlayerOwner) {
      actors.push(await serializeActor(actor));
    }
  }
  const macros = game.macros.map(serializeMacro);
  const recentMessages = game.messages.contents
    .slice(-chatLimit)
    .map(serializeChatMessage);

  return {
    world: {
      foundry_world_id: game.world.id,
      title: game.world.title,
      system_id: game.system.id,
      system_version: game.system.version ?? "",
      core_version: game.version ?? "",
    },
    users,
    actors,
    macros,
    chat_messages: recentMessages,
  };
}
