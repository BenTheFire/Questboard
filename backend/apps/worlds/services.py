"""Transactional domain services for Foundry Worlds, Invites, Linking, and Asset Proxy."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import urllib.error
import urllib.parse
import urllib.request
from datetime import timedelta
from typing import Any
from uuid import UUID

from django.core.cache import cache
from django.db import transaction
from django.utils import timezone
from django.utils.text import slugify

from apps.accounts.models import User
from apps.core.audit import record_audit_event
from apps.core.policies import DomainError, PermissionDeniedError, ResourceNotFoundError
from apps.worlds.bridge_relay import dispatch_bridge_command_async
from apps.worlds.models import (
    FoundryActorSnapshot,
    FoundryChatMessage,
    FoundryMacroSnapshot,
    FoundryUserSnapshot,
    FoundryWorld,
    WorldInvite,
    WorldMember,
    WorldRole,
)
from apps.worlds.policies import WorldContext, require_world_dm

TOKEN_PREFIX = "bsb_"
MAX_PROXY_ASSET_BYTES = 8 * 1024 * 1024  # 8 MiB
ALLOWED_ASSET_CONTENT_TYPES = {
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/webp",
    "image/gif",
    "image/svg+xml",
    "image/avif",
}


def generate_bridge_token() -> tuple[str, str, str]:
    """Generate a high-entropy bridge token returning `(plaintext, sha256_hash, display_prefix)`."""
    raw = f"{TOKEN_PREFIX}{secrets.token_urlsafe(32)}"
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    prefix = raw[:12]
    return raw, digest, prefix


def verify_bridge_token(world: FoundryWorld, raw_token: str) -> bool:
    if not raw_token or not world.bridge_token_hash:
        return False
    candidate = hashlib.sha256(raw_token.strip().encode("utf-8")).hexdigest()
    return hmac.compare_digest(candidate, world.bridge_token_hash)


def authenticate_bridge(world_slug: str, raw_token: str) -> FoundryWorld | None:
    world = FoundryWorld.objects.filter(slug=world_slug.strip()).first()
    if world is None:
        return None
    if not verify_bridge_token(world, raw_token):
        return None
    return world


def _unique_world_slug(title: str, requested_slug: str | None = None) -> str:
    base = slugify((requested_slug or title).strip())[:70] or "foundry-world"
    slug = base
    counter = 2
    while FoundryWorld.objects.filter(slug=slug).exists():
        slug = f"{base[:64]}-{counter}"
        counter += 1
    return slug


def serialize_world_summary(world: FoundryWorld, membership: WorldMember) -> dict[str, Any]:
    return {
        "id": str(world.id),
        "slug": world.slug,
        "title": world.title,
        "description": world.description,
        "foundry_world_id": world.foundry_world_id,
        "system_id": world.system_id,
        "system_version": world.system_version,
        "core_version": world.core_version,
        "is_online": world.is_online,
        "last_synced_at": world.last_synced_at.isoformat() if world.last_synced_at else None,
        "my_role": membership.role,
        "my_foundry_user_id": membership.foundry_user_id,
        "member_count": world.members.count(),
        "actor_count": world.actors.count(),
        "created_at": world.created_at.isoformat(),
    }


def serialize_world_detail(ctx: WorldContext) -> dict[str, Any]:
    base = serialize_world_summary(ctx.world, ctx.membership)
    base["foundry_base_url"] = ctx.world.foundry_base_url if ctx.is_dm else ""
    base["bridge_token_prefix"] = ctx.world.bridge_token_prefix if ctx.is_dm else ""
    base["my_assigned_actor_ids"] = list(ctx.membership.assigned_actor_ids or [])
    return base


def list_worlds_for_user(user: User) -> list[dict[str, Any]]:
    memberships = (
        WorldMember.objects.select_related("world")
        .filter(user=user)
        .order_by("world__title")
    )
    return [serialize_world_summary(m.world, m) for m in memberships]


def create_world(
    *,
    user: User,
    title: str,
    slug: str | None = None,
    description: str = "",
    foundry_base_url: str = "",
) -> dict[str, Any]:
    clean_title = title.strip()
    if not clean_title:
        raise DomainError("World title cannot be empty.")

    final_slug = _unique_world_slug(clean_title, slug)
    raw_token, token_hash, token_prefix = generate_bridge_token()

    with transaction.atomic():
        world = FoundryWorld.objects.create(
            slug=final_slug,
            title=clean_title[:160],
            description=description.strip(),
            foundry_base_url=foundry_base_url.strip().rstrip("/")[:300],
            bridge_token_hash=token_hash,
            bridge_token_prefix=token_prefix,
            created_by=user,
        )
        membership = WorldMember.objects.create(
            world=world,
            user=user,
            role=WorldRole.DM,
            color="#c82d42",
        )
        record_audit_event(
            action="world.created",
            actor=user,
            group_id=world.id,
            target_type="FoundryWorld",
            target_id=world.id,
            metadata={"slug": world.slug, "title": world.title},
        )

    ctx = WorldContext(user=user, world=world, membership=membership)
    detail = serialize_world_detail(ctx)
    detail["bridge_token"] = raw_token
    return detail


def update_world_settings(
    ctx: WorldContext,
    *,
    title: str | None = None,
    description: str | None = None,
    foundry_base_url: str | None = None,
) -> dict[str, Any]:
    require_world_dm(ctx)
    world = ctx.world
    update_fields = ["updated_at"]
    if title is not None:
        clean = title.strip()
        if not clean:
            raise DomainError("World title cannot be empty.")
        world.title = clean[:160]
        update_fields.append("title")
    if description is not None:
        world.description = description.strip()
        update_fields.append("description")
    if foundry_base_url is not None:
        world.foundry_base_url = foundry_base_url.strip().rstrip("/")[:300]
        update_fields.append("foundry_base_url")
    world.save(update_fields=update_fields)
    return serialize_world_detail(ctx)


def rotate_bridge_token(ctx: WorldContext) -> dict[str, Any]:
    require_world_dm(ctx)
    raw_token, token_hash, token_prefix = generate_bridge_token()
    with transaction.atomic():
        ctx.world.bridge_token_hash = token_hash
        ctx.world.bridge_token_prefix = token_prefix
        ctx.world.save(update_fields=["bridge_token_hash", "bridge_token_prefix", "updated_at"])
        record_audit_event(
            action="world.bridge_token_rotated",
            actor=ctx.user,
            group_id=ctx.world.id,
            target_type="FoundryWorld",
            target_id=ctx.world.id,
        )
    return {
        "bridge_token": raw_token,
        "bridge_token_prefix": token_prefix,
    }


# -----------------------------------------------------------------------------
# Members & Foundry User/Actor Account Linking
# -----------------------------------------------------------------------------


def serialize_member(
    member: WorldMember,
    foundry_users_by_id: dict[str, FoundryUserSnapshot],
) -> dict[str, Any]:
    fu = foundry_users_by_id.get(member.foundry_user_id) if member.foundry_user_id else None
    return {
        "id": str(member.id),
        "user_id": str(member.user_id),
        "username": member.user.username,
        "email": member.user.email,
        "role": member.role,
        "foundry_user_id": member.foundry_user_id,
        "foundry_user_name": fu.name if fu else None,
        "assigned_actor_ids": list(member.assigned_actor_ids or []),
        "color": member.color,
        "created_at": member.created_at.isoformat(),
    }


def list_world_members(ctx: WorldContext) -> list[dict[str, Any]]:
    members = (
        WorldMember.objects.select_related("user")
        .filter(world=ctx.world)
        .order_by("role", "user__username")
    )
    foundry_users = {
        fu.foundry_user_id: fu
        for fu in FoundryUserSnapshot.objects.filter(world=ctx.world)
    }
    return [serialize_member(m, foundry_users) for m in members]


def update_world_member(
    ctx: WorldContext,
    *,
    member_id: UUID,
    role: str | None = None,
    foundry_user_id: str | None = None,
    assigned_actor_ids: list[str] | None = None,
    color: str | None = None,
) -> dict[str, Any]:
    require_world_dm(ctx)
    member = (
        WorldMember.objects.select_related("user")
        .filter(world=ctx.world, id=member_id)
        .first()
    )
    if member is None:
        raise ResourceNotFoundError("World member not found.")

    update_fields = ["updated_at"]
    if role is not None:
        if role not in WorldRole.values:
            raise DomainError("Role must be 'dm' or 'player'.")
        if (
            member.role == WorldRole.DM
            and role != WorldRole.DM
            and WorldMember.objects.filter(world=ctx.world, role=WorldRole.DM).count() <= 1
        ):
            raise DomainError("Cannot demote the last DM of this World.")
        member.role = role
        update_fields.append("role")

    if foundry_user_id is not None:
        member.foundry_user_id = foundry_user_id.strip()[:64]
        update_fields.append("foundry_user_id")

    if assigned_actor_ids is not None:
        cleaned_ids = [str(aid).strip()[:64] for aid in assigned_actor_ids if str(aid).strip()]
        member.assigned_actor_ids = list(dict.fromkeys(cleaned_ids))
        update_fields.append("assigned_actor_ids")

    if color is not None:
        clean_color = color.strip()[:16]
        if clean_color:
            member.color = clean_color
            update_fields.append("color")

    with transaction.atomic():
        member.save(update_fields=update_fields)
        record_audit_event(
            action="world.member_updated",
            actor=ctx.user,
            group_id=ctx.world.id,
            target_type="WorldMember",
            target_id=member.id,
            metadata={
                "role": member.role,
                "foundry_user_id": member.foundry_user_id,
                "assigned_actor_ids": member.assigned_actor_ids,
            },
        )

    foundry_users = {
        fu.foundry_user_id: fu
        for fu in FoundryUserSnapshot.objects.filter(world=ctx.world)
    }
    return serialize_member(member, foundry_users)


def remove_world_member(ctx: WorldContext, *, member_id: UUID) -> dict[str, str]:
    require_world_dm(ctx)
    member = WorldMember.objects.filter(world=ctx.world, id=member_id).first()
    if member is None:
        raise ResourceNotFoundError("World member not found.")
    if (
        member.role == WorldRole.DM
        and WorldMember.objects.filter(world=ctx.world, role=WorldRole.DM).count() <= 1
    ):
        raise DomainError("Cannot remove the last DM of this World.")
    member.delete()
    return {"status": "removed"}


# -----------------------------------------------------------------------------
# World Invites
# -----------------------------------------------------------------------------


def serialize_invite(invite: WorldInvite) -> dict[str, Any]:
    return {
        "id": str(invite.id),
        "token": invite.token,
        "label": invite.label,
        "default_role": invite.default_role,
        "prebound_foundry_user_id": invite.prebound_foundry_user_id,
        "max_uses": invite.max_uses,
        "use_count": invite.use_count,
        "expires_at": invite.expires_at.isoformat() if invite.expires_at else None,
        "revoked_at": invite.revoked_at.isoformat() if invite.revoked_at else None,
        "is_usable": invite.is_usable,
        "created_at": invite.created_at.isoformat(),
    }


def list_world_invites(ctx: WorldContext) -> list[dict[str, Any]]:
    require_world_dm(ctx)
    return [serialize_invite(inv) for inv in WorldInvite.objects.filter(world=ctx.world)]


def create_world_invite(
    ctx: WorldContext,
    *,
    label: str = "",
    default_role: str = WorldRole.PLAYER,
    prebound_foundry_user_id: str = "",
    max_uses: int | None = None,
    expires_in_hours: int | None = 168,
) -> dict[str, Any]:
    require_world_dm(ctx)
    if default_role not in WorldRole.values:
        raise DomainError("default_role must be 'dm' or 'player'.")
    expires_at = (
        timezone.now() + timedelta(hours=expires_in_hours)
        if expires_in_hours is not None and expires_in_hours > 0
        else None
    )
    invite = WorldInvite.objects.create(
        world=ctx.world,
        created_by=ctx.user,
        token=secrets.token_urlsafe(24),
        label=label.strip()[:120],
        default_role=default_role,
        prebound_foundry_user_id=prebound_foundry_user_id.strip()[:64],
        max_uses=max_uses if (max_uses is not None and max_uses > 0) else None,
        expires_at=expires_at,
    )
    return serialize_invite(invite)


def revoke_world_invite(ctx: WorldContext, *, invite_id: UUID) -> dict[str, str]:
    require_world_dm(ctx)
    invite = WorldInvite.objects.filter(world=ctx.world, id=invite_id).first()
    if invite is None:
        raise ResourceNotFoundError("Invite not found.")
    invite.revoked_at = timezone.now()
    invite.save(update_fields=["revoked_at", "updated_at"])
    return {"status": "revoked"}


def preview_world_invite(token: str) -> dict[str, Any]:
    invite = WorldInvite.objects.select_related("world").filter(token=token.strip()).first()
    if invite is None:
        raise ResourceNotFoundError("Invite link not found.")
    return {
        "world_slug": invite.world.slug,
        "world_title": invite.world.title,
        "default_role": invite.default_role,
        "is_usable": invite.is_usable,
        "label": invite.label,
    }


def redeem_world_invite(user: User, token: str) -> dict[str, Any]:
    with transaction.atomic():
        invite = (
            WorldInvite.objects.select_for_update()
            .select_related("world")
            .filter(token=token.strip())
            .first()
        )
        if invite is None:
            raise ResourceNotFoundError("Invite link not found.")
        if not invite.is_usable:
            raise DomainError("This invite link has expired, been revoked, or reached its limit.")

        existing = WorldMember.objects.filter(world=invite.world, user=user).first()
        if existing is not None:
            return serialize_world_summary(invite.world, existing)

        default_color = "#3b82f6"
        if invite.prebound_foundry_user_id:
            fu = FoundryUserSnapshot.objects.filter(
                world=invite.world,
                foundry_user_id=invite.prebound_foundry_user_id,
            ).first()
            if fu and fu.color:
                default_color = fu.color[:16]

        membership = WorldMember.objects.create(
            world=invite.world,
            user=user,
            role=invite.default_role,
            foundry_user_id=invite.prebound_foundry_user_id,
            color=default_color,
        )
        invite.use_count += 1
        invite.save(update_fields=["use_count", "updated_at"])
        record_audit_event(
            action="world.invite_redeemed",
            actor=user,
            group_id=invite.world.id,
            target_type="WorldInvite",
            target_id=invite.id,
            metadata={"prebound_foundry_user_id": invite.prebound_foundry_user_id},
        )
        return serialize_world_summary(invite.world, membership)


# -----------------------------------------------------------------------------
# Synced Foundry Snapshots (Strictly Privacy-Filtered)
# -----------------------------------------------------------------------------


def list_foundry_users(ctx: WorldContext) -> list[dict[str, Any]]:
    require_world_dm(ctx)
    return [
        {
            "foundry_user_id": fu.foundry_user_id,
            "name": fu.name,
            "foundry_role": fu.foundry_role,
            "color": fu.color,
            "default_actor_id": fu.default_actor_id,
            "is_active": fu.is_active,
        }
        for fu in FoundryUserSnapshot.objects.filter(world=ctx.world)
    ]


def serialize_actor_summary(ctx: WorldContext, actor: FoundryActorSnapshot) -> dict[str, Any]:
    nd: dict[str, Any] = actor.normalized_data if isinstance(actor.normalized_data, dict) else {}
    raw_hp = nd.get("hp")
    hp: dict[str, Any] = raw_hp if isinstance(raw_hp, dict) else {}
    return {
        "foundry_actor_id": actor.foundry_actor_id,
        "foundry_uuid": actor.foundry_uuid,
        "name": actor.name,
        "actor_type": actor.actor_type,
        "img_path": actor.img_path,
        "class_summary": str(nd.get("class_summary") or ""),
        "level": nd.get("level"),
        "hp_value": hp.get("value"),
        "hp_max": hp.get("max"),
        "hp_temp": hp.get("temp"),
        "ac": nd.get("ac"),
        "can_edit": ctx.can_edit_actor(actor),
        "synced_at": actor.synced_at.isoformat(),
    }


def serialize_actor_detail(ctx: WorldContext, actor: FoundryActorSnapshot) -> dict[str, Any]:
    summary = serialize_actor_summary(ctx, actor)
    summary["ownership"] = actor.ownership if ctx.is_dm else {}
    summary["normalized_data"] = actor.normalized_data or {}
    summary["raw_summary"] = actor.raw_summary or {}
    return summary


def list_visible_actors(ctx: WorldContext) -> list[dict[str, Any]]:
    actors = FoundryActorSnapshot.objects.filter(world=ctx.world).order_by("name")
    return [serialize_actor_summary(ctx, a) for a in actors if ctx.can_view_actor(a)]


def get_visible_actor(ctx: WorldContext, foundry_actor_id: str) -> dict[str, Any]:
    actor = FoundryActorSnapshot.objects.filter(
        world=ctx.world,
        foundry_actor_id=foundry_actor_id,
    ).first()
    if actor is None or not ctx.can_view_actor(actor):
        raise ResourceNotFoundError("Actor not found.")
    return serialize_actor_detail(ctx, actor)


def resolve_acting_foundry_user_id(ctx: WorldContext) -> str:
    """Resolve the Foundry User ID used to attribute live two-way commands."""
    if ctx.foundry_user_id:
        return ctx.foundry_user_id
    if ctx.is_dm:
        gm = (
            FoundryUserSnapshot.objects.filter(world=ctx.world, foundry_role__gte=4)
            .order_by("-is_active", "name")
            .first()
        )
        if gm is not None:
            return gm.foundry_user_id
    raise DomainError(
        "Your account is not linked to a Foundry User ID in this World yet. "
        "Ask the World DM to link your account in Members & Linking.",
        error_code="foundry_user_not_linked",
    )


def prepare_actor_action(
    ctx: WorldContext,
    foundry_actor_id: str,
    action_payload: dict[str, Any],
) -> tuple[FoundryWorld, str, str, dict[str, Any]]:
    """Validate ownership & build a correlated `(world, command_type, foundry_user_id, payload)`."""
    actor = FoundryActorSnapshot.objects.filter(
        world=ctx.world,
        foundry_actor_id=foundry_actor_id,
    ).first()
    if actor is None or not ctx.can_view_actor(actor):
        raise ResourceNotFoundError("Actor not found.")
    if not ctx.can_edit_actor(actor):
        raise PermissionDeniedError("You have read-only Observer access to this character.")

    action_type = str(action_payload.get("action_type") or "").strip().lower()
    if action_type not in ("update", "roll"):
        raise DomainError("action_type must be 'update' or 'roll'.")

    foundry_user_id = resolve_acting_foundry_user_id(ctx)
    command_type = "actor.update" if action_type == "update" else "actor.roll"

    cmd_payload: dict[str, Any] = {"actor_id": actor.foundry_actor_id}
    if action_type == "update":
        allowed_keys = (
            "hp_value",
            "hp_temp",
            "inspiration",
            "exhaustion",
            "death_success",
            "death_failure",
            "spell_slot",
            "currency",
            "item_id",
            "quantity",
            "equipped",
            "attuned",
            "prepared",
            "uses_value",
            "uses_spent",
            "toggle_status",
            "rest",
        )
        for k in allowed_keys:
            val = action_payload.get(k)
            if val is not None:
                cmd_payload[k] = val
        if len(cmd_payload) == 1:
            raise DomainError("At least one actor update field must be provided.")
        if cmd_payload.get("rest") not in (None, "short", "long"):
            raise DomainError("rest must be 'short' or 'long'.")
    else:
        roll_type = str(action_payload.get("roll_type") or "").strip().lower()
        allowed_rolls = ("skill", "save", "ability", "initiative", "death_save", "item")
        if roll_type not in allowed_rolls:
            raise DomainError(f"roll_type must be one of: {', '.join(allowed_rolls)}.")
        cmd_payload["roll_type"] = roll_type
        if action_payload.get("key") is not None:
            cmd_payload["key"] = str(action_payload["key"]).strip()[:32]
        if action_payload.get("item_id") is not None:
            cmd_payload["item_id"] = str(action_payload["item_id"]).strip()[:64]
        cmd_payload["advantage"] = bool(action_payload.get("advantage", False))
        cmd_payload["disadvantage"] = bool(action_payload.get("disadvantage", False))

    return ctx.world, command_type, foundry_user_id, cmd_payload


async def execute_actor_action_async(
    world: FoundryWorld,
    *,
    command_type: str,
    foundry_user_id: str,
    cmd_payload: dict[str, Any],
) -> dict[str, Any]:
    """Dispatch a validated actor command natively on the ASGI event loop."""
    result = await dispatch_bridge_command_async(
        world,
        command_type=command_type,
        foundry_user_id=foundry_user_id,
        payload=cmd_payload,
    )
    if not result.get("ok"):
        raise DomainError(
            str(result.get("error") or "Foundry rejected this action."),
            error_code="foundry_command_failed",
        )
    data = result.get("data")
    return {
        "ok": True,
        "command_type": command_type,
        "data": data if isinstance(data, dict) else {},
        "error": None,
    }


def _gm_foundry_user_ids(world: FoundryWorld) -> list[str]:
    return list(
        FoundryUserSnapshot.objects.filter(world=world, foundry_role__gte=4).values_list(
            "foundry_user_id", flat=True
        )
    )


def prepare_chat_send(
    ctx: WorldContext,
    payload: dict[str, Any],
) -> tuple[FoundryWorld, str, dict[str, Any], bool]:
    """Validate chat/roll/whisper request and build a `chat.send` Foundry bridge command."""
    foundry_user_id = resolve_acting_foundry_user_id(ctx)
    content = str(payload.get("content") or "").strip()
    formula = str(payload.get("formula") or "").strip()
    flavor = str(payload.get("flavor") or "").strip()[:160]
    whisper_mode = str(payload.get("whisper_mode") or "public").strip().lower()

    if whisper_mode not in ("public", "gm", "blind", "custom"):
        raise DomainError("whisper_mode must be 'public', 'gm', 'blind', or 'custom'.")

    # Support slash commands directly in chat content: /r, /roll, /gmroll, /blindroll
    if not formula and content.startswith("/"):
        lowered = content.lower()
        for prefix, forced_mode in (
            ("/blindroll ", "blind"),
            ("/broll ", "blind"),
            ("/br ", "blind"),
            ("/gmroll ", "gm"),
            ("/gmr ", "gm"),
            ("/roll ", None),
            ("/r ", None),
        ):
            if lowered.startswith(prefix):
                formula = content[len(prefix) :].strip()
                content = ""
                if forced_mode is not None:
                    whisper_mode = forced_mode
                break

    if not content and not formula:
        raise DomainError("Provide a chat message or dice roll formula.")
    if len(content) > 4000:
        raise DomainError("Chat message exceeds 4000 characters.")
    if len(formula) > 200:
        raise DomainError("Dice formula exceeds 200 characters.")

    actor_id_raw = str(payload.get("actor_id") or "").strip()
    speaker_actor_id = ""
    if actor_id_raw:
        actor = FoundryActorSnapshot.objects.filter(
            world=ctx.world,
            foundry_actor_id=actor_id_raw,
        ).first()
        if actor is None or not ctx.can_view_actor(actor):
            raise ResourceNotFoundError("Speaker actor not found.")
        speaker_actor_id = actor.foundry_actor_id

    whisper_ids: list[str] = []
    is_blind = False
    if whisper_mode == "gm":
        whisper_ids = _gm_foundry_user_ids(ctx.world)
    elif whisper_mode == "blind":
        whisper_ids = _gm_foundry_user_ids(ctx.world)
        is_blind = True
    elif whisper_mode == "custom":
        raw_targets = payload.get("whisper_user_ids") or []
        whisper_ids = [str(uid).strip()[:64] for uid in raw_targets if str(uid).strip()]

    cmd_payload: dict[str, Any] = {
        "content": content,
        "formula": formula,
        "flavor": flavor,
        "whisper_user_ids": whisper_ids,
        "is_blind": is_blind,
    }
    if speaker_actor_id:
        cmd_payload["actor_id"] = speaker_actor_id

    return ctx.world, foundry_user_id, cmd_payload, is_blind


async def execute_chat_send_async(
    world: FoundryWorld,
    *,
    foundry_user_id: str,
    cmd_payload: dict[str, Any],
    is_blind: bool,
    viewer_is_dm: bool,
) -> dict[str, Any]:
    result = await dispatch_bridge_command_async(
        world,
        command_type="chat.send",
        foundry_user_id=foundry_user_id,
        payload=cmd_payload,
    )
    if not result.get("ok"):
        raise DomainError(
            str(result.get("error") or "Foundry rejected this chat message."),
            error_code="foundry_command_failed",
        )
    raw_data = result.get("data")
    data: dict[str, Any] = raw_data if isinstance(raw_data, dict) else {}
    hide_result = is_blind and not viewer_is_dm
    return {
        "ok": True,
        "foundry_message_id": str(data.get("foundry_message_id") or ""),
        "total": None if hide_result else data.get("total"),
        "formula": None if hide_result else data.get("formula"),
        "is_blind": is_blind,
    }


def prepare_macro_execute(
    ctx: WorldContext,
    foundry_macro_id: str,
    *,
    actor_id: str | None = None,
) -> tuple[FoundryWorld, str, dict[str, Any], str]:
    """Validate macro & optional actor permissions before executing in Foundry."""
    macro = FoundryMacroSnapshot.objects.filter(
        world=ctx.world,
        foundry_macro_id=foundry_macro_id,
    ).first()
    if macro is None or not ctx.can_view_macro(macro):
        raise ResourceNotFoundError("Macro not found.")

    foundry_user_id = resolve_acting_foundry_user_id(ctx)
    cmd_payload: dict[str, Any] = {"macro_id": macro.foundry_macro_id}

    clean_actor = str(actor_id or "").strip()
    if clean_actor:
        actor = FoundryActorSnapshot.objects.filter(
            world=ctx.world,
            foundry_actor_id=clean_actor,
        ).first()
        if actor is None or not ctx.can_view_actor(actor):
            raise ResourceNotFoundError("Actor not found.")
        if not ctx.can_edit_actor(actor):
            raise PermissionDeniedError("You must own this actor to run a macro as them.")
        cmd_payload["actor_id"] = actor.foundry_actor_id

    return ctx.world, foundry_user_id, cmd_payload, macro.name


async def execute_macro_async(
    world: FoundryWorld,
    *,
    foundry_user_id: str,
    cmd_payload: dict[str, Any],
    macro_name: str,
) -> dict[str, Any]:
    result = await dispatch_bridge_command_async(
        world,
        command_type="macro.execute",
        foundry_user_id=foundry_user_id,
        payload=cmd_payload,
    )
    if not result.get("ok"):
        raise DomainError(
            str(result.get("error") or "Foundry rejected macro execution."),
            error_code="foundry_command_failed",
        )
    raw_data = result.get("data")
    data: dict[str, Any] = raw_data if isinstance(raw_data, dict) else {}
    return {
        "ok": True,
        "executed_macro_id": str(data.get("executed_macro_id") or cmd_payload["macro_id"]),
        "name": str(data.get("name") or macro_name),
        "data": data,
    }


def list_visible_macros(ctx: WorldContext) -> list[dict[str, Any]]:
    macros = FoundryMacroSnapshot.objects.filter(world=ctx.world).order_by("name")
    return [
        {
            "foundry_macro_id": m.foundry_macro_id,
            "name": m.name,
            "macro_type": m.macro_type,
            "img_path": m.img_path,
            "synced_at": m.synced_at.isoformat(),
        }
        for m in macros
        if ctx.can_view_macro(m)
    ]


def serialize_chat_message(msg: FoundryChatMessage) -> dict[str, Any]:
    return {
        "foundry_message_id": msg.foundry_message_id,
        "author_foundry_user_id": msg.author_foundry_user_id,
        "speaker_actor_id": msg.speaker_actor_id,
        "speaker_alias": msg.speaker_alias,
        "flavor": msg.flavor,
        "content_html": msg.content_html,
        "rolls_summary": msg.rolls_summary or [],
        "whisper_user_ids": msg.whisper_user_ids or [],
        "is_blind": msg.is_blind,
        "timestamp": msg.timestamp.isoformat(),
    }


def list_visible_chat_messages(ctx: WorldContext, *, limit: int = 80) -> list[dict[str, Any]]:
    qs = FoundryChatMessage.objects.filter(world=ctx.world).order_by("-timestamp")
    visible: list[FoundryChatMessage] = []
    cap = min(max(limit, 1), 200)
    for msg in qs[: cap * 3]:
        if ctx.can_view_chat_message(msg):
            visible.append(msg)
            if len(visible) >= cap:
                break
    visible.reverse()
    return [serialize_chat_message(m) for m in visible]


# -----------------------------------------------------------------------------
# Safe Foundry Asset Proxy (Portraits & Item Icons Cached in Valkey)
# -----------------------------------------------------------------------------


def validate_foundry_asset_path(raw_path: str) -> str:
    """Validate that an asset path is a safe relative Foundry path (zero SSRF or traversal)."""
    cleaned = raw_path.strip().lstrip("/")
    if not cleaned:
        raise DomainError("Asset path is required.")
    lowered = cleaned.lower()
    if lowered.startswith(("http://", "https://", "data:", "file:", "//")):
        raise DomainError("External asset URLs are not permitted through the asset proxy.")
    parsed = urllib.parse.urlsplit(cleaned)
    if parsed.scheme or parsed.netloc:
        raise DomainError("Invalid asset path.")
    segments = [seg for seg in parsed.path.split("/") if seg]
    if not segments or any(seg in (".", "..") for seg in segments):
        raise DomainError("Path traversal is not permitted.")
    return "/".join(segments)


def fetch_proxied_foundry_asset(ctx: WorldContext, raw_path: str) -> tuple[bytes, str]:
    """Fetch & cache a Foundry portrait/icon from the World's Foundry VM."""
    safe_path = validate_foundry_asset_path(raw_path)
    cache_key = f"foundry_asset:{ctx.world.id}:{hashlib.sha256(safe_path.encode()).hexdigest()}"
    cached = cache.get(cache_key)
    if isinstance(cached, tuple) and len(cached) == 2:
        return cached[0], cached[1]

    base_url = (ctx.world.foundry_base_url or "").strip().rstrip("/")
    if not base_url:
        raise ResourceNotFoundError("Foundry base URL is not configured for this World.")
    parsed_base = urllib.parse.urlsplit(base_url)
    if parsed_base.scheme not in ("http", "https") or not parsed_base.netloc:
        raise DomainError("Invalid Foundry base URL configured on this World.")

    encoded_path = "/".join(urllib.parse.quote(seg) for seg in safe_path.split("/"))
    target_url = f"{base_url}/{encoded_path}"

    req = urllib.request.Request(target_url, headers={"User-Agent": "BloodstoneBridgeProxy/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=6) as resp:  # noqa: S310
            ctype = (resp.headers.get("Content-Type") or "").split(";")[0].strip().lower()
            if ctype not in ALLOWED_ASSET_CONTENT_TYPES:
                raise PermissionDeniedError("Requested Foundry asset is not a supported image.")
            body = resp.read(MAX_PROXY_ASSET_BYTES + 1)
            if len(body) > MAX_PROXY_ASSET_BYTES:
                raise DomainError("Foundry asset exceeds maximum allowed size.")
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            raise ResourceNotFoundError("Asset not found on Foundry server.") from exc
        raise DomainError(f"Foundry server returned HTTP {exc.code}.") from exc
    except urllib.error.URLError as exc:
        raise DomainError("Unable to reach Foundry server for asset.") from exc

    cache.set(cache_key, (body, ctype), timeout=3600)
    return body, ctype
