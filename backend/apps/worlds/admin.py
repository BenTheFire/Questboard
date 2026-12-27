"""Django admin registration for Foundry Worlds & cached document snapshots."""

from __future__ import annotations

from django.contrib import admin

from apps.worlds.models import (
    FoundryActorSnapshot,
    FoundryChatMessage,
    FoundryMacroSnapshot,
    FoundryUserSnapshot,
    FoundryWorld,
    WorldInvite,
    WorldMember,
)


@admin.register(FoundryWorld)
class FoundryWorldAdmin(admin.ModelAdmin):
    list_display = ("title", "slug", "foundry_world_id", "system_id", "is_online", "last_synced_at")
    list_filter = ("is_online", "system_id")
    search_fields = ("title", "slug", "foundry_world_id")


@admin.register(WorldMember)
class WorldMemberAdmin(admin.ModelAdmin):
    list_display = ("user", "world", "role", "foundry_user_id", "created_at")
    list_filter = ("role", "world")
    search_fields = ("user__username", "foundry_user_id")


@admin.register(WorldInvite)
class WorldInviteAdmin(admin.ModelAdmin):
    list_display = ("world", "label", "default_role", "use_count", "max_uses", "expires_at")
    list_filter = ("default_role", "world")


@admin.register(FoundryUserSnapshot)
class FoundryUserSnapshotAdmin(admin.ModelAdmin):
    list_display = ("name", "foundry_user_id", "world", "foundry_role", "is_active")
    list_filter = ("world", "is_active")


@admin.register(FoundryActorSnapshot)
class FoundryActorSnapshotAdmin(admin.ModelAdmin):
    list_display = ("name", "actor_type", "foundry_actor_id", "world", "synced_at")
    list_filter = ("world", "actor_type")
    search_fields = ("name", "foundry_actor_id")


@admin.register(FoundryMacroSnapshot)
class FoundryMacroSnapshotAdmin(admin.ModelAdmin):
    list_display = ("name", "macro_type", "foundry_macro_id", "world", "synced_at")
    list_filter = ("world", "macro_type")


@admin.register(FoundryChatMessage)
class FoundryChatMessageAdmin(admin.ModelAdmin):
    list_display = ("speaker_alias", "foundry_message_id", "world", "is_blind", "timestamp")
    list_filter = ("world", "is_blind")
