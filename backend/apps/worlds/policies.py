"""Server-side RBAC, World isolation, and Foundry ownership visibility policies."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from apps.accounts.models import User
from apps.core.policies import PermissionDeniedError, ResourceNotFoundError
from apps.worlds.models import (
    FoundryActorSnapshot,
    FoundryChatMessage,
    FoundryMacroSnapshot,
    FoundryWorld,
    WorldMember,
    WorldRole,
)

# Foundry VTT Document Ownership Levels (CONST.DOCUMENT_OWNERSHIP_LEVELS)
OWNERSHIP_OBSERVER = 2
OWNERSHIP_OWNER = 3


@dataclass(frozen=True)
class WorldContext:
    """Resolved authenticated membership context strictly scoped to one FoundryWorld."""

    user: User
    world: FoundryWorld
    membership: WorldMember

    @property
    def is_dm(self) -> bool:
        return self.membership.role == WorldRole.DM

    @property
    def foundry_user_id(self) -> str:
        return (self.membership.foundry_user_id or "").strip()

    @property
    def assigned_actor_ids(self) -> set[str]:
        raw = self.membership.assigned_actor_ids or []
        return {str(aid).strip() for aid in raw if str(aid).strip()}

    def _ownership_level(self, ownership_map: Any) -> int:
        if not isinstance(ownership_map, dict):
            return 0
        default_level = _safe_int(ownership_map.get("default"), 0)
        fuid = self.foundry_user_id
        if fuid and fuid in ownership_map:
            return max(default_level, _safe_int(ownership_map.get(fuid), 0))
        return default_level

    def can_view_actor(self, actor: FoundryActorSnapshot) -> bool:
        if actor.world_id != self.world.id:
            return False
        if self.is_dm:
            return True
        if actor.foundry_actor_id in self.assigned_actor_ids:
            return True
        return self._ownership_level(actor.ownership) >= OWNERSHIP_OBSERVER

    def can_edit_actor(self, actor: FoundryActorSnapshot) -> bool:
        if actor.world_id != self.world.id:
            return False
        if self.is_dm:
            return True
        if actor.foundry_actor_id in self.assigned_actor_ids:
            return True
        return self._ownership_level(actor.ownership) >= OWNERSHIP_OWNER

    def can_view_macro(self, macro: FoundryMacroSnapshot) -> bool:
        if macro.world_id != self.world.id:
            return False
        if self.is_dm:
            return True
        return self._ownership_level(macro.ownership) >= OWNERSHIP_OBSERVER

    def can_view_chat_message(self, msg: FoundryChatMessage) -> bool:
        if msg.world_id != self.world.id:
            return False
        if self.is_dm:
            return True
        if msg.is_blind:
            return False
        whispers = [str(w) for w in (msg.whisper_user_ids or []) if str(w).strip()]
        if not whispers:
            return True
        fuid = self.foundry_user_id
        if not fuid:
            return False
        return fuid in whispers or msg.author_foundry_user_id == fuid


def _safe_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def resolve_world_context(user: User, world_slug: str) -> WorldContext:
    """Resolve active World membership or return 404 to prevent world enumeration."""
    world = FoundryWorld.objects.filter(slug=world_slug).first()
    if world is None:
        raise ResourceNotFoundError("World not found.")

    membership = (
        WorldMember.objects.select_related("user", "world")
        .filter(world=world, user=user)
        .first()
    )
    if membership is None:
        raise ResourceNotFoundError("World not found.")

    return WorldContext(user=user, world=world, membership=membership)


def require_world_dm(ctx: WorldContext) -> None:
    """Ensure the acting user is a DM of this Foundry World."""
    if not ctx.is_dm:
        raise PermissionDeniedError("Only a World DM can perform this action.")
