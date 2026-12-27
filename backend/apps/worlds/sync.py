"""Snapshot ingestion, HTML sanitization, and Foundry document normalization."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import nh3
from django.db import transaction
from django.utils import timezone

from apps.worlds.models import (
    FoundryActorSnapshot,
    FoundryChatMessage,
    FoundryMacroSnapshot,
    FoundryUserSnapshot,
    FoundryWorld,
)

# Safe HTML tags & attributes preserved from Foundry's TextEditor.enrichHTML output
ALLOWED_FOUNDRY_TAGS: set[str] = {
    "a",
    "abbr",
    "b",
    "blockquote",
    "br",
    "code",
    "dd",
    "del",
    "div",
    "dl",
    "dt",
    "em",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "hr",
    "i",
    "li",
    "ol",
    "p",
    "pre",
    "s",
    "section",
    "small",
    "span",
    "strong",
    "sub",
    "sup",
    "table",
    "tbody",
    "td",
    "tfoot",
    "th",
    "thead",
    "tr",
    "u",
    "ul",
}

ALLOWED_FOUNDRY_ATTRS: dict[str, set[str]] = {
    "*": {"class", "title", "data-uuid", "data-type", "data-id"},
    "a": {"href", "target"},
    "td": {"colspan", "rowspan"},
    "th": {"colspan", "rowspan"},
}


def sanitize_foundry_html(raw: Any) -> str:
    """Strip unsafe scripts/handlers from Foundry/5etools enriched HTML."""
    if not raw:
        return ""
    return nh3.clean(
        str(raw),
        tags=ALLOWED_FOUNDRY_TAGS,
        attributes=ALLOWED_FOUNDRY_ATTRS,
        link_rel="noopener noreferrer",
    )


def _sanitize_normalized_actor_data(data: Any) -> dict[str, Any]:
    """Recursively sanitize HTML description fields inside a normalized actor snapshot."""
    if not isinstance(data, dict):
        return {}
    cleaned = dict(data)
    if "biography_html" in cleaned:
        cleaned["biography_html"] = sanitize_foundry_html(cleaned.get("biography_html"))
    if isinstance(cleaned.get("items"), list):
        safe_items: list[dict[str, Any]] = []
        for item in cleaned["items"]:
            if not isinstance(item, dict):
                continue
            item_copy = dict(item)
            if "description_html" in item_copy:
                item_copy["description_html"] = sanitize_foundry_html(
                    item_copy.get("description_html")
                )
            safe_items.append(item_copy)
        cleaned["items"] = safe_items
    return cleaned


def _parse_timestamp(raw: Any) -> datetime:
    if isinstance(raw, (int, float)):
        # Foundry timestamps are typically milliseconds since epoch
        seconds = raw / 1000.0 if raw > 1_000_000_000_000 else float(raw)
        return datetime.fromtimestamp(seconds, tz=UTC)
    if isinstance(raw, str) and raw.strip():
        try:
            dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
            return dt if dt.tzinfo else dt.replace(tzinfo=UTC)
        except ValueError:
            pass
    return timezone.now()


def _safe_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def upsert_foundry_user(world: FoundryWorld, raw: dict[str, Any]) -> FoundryUserSnapshot | None:
    fuid = str(raw.get("foundry_user_id") or raw.get("id") or "").strip()
    if not fuid:
        return None
    obj, _ = FoundryUserSnapshot.objects.update_or_create(
        world=world,
        foundry_user_id=fuid[:64],
        defaults={
            "name": str(raw.get("name") or "Foundry User")[:120],
            "foundry_role": max(
                0, min(_safe_int(raw.get("foundry_role", raw.get("role", 1)), 1), 4)
            ),
            "color": str(raw.get("color") or "")[:32],
            "default_actor_id": str(raw.get("default_actor_id") or raw.get("character") or "")[:64],
            "is_active": bool(raw.get("is_active", raw.get("active", False))),
        },
    )
    return obj


def upsert_foundry_actor(world: FoundryWorld, raw: dict[str, Any]) -> FoundryActorSnapshot | None:
    actor_id = str(raw.get("foundry_actor_id") or raw.get("id") or "").strip()
    if not actor_id:
        return None
    ownership = raw.get("ownership") if isinstance(raw.get("ownership"), dict) else {}
    normalized = _sanitize_normalized_actor_data(raw.get("normalized_data"))
    raw_summary = raw.get("raw_summary") if isinstance(raw.get("raw_summary"), dict) else {}
    obj, _ = FoundryActorSnapshot.objects.update_or_create(
        world=world,
        foundry_actor_id=actor_id[:64],
        defaults={
            "foundry_uuid": str(raw.get("foundry_uuid") or raw.get("uuid") or "")[:120],
            "name": str(raw.get("name") or "Unnamed Actor")[:160],
            "actor_type": str(raw.get("actor_type") or raw.get("type") or "character")[:40],
            "img_path": str(raw.get("img_path") or raw.get("img") or "")[:500],
            "ownership": ownership,
            "normalized_data": normalized,
            "raw_summary": raw_summary,
            "synced_at": timezone.now(),
        },
    )
    return obj


def delete_foundry_actor(world: FoundryWorld, foundry_actor_id: str) -> bool:
    deleted, _ = FoundryActorSnapshot.objects.filter(
        world=world,
        foundry_actor_id=foundry_actor_id,
    ).delete()
    return deleted > 0


def upsert_foundry_macro(world: FoundryWorld, raw: dict[str, Any]) -> FoundryMacroSnapshot | None:
    macro_id = str(raw.get("foundry_macro_id") or raw.get("id") or "").strip()
    if not macro_id:
        return None
    ownership = raw.get("ownership") if isinstance(raw.get("ownership"), dict) else {}
    hotbar_slots = raw.get("hotbar_slots") if isinstance(raw.get("hotbar_slots"), dict) else {}
    obj, _ = FoundryMacroSnapshot.objects.update_or_create(
        world=world,
        foundry_macro_id=macro_id[:64],
        defaults={
            "name": str(raw.get("name") or "Macro")[:160],
            "macro_type": str(raw.get("macro_type") or raw.get("type") or "script")[:32],
            "img_path": str(raw.get("img_path") or raw.get("img") or "")[:500],
            "ownership": ownership,
            "hotbar_slots": hotbar_slots,
            "synced_at": timezone.now(),
        },
    )
    return obj


def delete_foundry_macro(world: FoundryWorld, foundry_macro_id: str) -> bool:
    deleted, _ = FoundryMacroSnapshot.objects.filter(
        world=world,
        foundry_macro_id=foundry_macro_id,
    ).delete()
    return deleted > 0


def upsert_foundry_chat_message(
    world: FoundryWorld,
    raw: dict[str, Any],
) -> FoundryChatMessage | None:
    msg_id = str(raw.get("foundry_message_id") or raw.get("id") or "").strip()
    if not msg_id:
        return None
    whispers_raw = raw.get("whisper_user_ids", raw.get("whisper"))
    whispers = (
        [str(w).strip() for w in whispers_raw if str(w).strip()]
        if isinstance(whispers_raw, list)
        else []
    )
    rolls = raw.get("rolls_summary") if isinstance(raw.get("rolls_summary"), list) else []
    obj, _ = FoundryChatMessage.objects.update_or_create(
        world=world,
        foundry_message_id=msg_id[:64],
        defaults={
            "author_foundry_user_id": str(
                raw.get("author_foundry_user_id") or raw.get("author") or ""
            )[:64],
            "speaker_actor_id": str(raw.get("speaker_actor_id") or "")[:64],
            "speaker_alias": str(raw.get("speaker_alias") or "")[:160],
            "flavor": sanitize_foundry_html(raw.get("flavor")),
            "content_html": sanitize_foundry_html(
                raw.get("content_html", raw.get("content", ""))
            ),
            "rolls_summary": rolls,
            "whisper_user_ids": whispers,
            "is_blind": bool(raw.get("is_blind", raw.get("blind", False))),
            "timestamp": _parse_timestamp(raw.get("timestamp")),
        },
    )
    return obj


def delete_foundry_chat_message(world: FoundryWorld, foundry_message_id: str) -> bool:
    deleted, _ = FoundryChatMessage.objects.filter(
        world=world,
        foundry_message_id=foundry_message_id,
    ).delete()
    return deleted > 0


def ingest_full_sync(world: FoundryWorld, payload: dict[str, Any]) -> dict[str, int]:
    """Atomically upsert a full Foundry World snapshot pushed on module ready / manual sync."""
    now = timezone.now()
    with transaction.atomic():
        raw_meta = payload.get("world")
        meta: dict[str, Any] = raw_meta if isinstance(raw_meta, dict) else {}
        update_fields = ["last_synced_at", "updated_at"]
        world.last_synced_at = now
        if meta.get("foundry_world_id") or meta.get("id"):
            world.foundry_world_id = str(meta.get("foundry_world_id") or meta.get("id"))[:120]
            update_fields.append("foundry_world_id")
        if meta.get("system_id") or meta.get("system"):
            world.system_id = str(meta.get("system_id") or meta.get("system"))[:64]
            update_fields.append("system_id")
        if meta.get("system_version") is not None:
            world.system_version = str(meta.get("system_version") or "")[:64]
            update_fields.append("system_version")
        if meta.get("core_version") is not None:
            world.core_version = str(meta.get("core_version") or "")[:64]
            update_fields.append("core_version")
        world.save(update_fields=update_fields)

        synced_user_ids: list[str] = []
        if isinstance(payload.get("users"), list):
            for u in payload["users"]:
                if isinstance(u, dict):
                    user_snap = upsert_foundry_user(world, u)
                    if user_snap is not None:
                        synced_user_ids.append(user_snap.foundry_user_id)
            if synced_user_ids:
                FoundryUserSnapshot.objects.filter(world=world).exclude(
                    foundry_user_id__in=synced_user_ids
                ).delete()

        synced_actor_ids: list[str] = []
        if isinstance(payload.get("actors"), list):
            for a in payload["actors"]:
                if isinstance(a, dict):
                    actor_snap = upsert_foundry_actor(world, a)
                    if actor_snap is not None:
                        synced_actor_ids.append(actor_snap.foundry_actor_id)
            FoundryActorSnapshot.objects.filter(world=world).exclude(
                foundry_actor_id__in=synced_actor_ids
            ).delete()

        synced_macro_ids: list[str] = []
        if isinstance(payload.get("macros"), list):
            for m in payload["macros"]:
                if isinstance(m, dict):
                    macro_snap = upsert_foundry_macro(world, m)
                    if macro_snap is not None:
                        synced_macro_ids.append(macro_snap.foundry_macro_id)
            FoundryMacroSnapshot.objects.filter(world=world).exclude(
                foundry_macro_id__in=synced_macro_ids
            ).delete()

        chat_count = 0
        if isinstance(payload.get("chat_messages"), list):
            for msg in payload["chat_messages"]:
                if isinstance(msg, dict) and upsert_foundry_chat_message(world, msg) is not None:
                    chat_count += 1

    return {
        "users": len(synced_user_ids),
        "actors": len(synced_actor_ids),
        "macros": len(synced_macro_ids),
        "chat_messages": chat_count,
    }
