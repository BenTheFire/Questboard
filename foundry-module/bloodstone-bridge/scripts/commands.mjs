/**
 * Bloodstone Companion Bridge — Two-Way Command Executor for Foundry VTT v14 (Build 366).
 * Validates permissions against the linked Foundry User document before mutating actors,
 * posting chat/rolls, or executing macros.
 */

function resolveFoundryUser(foundryUserId) {
  if (!foundryUserId) return null;
  return game.users.get(foundryUserId) ?? null;
}

function assertActorPermission(actor, foundryUser, requiredLevel = "OWNER") {
  if (!actor) throw new Error("Actor not found in active Foundry World.");
  if (!foundryUser) throw new Error("Linked Foundry User not found in this World.");
  if (foundryUser.isGM) return;
  const levelConst = CONST?.DOCUMENT_OWNERSHIP_LEVELS?.[requiredLevel] ?? 3;
  if (!actor.testUserPermission(foundryUser, levelConst)) {
    throw new Error(`Foundry User '${foundryUser.name}' lacks ${requiredLevel} permission on '${actor.name}'.`);
  }
}

async function handleActorUpdate(foundryUser, payload) {
  const actor = game.actors.get(payload.actor_id);
  assertActorPermission(actor, foundryUser, "OWNER");

  // Rest actions
  if (payload.rest === "short") {
    await actor.shortRest({ dialog: false, chat: true });
    return { rested: "short" };
  }
  if (payload.rest === "long") {
    await actor.longRest({ dialog: false, chat: true });
    return { rested: "long" };
  }

  // Toggle status / condition (v14 toggleStatusEffect)
  if (payload.toggle_status) {
    await actor.toggleStatusEffect(String(payload.toggle_status));
    return { toggled_status: String(payload.toggle_status) };
  }

  // Embedded item mutation (quantity, equipped, attuned, prepared, uses)
  if (payload.item_id) {
    const item = actor.items.get(payload.item_id);
    if (!item) throw new Error("Item not found on actor.");
    const patch = {};
    if (payload.quantity !== undefined) patch["system.quantity"] = Math.max(0, Number(payload.quantity));
    if (payload.equipped !== undefined) patch["system.equipped"] = Boolean(payload.equipped);
    if (payload.attuned !== undefined) patch["system.attuned"] = Boolean(payload.attuned);
    if (payload.prepared !== undefined) patch["system.preparation.prepared"] = Boolean(payload.prepared);
    if (payload.uses_spent !== undefined) patch["system.uses.spent"] = Math.max(0, Number(payload.uses_spent));
    if (payload.uses_value !== undefined) patch["system.uses.value"] = Math.max(0, Number(payload.uses_value));
    if (Object.keys(patch).length > 0) {
      await item.update(patch);
    }
    return { updated_item_id: item.id };
  }

  // Allow-listed top-level actor mutations
  const patch = {};
  if (payload.hp_value !== undefined) patch["system.attributes.hp.value"] = Math.max(0, Number(payload.hp_value));
  if (payload.hp_temp !== undefined) patch["system.attributes.hp.temp"] = Math.max(0, Number(payload.hp_temp));
  if (payload.inspiration !== undefined) patch["system.attributes.inspiration"] = Boolean(payload.inspiration);
  if (payload.exhaustion !== undefined) patch["system.attributes.exhaustion"] = Math.max(0, Math.min(6, Number(payload.exhaustion)));
  if (payload.death_success !== undefined) patch["system.attributes.death.success"] = Math.max(0, Math.min(3, Number(payload.death_success)));
  if (payload.death_failure !== undefined) patch["system.attributes.death.failure"] = Math.max(0, Math.min(3, Number(payload.death_failure)));

  if (payload.spell_slot && payload.spell_slot.key) {
    const slotKey = String(payload.spell_slot.key).replace(/[^a-z0-9]/gi, "");
    patch[`system.spells.${slotKey}.value`] = Math.max(0, Number(payload.spell_slot.value ?? 0));
  }

  if (payload.currency && typeof payload.currency === "object") {
    for (const denom of ["cp", "sp", "ep", "gp", "pp"]) {
      if (payload.currency[denom] !== undefined) {
        patch[`system.currency.${denom}`] = Math.max(0, Number(payload.currency[denom]));
      }
    }
  }

  if (Object.keys(patch).length === 0) {
    throw new Error("No valid update fields supplied.");
  }

  await actor.update(patch);
  return { updated_actor_id: actor.id };
}

async function handleActorRoll(foundryUser, payload) {
  const actor = game.actors.get(payload.actor_id);
  assertActorPermission(actor, foundryUser, "OWNER");

  const rollType = String(payload.roll_type ?? "");
  const key = String(payload.key ?? "");
  const advantage = Boolean(payload.advantage);
  const disadvantage = Boolean(payload.disadvantage);
  const speaker = ChatMessage.getSpeaker({ actor });

  const baseConfig = { advantage, disadvantage };
  const dialogConfig = { configure: false };
  const messageConfig = { create: true, data: { author: foundryUser.id, speaker } };

  let result = null;
  if (rollType === "skill" && typeof actor.rollSkill === "function") {
    result = await actor.rollSkill({ skill: key, ...baseConfig }, dialogConfig, messageConfig);
  } else if (rollType === "save" && typeof actor.rollSavingThrow === "function") {
    result = await actor.rollSavingThrow({ ability: key, ...baseConfig }, dialogConfig, messageConfig);
  } else if (rollType === "ability" && typeof actor.rollAbilityCheck === "function") {
    result = await actor.rollAbilityCheck({ ability: key, ...baseConfig }, dialogConfig, messageConfig);
  } else if (rollType === "ability" && typeof actor.rollAbilityTest === "function") {
    result = await actor.rollAbilityTest(key, { fastForward: true, advantage, disadvantage });
  } else if (rollType === "initiative" && typeof actor.rollInitiative === "function") {
    result = await actor.rollInitiative({ createCombatants: false });
  } else if (rollType === "death_save" && typeof actor.rollDeathSave === "function") {
    result = await actor.rollDeathSave({ ...baseConfig }, dialogConfig, messageConfig);
  } else if (rollType === "item" && payload.item_id) {
    const item = actor.items.get(payload.item_id);
    if (!item) throw new Error("Item not found on actor.");
    if (typeof item.use === "function") {
      result = await item.use({}, { configure: false });
    } else if (typeof item.displayCard === "function") {
      result = await item.displayCard();
    }
  } else {
    throw new Error(`Unsupported roll_type '${rollType}'.`);
  }

  const firstRoll = Array.isArray(result) ? result[0] : result;
  return {
    roll_type: rollType,
    key,
    total: firstRoll?.total ?? null,
    formula: firstRoll?.formula ?? null,
  };
}

async function handleChatSend(foundryUser, payload) {
  if (!foundryUser) throw new Error("Linked Foundry User is required to send chat messages.");
  const actor = payload.actor_id ? game.actors.get(payload.actor_id) : null;
  if (actor) {
    assertActorPermission(actor, foundryUser, "OBSERVER");
  }

  const speaker = actor
    ? ChatMessage.getSpeaker({ actor })
    : ChatMessage.getSpeaker({ user: foundryUser });

  const content = String(payload.content ?? "").trim();
  const formula = String(payload.formula ?? "").trim();
  const whisper = Array.isArray(payload.whisper_user_ids)
    ? payload.whisper_user_ids.map(String).filter(Boolean)
    : [];
  const blind = Boolean(payload.is_blind);

  const rolls = [];
  if (formula) {
    const rollData = actor && typeof actor.getRollData === "function" ? actor.getRollData() : {};
    const roll = new Roll(formula, rollData);
    await roll.evaluate();
    rolls.push(roll);
  } else if (!content) {
    throw new Error("Chat message content or roll formula is required.");
  }

  const created = await ChatMessage.create({
    author: foundryUser.id,
    speaker,
    content: content || undefined,
    flavor: payload.flavor ? String(payload.flavor) : undefined,
    rolls,
    whisper,
    blind,
  });

  return {
    foundry_message_id: created?.id ?? "",
    total: rolls[0]?.total ?? null,
    formula: rolls[0]?.formula ?? null,
  };
}

async function handleMacroExecute(foundryUser, payload) {
  if (!foundryUser) throw new Error("Linked Foundry User is required to run macros.");
  const macro = game.macros.get(payload.macro_id);
  if (!macro) throw new Error("Macro not found in active Foundry World.");
  if (!foundryUser.isGM) {
    const obs = CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OBSERVER ?? 2;
    if (!macro.testUserPermission(foundryUser, obs)) {
      throw new Error(`Foundry User '${foundryUser.name}' lacks permission to run macro '${macro.name}'.`);
    }
  }

  const actor = payload.actor_id ? game.actors.get(payload.actor_id) : null;
  if (actor) {
    assertActorPermission(actor, foundryUser, "OWNER");
  }

  const token = actor ? actor.getActiveTokens?.()?.[0] ?? null : null;
  await macro.execute({ actor, token });
  return { executed_macro_id: macro.id, name: macro.name };
}

export async function executeBridgeCommand(commandType, foundryUserId, payload = {}) {
  const foundryUser = resolveFoundryUser(foundryUserId);

  switch (commandType) {
    case "actor.update":
      return await handleActorUpdate(foundryUser, payload);
    case "actor.roll":
      return await handleActorRoll(foundryUser, payload);
    case "chat.send":
      return await handleChatSend(foundryUser, payload);
    case "macro.execute":
      return await handleMacroExecute(foundryUser, payload);
    default:
      throw new Error(`Unknown bridge command '${commandType}'.`);
  }
}
