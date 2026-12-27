"""Rich mock Foundry VTT v14.366 (dnd5e + 5etools/Plutonium) fixtures & stateful engine.

Used by `seed_dev_world` and `run_mock_foundry` so full two-way development and testing
work seamlessly when the live Foundry VM is unavailable.
"""

from __future__ import annotations

import copy
import random
import re
import time
import uuid
from typing import Any

DEV_BRIDGE_TOKENS: dict[str, str] = {
    "curse-of-bloodstone": "bsb_dev_curse_of_bloodstone_local_token_01",
    "vault-of-echoes": "bsb_dev_vault_of_echoes_local_token_02",
}


def build_curse_of_bloodstone_sync() -> dict[str, Any]:
    """Full Foundry v14.366 dnd5e snapshot for the primary dev World."""
    now_ms = int(time.time() * 1000)
    return {
        "world": {
            "foundry_world_id": "curse-of-bloodstone",
            "title": "Curse of Bloodstone",
            "system_id": "dnd5e",
            "system_version": "4.3.6",
            "core_version": "14.366",
        },
        "users": [
            {
                "id": "fu_dm",
                "name": "Gamemaster",
                "role": 4,
                "color": "#c82d42",
                "default_actor_id": "",
                "is_active": True,
            },
            {
                "id": "fu_alice",
                "name": "Alice",
                "role": 1,
                "color": "#38bdf8",
                "default_actor_id": "act_lyra",
                "is_active": True,
            },
            {
                "id": "fu_bob",
                "name": "Bob",
                "role": 1,
                "color": "#34d399",
                "default_actor_id": "act_thorin",
                "is_active": True,
            },
        ],
        "actors": [
            {
                "foundry_actor_id": "act_lyra",
                "foundry_uuid": "Actor.act_lyra",
                "name": "Lyra Dusk",
                "actor_type": "character",
                "img_path": "worlds/curse/tokens/lyra.svg",
                "ownership": {"default": 0, "fu_alice": 3},
                "normalized_data": {
                    "level": 5,
                    "class_summary": "Rogue (Arcane Trickster) 5",
                    "species": "Wood Elf",
                    "background": "Urchin",
                    "alignment": "Chaotic Good",
                    "hp": {"value": 33, "max": 38, "temp": 4, "tempmax": 0},
                    "ac": 16,
                    "initiative": 4,
                    "proficiency_bonus": 3,
                    "inspiration": True,
                    "exhaustion": 0,
                    "death": {"success": 0, "failure": 0},
                    "spellcasting_ability": "int",
                    "spell_dc": 13,
                    "movement": {"walk": 35},
                    "senses": {"darkvision": 60, "units": "ft"},
                    "abilities": {
                        "str": {"value": 10, "mod": 0, "save": 0, "proficient": 0},
                        "dex": {"value": 18, "mod": 4, "save": 7, "proficient": 1},
                        "con": {"value": 14, "mod": 2, "save": 2, "proficient": 0},
                        "int": {"value": 14, "mod": 2, "save": 5, "proficient": 1},
                        "wis": {"value": 12, "mod": 1, "save": 1, "proficient": 0},
                        "cha": {"value": 12, "mod": 1, "save": 1, "proficient": 0},
                    },
                    "skills": {
                        "acr": {"ability": "dex", "value": 1, "total": 7, "passive": 17},
                        "ani": {"ability": "wis", "value": 0, "total": 1, "passive": 11},
                        "arc": {"ability": "int", "value": 1, "total": 5, "passive": 15},
                        "ath": {"ability": "str", "value": 0, "total": 0, "passive": 10},
                        "dec": {"ability": "cha", "value": 1, "total": 4, "passive": 14},
                        "his": {"ability": "int", "value": 0, "total": 2, "passive": 12},
                        "ins": {"ability": "wis", "value": 1, "total": 4, "passive": 14},
                        "itm": {"ability": "cha", "value": 0, "total": 1, "passive": 11},
                        "inv": {"ability": "int", "value": 1, "total": 5, "passive": 15},
                        "med": {"ability": "wis", "value": 0, "total": 1, "passive": 11},
                        "nat": {"ability": "int", "value": 0, "total": 2, "passive": 12},
                        "prc": {"ability": "wis", "value": 2, "total": 7, "passive": 17},
                        "prf": {"ability": "cha", "value": 0, "total": 1, "passive": 11},
                        "per": {"ability": "cha", "value": 0, "total": 1, "passive": 11},
                        "rel": {"ability": "int", "value": 0, "total": 2, "passive": 12},
                        "slt": {"ability": "dex", "value": 2, "total": 10, "passive": 20},
                        "ste": {"ability": "dex", "value": 2, "total": 10, "passive": 20},
                        "sur": {"ability": "wis", "value": 0, "total": 1, "passive": 11},
                    },
                    "currency": {"cp": 14, "sp": 35, "ep": 0, "gp": 142, "pp": 2},
                    "spell_slots": {
                        "spell1": {"value": 2, "max": 3, "level": 1},
                    },
                    "traits": {
                        "size": "med",
                        "di": [],
                        "dr": ["poison"],
                        "dv": [],
                        "ci": [],
                        "languages": ["common", "elvish", "cant"],
                    },
                    "items": [
                        {
                            "id": "itm_rapier",
                            "name": "Moon-Touched Rapier +1",
                            "type": "weapon",
                            "img": "icons/weapons/rapier.svg",
                            "quantity": 1,
                            "weight": 2,
                            "equipped": True,
                            "attuned": False,
                            "attunement_required": False,
                            "rarity": "uncommon",
                            "activation_type": "action",
                            "range": "5 ft",
                            "uses": None,
                            "activities": [
                                {"id": "atk_1", "name": "Melee Attack", "type": "attack"}
                            ],
                            "description_html": (
                                "<p>In darkness, the unsheathed blade sheds moonlight, creating "
                                "bright light in a 15-foot radius. Grants <strong>+1</strong> "
                                "to attack and damage rolls (<code>1d8 + 5 piercing</code>).</p>"
                            ),
                        },
                        {
                            "id": "itm_shortbow",
                            "name": "Shortbow",
                            "type": "weapon",
                            "img": "icons/weapons/bow.svg",
                            "quantity": 1,
                            "weight": 2,
                            "equipped": True,
                            "attuned": False,
                            "attunement_required": False,
                            "rarity": "common",
                            "activation_type": "action",
                            "range": "80/320 ft",
                            "uses": None,
                            "activities": [
                                {"id": "atk_2", "name": "Ranged Attack", "type": "attack"}
                            ],
                            "description_html": (
                                "<p>Two-handed simple ranged weapon (1d6 piercing).</p>"
                            ),
                        },
                        {
                            "id": "itm_studded",
                            "name": "Studded Leather Armor",
                            "type": "equipment",
                            "img": "icons/armor/leather.svg",
                            "quantity": 1,
                            "weight": 13,
                            "equipped": True,
                            "attuned": False,
                            "attunement_required": False,
                            "rarity": "common",
                            "description_html": "<p>Light armor: AC 12 + Dexterity modifier.</p>",
                        },
                        {
                            "id": "itm_potion",
                            "name": "Potion of Healing",
                            "type": "consumable",
                            "img": "icons/consumables/potion.svg",
                            "quantity": 3,
                            "weight": 0.5,
                            "equipped": False,
                            "attuned": False,
                            "attunement_required": False,
                            "rarity": "common",
                            "activation_type": "action",
                            "uses": {"value": 3, "max": 3, "spent": 0, "recovery": None},
                            "description_html": (
                                "<p>Regain <strong>2d4 + 2</strong> hit points when drunk.</p>"
                            ),
                        },
                        {
                            "id": "itm_thieves_tools",
                            "name": "Thieves' Tools",
                            "type": "tool",
                            "img": "icons/tools/lockpicks.svg",
                            "quantity": 1,
                            "weight": 1,
                            "equipped": True,
                            "attuned": False,
                            "attunement_required": False,
                            "rarity": "common",
                            "description_html": (
                                "<p>Expertise applied on disarming traps and picking locks.</p>"
                            ),
                        },
                        {
                            "id": "spl_mage_hand",
                            "name": "Mage Hand",
                            "type": "spell",
                            "img": "icons/spells/hand.svg",
                            "quantity": 1,
                            "spell_level": 0,
                            "school": "con",
                            "prepared": True,
                            "preparation_mode": "always",
                            "activation_type": "action",
                            "range": "30 ft",
                            "description_html": (
                                "<p>Spectral invisible hand (Mage Hand Legerdemain) can stow or "
                                "retrieve objects and use thieves' tools at range.</p>"
                            ),
                        },
                        {
                            "id": "spl_find_familiar",
                            "name": "Find Familiar",
                            "type": "spell",
                            "img": "icons/spells/owl.svg",
                            "quantity": 1,
                            "spell_level": 1,
                            "school": "con",
                            "prepared": True,
                            "preparation_mode": "prepared",
                            "activation_type": "hour",
                            "range": "10 ft",
                            "description_html": (
                                "<p>Summon an owl familiar with Flyby and keen sight.</p>"
                            ),
                        },
                        {
                            "id": "spl_silvery_barbs",
                            "name": "Silvery Barbs",
                            "type": "spell",
                            "img": "icons/spells/spark.svg",
                            "quantity": 1,
                            "spell_level": 1,
                            "school": "enc",
                            "prepared": True,
                            "preparation_mode": "prepared",
                            "activation_type": "reaction",
                            "range": "60 ft",
                            "description_html": (
                                "<p>Force a triggering creature to reroll a d20 and grant "
                                "advantage to an ally.</p>"
                            ),
                        },
                        {
                            "id": "feat_sneak",
                            "name": "Sneak Attack",
                            "type": "feat",
                            "img": "icons/features/dagger.svg",
                            "quantity": 1,
                            "activation_type": "special",
                            "description_html": (
                                "<p>Once per turn, deal an extra <strong>3d6</strong> damage "
                                "when you have advantage or an ally is within 5 ft.</p>"
                            ),
                        },
                        {
                            "id": "feat_uncanny",
                            "name": "Uncanny Dodge",
                            "type": "feat",
                            "img": "icons/features/dodge.svg",
                            "quantity": 1,
                            "activation_type": "reaction",
                            "description_html": (
                                "<p>Halve an attacker's damage against you as a reaction.</p>"
                            ),
                        },
                    ],
                    "effects": [
                        {
                            "id": "eff_bless",
                            "name": "Bless",
                            "img": "icons/effects/bless.svg",
                            "disabled": False,
                            "is_suppressed": False,
                            "statuses": [],
                            "changes": [
                                {"key": "system.bonuses.mwak.attack", "mode": 2, "value": "+1d4"},
                                {
                                    "key": "system.bonuses.abilities.save",
                                    "mode": 2,
                                    "value": "+1d4",
                                },
                            ],
                        },
                    ],
                    "biography_html": (
                        "<p>Raised on the rooftops of <strong>Bloodstone Keep</strong>, Lyra "
                        "works as a scout for the Crimson Watch.</p>"
                    ),
                },
                "raw_summary": {"system_id": "dnd5e", "folder": "Party PCs"},
            },
            {
                "foundry_actor_id": "act_thorin",
                "foundry_uuid": "Actor.act_thorin",
                "name": "Thorin Stonebeard",
                "actor_type": "character",
                "img_path": "worlds/curse/tokens/thorin.svg",
                "ownership": {"default": 0, "fu_bob": 3},
                "normalized_data": {
                    "level": 5,
                    "class_summary": "Paladin (Oath of Vengeance) 5",
                    "species": "Hill Dwarf",
                    "background": "Soldier",
                    "alignment": "Lawful Good",
                    "hp": {"value": 49, "max": 52, "temp": 0, "tempmax": 0},
                    "ac": 19,
                    "initiative": 0,
                    "proficiency_bonus": 3,
                    "inspiration": False,
                    "exhaustion": 0,
                    "death": {"success": 0, "failure": 0},
                    "spellcasting_ability": "cha",
                    "spell_dc": 14,
                    "movement": {"walk": 25},
                    "senses": {"darkvision": 60, "units": "ft"},
                    "abilities": {
                        "str": {"value": 18, "mod": 4, "save": 4, "proficient": 0},
                        "dex": {"value": 10, "mod": 0, "save": 0, "proficient": 0},
                        "con": {"value": 16, "mod": 3, "save": 3, "proficient": 0},
                        "int": {"value": 10, "mod": 0, "save": 0, "proficient": 0},
                        "wis": {"value": 12, "mod": 1, "save": 4, "proficient": 1},
                        "cha": {"value": 16, "mod": 3, "save": 6, "proficient": 1},
                    },
                    "skills": {
                        "acr": {"ability": "dex", "value": 0, "total": 0, "passive": 10},
                        "ani": {"ability": "wis", "value": 0, "total": 1, "passive": 11},
                        "arc": {"ability": "int", "value": 0, "total": 0, "passive": 10},
                        "ath": {"ability": "str", "value": 1, "total": 7, "passive": 17},
                        "dec": {"ability": "cha", "value": 0, "total": 3, "passive": 13},
                        "his": {"ability": "int", "value": 0, "total": 0, "passive": 10},
                        "ins": {"ability": "wis", "value": 1, "total": 4, "passive": 14},
                        "itm": {"ability": "cha", "value": 1, "total": 6, "passive": 16},
                        "inv": {"ability": "int", "value": 0, "total": 0, "passive": 10},
                        "med": {"ability": "wis", "value": 0, "total": 1, "passive": 11},
                        "nat": {"ability": "int", "value": 0, "total": 0, "passive": 10},
                        "prc": {"ability": "wis", "value": 0, "total": 1, "passive": 11},
                        "prf": {"ability": "cha", "value": 0, "total": 3, "passive": 13},
                        "per": {"ability": "cha", "value": 1, "total": 6, "passive": 16},
                        "rel": {"ability": "int", "value": 1, "total": 3, "passive": 13},
                        "slt": {"ability": "dex", "value": 0, "total": 0, "passive": 10},
                        "ste": {"ability": "dex", "value": 0, "total": 0, "passive": 10},
                        "sur": {"ability": "wis", "value": 0, "total": 1, "passive": 11},
                    },
                    "currency": {"cp": 0, "sp": 20, "ep": 0, "gp": 88, "pp": 5},
                    "spell_slots": {
                        "spell1": {"value": 3, "max": 4, "level": 1},
                        "spell2": {"value": 2, "max": 2, "level": 2},
                    },
                    "traits": {
                        "size": "med",
                        "di": [],
                        "dr": ["poison"],
                        "dv": [],
                        "ci": ["disease"],
                        "languages": ["common", "dwarvish"],
                    },
                    "items": [
                        {
                            "id": "itm_warhammer",
                            "name": "Runed Warhammer",
                            "type": "weapon",
                            "img": "icons/weapons/hammer.svg",
                            "quantity": 1,
                            "weight": 2,
                            "equipped": True,
                            "attuned": True,
                            "attunement_required": True,
                            "rarity": "rare",
                            "activation_type": "action",
                            "range": "5 ft",
                            "description_html": (
                                "<p>Versatile (1d8 / 1d10 bludgeoning + 1d4 radiant).</p>"
                            ),
                        },
                        {
                            "id": "itm_plate",
                            "name": "Splint Armor & Shield",
                            "type": "equipment",
                            "img": "icons/armor/shield.svg",
                            "quantity": 1,
                            "weight": 66,
                            "equipped": True,
                            "attuned": False,
                            "attunement_required": False,
                            "rarity": "common",
                            "description_html": (
                                "<p>Heavy armor (AC 17) paired with a steel shield (+2 AC).</p>"
                            ),
                        },
                        {
                            "id": "feat_lay_on_hands",
                            "name": "Lay on Hands",
                            "type": "feat",
                            "img": "icons/features/heal.svg",
                            "quantity": 1,
                            "activation_type": "action",
                            "uses": {"value": 20, "max": 25, "spent": 5, "recovery": "lr"},
                            "description_html": (
                                "<p>Pool of 25 HP healing restored on a Long Rest.</p>"
                            ),
                        },
                        {
                            "id": "spl_misty_step",
                            "name": "Misty Step",
                            "type": "spell",
                            "img": "icons/spells/mist.svg",
                            "quantity": 1,
                            "spell_level": 2,
                            "school": "con",
                            "prepared": True,
                            "preparation_mode": "always",
                            "activation_type": "bonus",
                            "range": "Self",
                            "description_html": (
                                "<p>Teleport up to 30 feet to an unoccupied space you can see.</p>"
                            ),
                        },
                    ],
                    "effects": [],
                    "biography_html": "<p>Sworn to reclaim the lost halls of Ironpeak.</p>",
                },
                "raw_summary": {"system_id": "dnd5e", "folder": "Party PCs"},
            },
            {
                "foundry_actor_id": "act_cult_boss",
                "foundry_uuid": "Actor.act_cult_boss",
                "name": "High Confessor Vael (DM Only)",
                "actor_type": "npc",
                "img_path": "worlds/curse/tokens/boss.svg",
                "ownership": {"default": 0},
                "normalized_data": {
                    "level": None,
                    "class_summary": "CR 7 Humanoid (Cultist)",
                    "hp": {"value": 97, "max": 97, "temp": 0, "tempmax": 0},
                    "ac": 16,
                    "initiative": 2,
                    "proficiency_bonus": 3,
                    "abilities": {
                        "str": {"value": 12, "mod": 1, "save": 1, "proficient": 0},
                        "dex": {"value": 14, "mod": 2, "save": 2, "proficient": 0},
                        "con": {"value": 14, "mod": 2, "save": 2, "proficient": 0},
                        "int": {"value": 16, "mod": 3, "save": 6, "proficient": 1},
                        "wis": {"value": 18, "mod": 4, "save": 7, "proficient": 1},
                        "cha": {"value": 16, "mod": 3, "save": 6, "proficient": 1},
                    },
                    "skills": {},
                    "currency": {"cp": 0, "sp": 0, "ep": 0, "gp": 250, "pp": 0},
                    "spell_slots": {},
                    "items": [],
                    "effects": [],
                    "biography_html": "<p>Secret villain orchestrating the blood moon ritual.</p>",
                },
                "raw_summary": {"system_id": "dnd5e", "folder": "Bosses"},
            },
        ],
        "macros": [
            {
                "foundry_macro_id": "mac_sneak_attack",
                "name": "Roll Sneak Attack (3d6)",
                "macro_type": "script",
                "img_path": "icons/features/dagger.svg",
                "ownership": {"default": 0, "fu_alice": 3},
                "hotbar_slots": {"fu_alice": [1]},
            },
            {
                "foundry_macro_id": "mac_divine_smite",
                "name": "Divine Smite (2d8 Radiant)",
                "macro_type": "script",
                "img_path": "icons/weapons/hammer.svg",
                "ownership": {"default": 0, "fu_bob": 3},
                "hotbar_slots": {"fu_bob": [1]},
            },
            {
                "foundry_macro_id": "mac_torch",
                "name": "Toggle Torch Light",
                "macro_type": "script",
                "img_path": "icons/spells/spark.svg",
                "ownership": {"default": 2},
                "hotbar_slots": {"fu_alice": [2], "fu_bob": [2]},
            },
            {
                "foundry_macro_id": "mac_dm_ambush",
                "name": "Trigger Ambush (DM)",
                "macro_type": "script",
                "img_path": "worlds/curse/tokens/boss.svg",
                "ownership": {"default": 0},
                "hotbar_slots": {"fu_dm": [1]},
            },
        ],
        "chat_messages": [
            {
                "foundry_message_id": "msg_seed_1",
                "author_foundry_user_id": "fu_dm",
                "speaker_actor_id": "",
                "speaker_alias": "Gamemaster",
                "flavor": "Session Start",
                "content_html": "<p>Rain lashes the cobbles outside the Sanguine Spire.</p>",
                "rolls_summary": [],
                "whisper_user_ids": [],
                "is_blind": False,
                "timestamp": now_ms - 180_000,
            },
            {
                "foundry_message_id": "msg_seed_2",
                "author_foundry_user_id": "fu_alice",
                "speaker_actor_id": "act_lyra",
                "speaker_alias": "Lyra Dusk",
                "flavor": "Stealth Skill Check",
                "content_html": "<p>Lyra slips into the shadows along the parapet.</p>",
                "rolls_summary": [
                    {
                        "formula": "1d20 + 10",
                        "total": 26,
                        "dice": [
                            {
                                "faces": 20,
                                "number": 1,
                                "results": [{"result": 16, "active": True}],
                            }
                        ],
                    }
                ],
                "whisper_user_ids": [],
                "is_blind": False,
                "timestamp": now_ms - 90_000,
            },
            {
                "foundry_message_id": "msg_seed_3",
                "author_foundry_user_id": "fu_dm",
                "speaker_actor_id": "",
                "speaker_alias": "Gamemaster",
                "flavor": "Secret Perception Check",
                "content_html": "<p>DM Note: Cultist spotted on the roof (DC 17).</p>",
                "rolls_summary": [],
                "whisper_user_ids": ["fu_dm"],
                "is_blind": True,
                "timestamp": now_ms - 30_000,
            },
        ],
    }


def build_vault_of_echoes_sync() -> dict[str, Any]:
    """Second dev World to verify World-switching and 24/7 cached snapshot browsing."""
    now_ms = int(time.time() * 1000)
    return {
        "world": {
            "foundry_world_id": "vault-of-echoes",
            "title": "Vault of Echoes",
            "system_id": "dnd5e",
            "system_version": "4.3.6",
            "core_version": "14.366",
        },
        "users": [
            {
                "id": "fu_dm",
                "name": "Gamemaster",
                "role": 4,
                "color": "#c82d42",
                "is_active": False,
            },
            {
                "id": "fu_alice",
                "name": "Alice",
                "role": 1,
                "color": "#a855f7",
                "default_actor_id": "act_seren",
                "is_active": False,
            },
        ],
        "actors": [
            {
                "foundry_actor_id": "act_seren",
                "foundry_uuid": "Actor.act_seren",
                "name": "Seren Starweaver",
                "actor_type": "character",
                "img_path": "worlds/vault/tokens/seren.svg",
                "ownership": {"default": 0, "fu_alice": 3},
                "normalized_data": {
                    "level": 3,
                    "class_summary": "Wizard (Chronurgy) 3",
                    "species": "High Elf",
                    "background": "Sage",
                    "hp": {"value": 20, "max": 20, "temp": 0, "tempmax": 0},
                    "ac": 15,
                    "initiative": 5,
                    "proficiency_bonus": 2,
                    "spellcasting_ability": "int",
                    "spell_dc": 13,
                    "movement": {"walk": 30},
                    "abilities": {
                        "str": {"value": 8, "mod": -1, "save": -1, "proficient": 0},
                        "dex": {"value": 14, "mod": 2, "save": 2, "proficient": 0},
                        "con": {"value": 14, "mod": 2, "save": 2, "proficient": 0},
                        "int": {"value": 16, "mod": 3, "save": 5, "proficient": 1},
                        "wis": {"value": 12, "mod": 1, "save": 3, "proficient": 1},
                        "cha": {"value": 10, "mod": 0, "save": 0, "proficient": 0},
                    },
                    "skills": {
                        "arc": {"ability": "int", "value": 1, "total": 5, "passive": 15},
                        "his": {"ability": "int", "value": 1, "total": 5, "passive": 15},
                        "inv": {"ability": "int", "value": 1, "total": 5, "passive": 15},
                    },
                    "currency": {"cp": 0, "sp": 10, "ep": 0, "gp": 64, "pp": 0},
                    "spell_slots": {
                        "spell1": {"value": 4, "max": 4, "level": 1},
                        "spell2": {"value": 2, "max": 2, "level": 2},
                    },
                    "items": [],
                    "effects": [],
                    "biography_html": (
                        "<p>Archivist studying temporal echoes beneath the Vault.</p>"
                    ),
                },
                "raw_summary": {"system_id": "dnd5e", "folder": "Party PCs"},
            }
        ],
        "macros": [],
        "chat_messages": [
            {
                "foundry_message_id": "msg_vault_1",
                "author_foundry_user_id": "fu_dm",
                "speaker_alias": "Gamemaster",
                "flavor": "Previous Session Recap",
                "content_html": "<p>The party sealed the brass clockwork door before resting.</p>",
                "rolls_summary": [],
                "whisper_user_ids": [],
                "is_blind": False,
                "timestamp": now_ms - 86_400_000,
            }
        ],
    }


def _roll_simple_formula(formula: str) -> tuple[int, list[dict[str, Any]]]:
    """Evaluate simple NdM + K dice formulas for the local mock simulator."""
    total = 0
    dice_terms: list[dict[str, Any]] = []
    tokens = re.findall(r"[+-]?\s*(?:\d*d\d+|\d+)", formula.replace(" ", ""))
    if not tokens:
        roll = random.randint(1, 20)
        return roll, [{"faces": 20, "number": 1, "results": [{"result": roll, "active": True}]}]

    for tok in tokens:
        sign = -1 if tok.startswith("-") else 1
        clean = tok.lstrip("+-")
        if "d" in clean.lower():
            parts = clean.lower().split("d", 1)
            count = max(1, min(int(parts[0]) if parts[0] else 1, 20))
            faces = max(2, min(int(parts[1]), 100))
            rolls = [random.randint(1, faces) for _ in range(count)]
            total += sign * sum(rolls)
            dice_terms.append(
                {
                    "faces": faces,
                    "number": count,
                    "results": [{"result": r, "active": True} for r in rolls],
                }
            )
        else:
            total += sign * int(clean)
    return total, dice_terms


class MockFoundryWorldEngine:
    """In-memory Foundry v14 state machine handling live two-way commands for dev/testing."""

    def __init__(self, world_slug: str) -> None:
        base = (
            build_vault_of_echoes_sync()
            if world_slug == "vault-of-echoes"
            else build_curse_of_bloodstone_sync()
        )
        self.state: dict[str, Any] = copy.deepcopy(base)
        self.users_by_id: dict[str, dict[str, Any]] = {
            u["id"]: u for u in self.state["users"]
        }
        self.actors_by_id: dict[str, dict[str, Any]] = {
            a["foundry_actor_id"]: a for a in self.state["actors"]
        }
        self.macros_by_id: dict[str, dict[str, Any]] = {
            m["foundry_macro_id"]: m for m in self.state["macros"]
        }

    def full_sync_payload(self) -> dict[str, Any]:
        return {
            "world": self.state["world"],
            "users": list(self.users_by_id.values()),
            "actors": list(self.actors_by_id.values()),
            "macros": list(self.macros_by_id.values()),
            "chat_messages": self.state["chat_messages"][-50:],
        }

    def execute_command(
        self,
        *,
        command_type: str,
        foundry_user_id: str,
        payload: dict[str, Any],
    ) -> tuple[dict[str, Any], list[dict[str, Any]]]:
        """Execute a command and return `(result_data, follow_up_ws_frames)`."""
        user = self.users_by_id.get(foundry_user_id)
        if user is None:
            raise ValueError(f"Foundry User '{foundry_user_id}' not found in mock World.")

        if command_type == "actor.update":
            return self._handle_actor_update(user, payload)
        if command_type == "actor.roll":
            return self._handle_actor_roll(user, payload)
        if command_type == "chat.send":
            return self._handle_chat_send(user, payload)
        if command_type == "macro.execute":
            return self._handle_macro_execute(user, payload)
        raise ValueError(f"Unknown mock command '{command_type}'.")

    def _assert_actor_owner(self, actor: dict[str, Any], user: dict[str, Any]) -> None:
        if int(user.get("role", 1)) >= 4:
            return
        ownership = actor.get("ownership") or {}
        if int(ownership.get(user["id"], 0)) < 3:
            raise ValueError(f"User '{user['name']}' is not OWNER of '{actor['name']}'.")

    def _handle_actor_update(
        self, user: dict[str, Any], payload: dict[str, Any]
    ) -> tuple[dict[str, Any], list[dict[str, Any]]]:
        actor = self.actors_by_id.get(str(payload.get("actor_id") or ""))
        if actor is None:
            raise ValueError("Actor not found.")
        self._assert_actor_owner(actor, user)

        nd = actor["normalized_data"]
        hp = nd.setdefault("hp", {"value": 10, "max": 10, "temp": 0, "tempmax": 0})

        if payload.get("rest") == "long":
            hp["value"] = hp.get("max", hp.get("value", 10))
            hp["temp"] = 0
            for slot in (nd.get("spell_slots") or {}).values():
                slot["value"] = slot.get("max", 0)
            for it in nd.get("items") or []:
                if isinstance(it.get("uses"), dict) and isinstance(it["uses"].get("max"), int):
                    it["uses"]["value"] = it["uses"]["max"]
                    it["uses"]["spent"] = 0
        elif payload.get("rest") == "short":
            for it in nd.get("items") or []:
                if isinstance(it.get("uses"), dict) and it["uses"].get("recovery") == "sr":
                    it["uses"]["value"] = it["uses"].get("max", 0)
                    it["uses"]["spent"] = 0
        else:
            if "hp_value" in payload:
                hp["value"] = max(0, int(payload["hp_value"]))
            if "hp_temp" in payload:
                hp["temp"] = max(0, int(payload["hp_temp"]))
            if "inspiration" in payload:
                nd["inspiration"] = bool(payload["inspiration"])
            if "exhaustion" in payload:
                nd["exhaustion"] = max(0, min(6, int(payload["exhaustion"])))
            if isinstance(payload.get("spell_slot"), dict):
                skey = str(payload["spell_slot"].get("key") or "")
                slots = nd.setdefault("spell_slots", {})
                if skey in slots:
                    slots[skey]["value"] = max(0, int(payload["spell_slot"].get("value", 0)))
            if payload.get("item_id"):
                for it in nd.get("items") or []:
                    if it.get("id") == payload["item_id"]:
                        if "quantity" in payload:
                            it["quantity"] = max(0, int(payload["quantity"]))
                        if "equipped" in payload:
                            it["equipped"] = bool(payload["equipped"])
                        if "attuned" in payload:
                            it["attuned"] = bool(payload["attuned"])
                        if "prepared" in payload:
                            it["prepared"] = bool(payload["prepared"])
                        if "uses_value" in payload and isinstance(it.get("uses"), dict):
                            it["uses"]["value"] = max(0, int(payload["uses_value"]))
                        break
            if payload.get("toggle_status"):
                status_id = str(payload["toggle_status"])
                effects = nd.setdefault("effects", [])
                existing = [e for e in effects if status_id in (e.get("statuses") or [])]
                if existing:
                    nd["effects"] = [e for e in effects if e not in existing]
                else:
                    effects.append(
                        {
                            "id": f"eff_{uuid.uuid4().hex[:8]}",
                            "name": status_id.title(),
                            "img": "",
                            "disabled": False,
                            "is_suppressed": False,
                            "statuses": [status_id],
                            "changes": [],
                        }
                    )

        return (
            {"updated_actor_id": actor["foundry_actor_id"], "hp_value": hp["value"]},
            [{"type": "actor.upsert", "data": actor}],
        )

    def _handle_actor_roll(
        self, user: dict[str, Any], payload: dict[str, Any]
    ) -> tuple[dict[str, Any], list[dict[str, Any]]]:
        actor = self.actors_by_id.get(str(payload.get("actor_id") or ""))
        if actor is None:
            raise ValueError("Actor not found.")
        self._assert_actor_owner(actor, user)

        roll_type = str(payload.get("roll_type") or "skill")
        key = str(payload.get("key") or "")
        nd = actor["normalized_data"]
        bonus = 0
        flavor = f"{roll_type.title()} Roll"

        if roll_type == "skill":
            sk = (nd.get("skills") or {}).get(key) or {}
            bonus = int(sk.get("total", 0))
            flavor = f"Skill Check ({key.upper()})"
        elif roll_type == "save":
            ab = (nd.get("abilities") or {}).get(key) or {}
            bonus = int(ab.get("save", 0))
            flavor = f"{key.upper()} Saving Throw"
        elif roll_type == "ability":
            ab = (nd.get("abilities") or {}).get(key) or {}
            bonus = int(ab.get("mod", 0))
            flavor = f"{key.upper()} Ability Check"
        elif roll_type == "initiative":
            bonus = int(nd.get("initiative", 0))
            flavor = "Initiative"
        elif roll_type == "item" and payload.get("item_id"):
            item = next(
                (i for i in (nd.get("items") or []) if i.get("id") == payload["item_id"]),
                None,
            )
            flavor = item["name"] if item else "Item Use"
            bonus = int(nd.get("proficiency_bonus", 2))

        sign_str = f"+{bonus}" if bonus >= 0 else str(bonus)
        formula = f"1d20{sign_str}"
        total, dice = _roll_simple_formula(formula)

        msg = {
            "foundry_message_id": f"msg_{uuid.uuid4().hex[:10]}",
            "author_foundry_user_id": user["id"],
            "speaker_actor_id": actor["foundry_actor_id"],
            "speaker_alias": actor["name"],
            "flavor": flavor,
            "content_html": f"<p>Rolled <strong>{total}</strong> ({formula})</p>",
            "rolls_summary": [{"formula": formula, "total": total, "dice": dice}],
            "whisper_user_ids": [],
            "is_blind": False,
            "timestamp": int(time.time() * 1000),
        }
        self.state["chat_messages"].append(msg)
        return (
            {"roll_type": roll_type, "key": key, "total": total, "formula": formula},
            [{"type": "chat.upsert", "data": msg}],
        )

    def _handle_chat_send(
        self, user: dict[str, Any], payload: dict[str, Any]
    ) -> tuple[dict[str, Any], list[dict[str, Any]]]:
        actor = (
            self.actors_by_id.get(str(payload.get("actor_id") or ""))
            if payload.get("actor_id")
            else None
        )
        content = str(payload.get("content") or "").strip()
        formula = str(payload.get("formula") or "").strip()
        rolls_summary: list[dict[str, Any]] = []
        total: int | None = None

        if formula:
            total, dice = _roll_simple_formula(formula)
            rolls_summary.append({"formula": formula, "total": total, "dice": dice})
            if not content:
                content = f"Rolled {formula} = <strong>{total}</strong>"

        msg = {
            "foundry_message_id": f"msg_{uuid.uuid4().hex[:10]}",
            "author_foundry_user_id": user["id"],
            "speaker_actor_id": actor["foundry_actor_id"] if actor else "",
            "speaker_alias": actor["name"] if actor else user["name"],
            "flavor": str(payload.get("flavor") or ""),
            "content_html": f"<p>{content}</p>",
            "rolls_summary": rolls_summary,
            "whisper_user_ids": list(payload.get("whisper_user_ids") or []),
            "is_blind": bool(payload.get("is_blind", False)),
            "timestamp": int(time.time() * 1000),
        }
        self.state["chat_messages"].append(msg)
        return (
            {
                "foundry_message_id": msg["foundry_message_id"],
                "total": total,
                "formula": formula or None,
            },
            [{"type": "chat.upsert", "data": msg}],
        )

    def _handle_macro_execute(
        self, user: dict[str, Any], payload: dict[str, Any]
    ) -> tuple[dict[str, Any], list[dict[str, Any]]]:
        macro = self.macros_by_id.get(str(payload.get("macro_id") or ""))
        if macro is None:
            raise ValueError("Macro not found.")
        actor = (
            self.actors_by_id.get(str(payload.get("actor_id") or ""))
            if payload.get("actor_id")
            else None
        )
        formula = "3d6" if "sneak" in macro["name"].lower() else "2d8"
        total, dice = _roll_simple_formula(formula)
        msg = {
            "foundry_message_id": f"msg_{uuid.uuid4().hex[:10]}",
            "author_foundry_user_id": user["id"],
            "speaker_actor_id": actor["foundry_actor_id"] if actor else "",
            "speaker_alias": actor["name"] if actor else user["name"],
            "flavor": f"Macro: {macro['name']}",
            "content_html": (
                f"<p>Executed <strong>{macro['name']}</strong> → "
                f"<strong>{total}</strong></p>"
            ),
            "rolls_summary": [{"formula": formula, "total": total, "dice": dice}],
            "whisper_user_ids": [],
            "is_blind": False,
            "timestamp": int(time.time() * 1000),
        }
        self.state["chat_messages"].append(msg)
        return (
            {"executed_macro_id": macro["foundry_macro_id"], "name": macro["name"], "total": total},
            [{"type": "chat.upsert", "data": msg}],
        )
