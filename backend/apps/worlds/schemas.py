"""Django Ninja Pydantic schemas for Foundry Worlds, Linking, Invites, and Snapshots."""

from __future__ import annotations

from typing import Any

from ninja import Field, Schema


class WorldCreateIn(Schema):
    title: str
    slug: str | None = None
    description: str = ""
    foundry_base_url: str = ""


class WorldUpdateIn(Schema):
    title: str | None = None
    description: str | None = None
    foundry_base_url: str | None = None


class WorldSummaryOut(Schema):
    id: str
    slug: str
    title: str
    description: str
    foundry_world_id: str
    system_id: str
    system_version: str
    core_version: str
    is_online: bool
    last_synced_at: str | None = None
    my_role: str
    my_foundry_user_id: str
    member_count: int
    actor_count: int
    created_at: str


class WorldDetailOut(WorldSummaryOut):
    foundry_base_url: str = ""
    bridge_token_prefix: str = ""
    my_assigned_actor_ids: list[str] = Field(default_factory=list)


class WorldCreatedOut(WorldDetailOut):
    bridge_token: str


class BridgeTokenRotatedOut(Schema):
    bridge_token: str
    bridge_token_prefix: str


class WorldMemberOut(Schema):
    id: str
    user_id: str
    username: str
    email: str
    role: str
    foundry_user_id: str
    foundry_user_name: str | None = None
    assigned_actor_ids: list[str] = Field(default_factory=list)
    color: str
    created_at: str


class WorldMemberUpdateIn(Schema):
    role: str | None = None
    foundry_user_id: str | None = None
    assigned_actor_ids: list[str] | None = None
    color: str | None = None


class WorldInviteCreateIn(Schema):
    label: str = ""
    default_role: str = "player"
    prebound_foundry_user_id: str = ""
    max_uses: int | None = None
    expires_in_hours: int | None = 168


class WorldInviteOut(Schema):
    id: str
    token: str
    label: str
    default_role: str
    prebound_foundry_user_id: str
    max_uses: int | None = None
    use_count: int
    expires_at: str | None = None
    revoked_at: str | None = None
    is_usable: bool
    created_at: str


class WorldInvitePreviewOut(Schema):
    world_slug: str
    world_title: str
    default_role: str
    is_usable: bool
    label: str


class FoundryUserSnapshotOut(Schema):
    foundry_user_id: str
    name: str
    foundry_role: int
    color: str
    default_actor_id: str
    is_active: bool


class FoundryActorSummaryOut(Schema):
    foundry_actor_id: str
    foundry_uuid: str
    name: str
    actor_type: str
    img_path: str
    class_summary: str
    level: int | None = None
    hp_value: int | None = None
    hp_max: int | None = None
    hp_temp: int | None = None
    ac: int | None = None
    can_edit: bool
    synced_at: str


class FoundryActorDetailOut(FoundryActorSummaryOut):
    ownership: dict[str, Any] = Field(default_factory=dict)
    normalized_data: dict[str, Any] = Field(default_factory=dict)
    raw_summary: dict[str, Any] = Field(default_factory=dict)


class FoundryMacroOut(Schema):
    foundry_macro_id: str
    name: str
    macro_type: str
    img_path: str
    synced_at: str


class FoundryChatMessageOut(Schema):
    foundry_message_id: str
    author_foundry_user_id: str
    speaker_actor_id: str
    speaker_alias: str
    flavor: str
    content_html: str
    rolls_summary: list[dict[str, Any]] = Field(default_factory=list)
    whisper_user_ids: list[str] = Field(default_factory=list)
    is_blind: bool
    timestamp: str


class BridgeFullSyncIn(Schema):
    world: dict[str, Any] = Field(default_factory=dict)
    users: list[dict[str, Any]] = Field(default_factory=list)
    actors: list[dict[str, Any]] = Field(default_factory=list)
    macros: list[dict[str, Any]] = Field(default_factory=list)
    chat_messages: list[dict[str, Any]] = Field(default_factory=list)


class BridgeFullSyncOut(Schema):
    users: int
    actors: int
    macros: int
    chat_messages: int


class StatusOut(Schema):
    status: str


class SpellSlotUpdateIn(Schema):
    key: str
    value: int


class ActorActionIn(Schema):
    """Two-way live command targeting a Foundry Actor (routed over the Bridge WebSocket)."""

    action_type: str  # "update" | "roll"
    # Update fields
    hp_value: int | None = None
    hp_temp: int | None = None
    inspiration: bool | None = None
    exhaustion: int | None = None
    death_success: int | None = None
    death_failure: int | None = None
    spell_slot: SpellSlotUpdateIn | None = None
    currency: dict[str, int] | None = None
    item_id: str | None = None
    quantity: int | None = None
    equipped: bool | None = None
    attuned: bool | None = None
    prepared: bool | None = None
    uses_value: int | None = None
    uses_spent: int | None = None
    toggle_status: str | None = None
    rest: str | None = None  # "short" | "long"
    # Roll fields ("skill" | "save" | "ability" | "initiative" | "death_save" | "item")
    roll_type: str | None = None
    key: str | None = None
    advantage: bool = False
    disadvantage: bool = False


class ActorActionOut(Schema):
    ok: bool
    command_type: str
    data: dict[str, Any] = Field(default_factory=dict)
    error: str | None = None


class WorldChatSendIn(Schema):
    content: str = ""
    formula: str = ""
    flavor: str = ""
    actor_id: str | None = None
    whisper_mode: str = "public"  # "public" | "gm" | "blind" | "custom"
    whisper_user_ids: list[str] = Field(default_factory=list)


class WorldChatSendOut(Schema):
    ok: bool
    foundry_message_id: str = ""
    total: int | None = None
    formula: str | None = None
    is_blind: bool = False


class MacroExecuteIn(Schema):
    actor_id: str | None = None


class MacroExecuteOut(Schema):
    ok: bool
    executed_macro_id: str
    name: str
    data: dict[str, Any] = Field(default_factory=dict)
