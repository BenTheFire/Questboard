"""Database models for Foundry Worlds, Account Linking, and Cached Document Snapshots."""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.core.models import TimeStampedModel


class WorldRole(models.TextChoices):
    DM = "dm", "Dungeon Master"
    PLAYER = "player", "Player"


class FoundryWorld(TimeStampedModel):
    """Represents a single Foundry VTT World paired with Bloodstone."""

    slug = models.SlugField(max_length=80, unique=True, db_index=True)
    title = models.CharField(max_length=160)
    description = models.TextField(blank=True, default="")
    foundry_world_id = models.CharField(max_length=120, blank=True, default="", db_index=True)
    foundry_base_url = models.CharField(max_length=300, blank=True, default="")
    bridge_token_hash = models.CharField(max_length=128)
    bridge_token_prefix = models.CharField(max_length=24, blank=True, default="")
    system_id = models.CharField(max_length=64, blank=True, default="dnd5e")
    system_version = models.CharField(max_length=64, blank=True, default="")
    core_version = models.CharField(max_length=64, blank=True, default="")
    is_online = models.BooleanField(default=False, db_index=True)
    last_synced_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="created_worlds",
    )

    class Meta:
        ordering = ["title"]

    def __str__(self) -> str:
        return f"{self.title} ({self.slug})"


class WorldMember(TimeStampedModel):
    """Links a Bloodstone User account to a Foundry World, Foundry User ID, and Actors."""

    world = models.ForeignKey(
        FoundryWorld,
        on_delete=models.CASCADE,
        related_name="members",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="world_memberships",
    )
    role = models.CharField(
        max_length=16,
        choices=WorldRole.choices,
        default=WorldRole.PLAYER,
        db_index=True,
    )
    foundry_user_id = models.CharField(max_length=64, blank=True, default="", db_index=True)
    assigned_actor_ids = models.JSONField(default=list, blank=True)
    color = models.CharField(max_length=16, blank=True, default="#c82d42")

    class Meta:
        ordering = ["role", "user__username"]
        constraints = [
            models.UniqueConstraint(
                fields=["world", "user"],
                name="world_member_unique_user",
            ),
        ]
        indexes = [
            models.Index(fields=["world", "role"], name="world_mem_role_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.user} @ {self.world.slug} ({self.role})"


class WorldInvite(TimeStampedModel):
    """Tokenized invite link for joining a World (optionally pre-bound to a Foundry User)."""

    world = models.ForeignKey(
        FoundryWorld,
        on_delete=models.CASCADE,
        related_name="invites",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="created_world_invites",
    )
    token = models.CharField(max_length=64, unique=True, db_index=True)
    label = models.CharField(max_length=120, blank=True, default="")
    default_role = models.CharField(
        max_length=16,
        choices=WorldRole.choices,
        default=WorldRole.PLAYER,
    )
    prebound_foundry_user_id = models.CharField(max_length=64, blank=True, default="")
    max_uses = models.PositiveIntegerField(null=True, blank=True)
    use_count = models.PositiveIntegerField(default=0)
    expires_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    @property
    def is_usable(self) -> bool:
        if self.revoked_at is not None:
            return False
        if self.expires_at is not None and self.expires_at <= timezone.now():
            return False
        return not (self.max_uses is not None and self.use_count >= self.max_uses)


class FoundryUserSnapshot(TimeStampedModel):
    """Synced directory of Foundry User documents inside a World."""

    world = models.ForeignKey(
        FoundryWorld,
        on_delete=models.CASCADE,
        related_name="foundry_users",
    )
    foundry_user_id = models.CharField(max_length=64)
    name = models.CharField(max_length=120)
    foundry_role = models.PositiveSmallIntegerField(default=1)
    color = models.CharField(max_length=32, blank=True, default="")
    default_actor_id = models.CharField(max_length=64, blank=True, default="")
    is_active = models.BooleanField(default=False)

    class Meta:
        ordering = ["-foundry_role", "name"]
        constraints = [
            models.UniqueConstraint(
                fields=["world", "foundry_user_id"],
                name="foundry_user_unique_per_world",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.foundry_user_id})"


class FoundryActorSnapshot(TimeStampedModel):
    """Cached computed Foundry Actor document for 24/7 mobile & desktop viewing."""

    world = models.ForeignKey(
        FoundryWorld,
        on_delete=models.CASCADE,
        related_name="actors",
    )
    foundry_actor_id = models.CharField(max_length=64)
    foundry_uuid = models.CharField(max_length=120, blank=True, default="")
    name = models.CharField(max_length=160)
    actor_type = models.CharField(max_length=40, default="character", db_index=True)
    img_path = models.CharField(max_length=500, blank=True, default="")
    ownership = models.JSONField(default=dict, blank=True)
    normalized_data = models.JSONField(default=dict, blank=True)
    raw_summary = models.JSONField(default=dict, blank=True)
    synced_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["world", "foundry_actor_id"],
                name="foundry_actor_unique_per_world",
            ),
        ]
        indexes = [
            models.Index(fields=["world", "actor_type"], name="f_actor_world_type_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.name} [{self.foundry_actor_id}]"


class FoundryMacroSnapshot(TimeStampedModel):
    """Cached Foundry Macro document accessible to linked users."""

    world = models.ForeignKey(
        FoundryWorld,
        on_delete=models.CASCADE,
        related_name="macros",
    )
    foundry_macro_id = models.CharField(max_length=64)
    name = models.CharField(max_length=160)
    macro_type = models.CharField(max_length=32, default="script")
    img_path = models.CharField(max_length=500, blank=True, default="")
    ownership = models.JSONField(default=dict, blank=True)
    hotbar_slots = models.JSONField(default=dict, blank=True)
    synced_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["world", "foundry_macro_id"],
                name="foundry_macro_unique_per_world",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.name} [{self.foundry_macro_id}]"


class FoundryChatMessage(TimeStampedModel):
    """Cached Foundry ChatMessage with whisper & blind-roll metadata."""

    world = models.ForeignKey(
        FoundryWorld,
        on_delete=models.CASCADE,
        related_name="chat_messages",
    )
    foundry_message_id = models.CharField(max_length=64)
    author_foundry_user_id = models.CharField(max_length=64, blank=True, default="")
    speaker_actor_id = models.CharField(max_length=64, blank=True, default="")
    speaker_alias = models.CharField(max_length=160, blank=True, default="")
    flavor = models.TextField(blank=True, default="")
    content_html = models.TextField(blank=True, default="")
    rolls_summary = models.JSONField(default=list, blank=True)
    whisper_user_ids = models.JSONField(default=list, blank=True)
    is_blind = models.BooleanField(default=False)
    timestamp = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ["timestamp"]
        constraints = [
            models.UniqueConstraint(
                fields=["world", "foundry_message_id"],
                name="foundry_chat_unique_per_world",
            ),
        ]
        indexes = [
            models.Index(fields=["world", "timestamp"], name="f_chat_world_ts_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.speaker_alias or 'Chat'} ({self.foundry_message_id})"
