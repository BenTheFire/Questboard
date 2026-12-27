"""Django Ninja REST API for Foundry Worlds, Linking, Invites, Snapshots, and Asset Proxy."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from asgiref.sync import sync_to_async
from django.http import HttpRequest, HttpResponse
from ninja import Router, Status
from ninja.security import SessionAuth, django_auth

from apps.accounts.models import User
from apps.core.policies import PermissionDeniedError
from apps.worlds import services, sync
from apps.worlds.bridge_relay import broadcast_world_event_sync
from apps.worlds.policies import resolve_world_context
from apps.worlds.schemas import (
    ActorActionIn,
    ActorActionOut,
    BridgeFullSyncIn,
    BridgeFullSyncOut,
    BridgeTokenRotatedOut,
    FoundryActorDetailOut,
    FoundryActorSummaryOut,
    FoundryChatMessageOut,
    FoundryMacroOut,
    FoundryUserSnapshotOut,
    MacroExecuteIn,
    MacroExecuteOut,
    StatusOut,
    WorldChatSendIn,
    WorldChatSendOut,
    WorldCreatedOut,
    WorldCreateIn,
    WorldDetailOut,
    WorldInviteCreateIn,
    WorldInviteOut,
    WorldInvitePreviewOut,
    WorldMemberOut,
    WorldMemberUpdateIn,
    WorldSummaryOut,
    WorldUpdateIn,
)

router = Router(tags=["worlds"])


class AsyncDjangoAuth(SessionAuth):
    """Async-safe Django session + CSRF authentication for ASGI Ninja endpoints."""

    async def __call__(self, request: HttpRequest) -> Any:
        self._get_key(request)
        user = await request.auser()
        if user is not None and user.is_authenticated:
            return user
        return None


async_django_auth = AsyncDjangoAuth()


def _user(request: HttpRequest) -> User:
    return request.user  # type: ignore[return-value]


# -----------------------------------------------------------------------------
# Worlds CRUD & Bridge Token
# -----------------------------------------------------------------------------


@router.get(
    "/worlds",
    response=list[WorldSummaryOut],
    auth=django_auth,
    operation_id="list_my_worlds",
)
def list_my_worlds(request: HttpRequest) -> list[dict[str, Any]]:
    return services.list_worlds_for_user(_user(request))


@router.post(
    "/worlds",
    response={201: WorldCreatedOut},
    auth=django_auth,
    operation_id="create_world",
)
def create_world(request: HttpRequest, payload: WorldCreateIn) -> Status[dict[str, Any]]:
    created = services.create_world(
        user=_user(request),
        title=payload.title,
        slug=payload.slug,
        description=payload.description,
        foundry_base_url=payload.foundry_base_url,
    )
    return Status(201, created)


@router.get(
    "/worlds/{world_slug}",
    response=WorldDetailOut,
    auth=django_auth,
    operation_id="get_world_detail",
)
def get_world_detail(request: HttpRequest, world_slug: str) -> dict[str, Any]:
    ctx = resolve_world_context(_user(request), world_slug)
    return services.serialize_world_detail(ctx)


@router.patch(
    "/worlds/{world_slug}",
    response=WorldDetailOut,
    auth=django_auth,
    operation_id="update_world",
)
def update_world(
    request: HttpRequest,
    world_slug: str,
    payload: WorldUpdateIn,
) -> dict[str, Any]:
    ctx = resolve_world_context(_user(request), world_slug)
    return services.update_world_settings(
        ctx,
        title=payload.title,
        description=payload.description,
        foundry_base_url=payload.foundry_base_url,
    )


@router.post(
    "/worlds/{world_slug}/bridge-token/rotate",
    response=BridgeTokenRotatedOut,
    auth=django_auth,
    operation_id="rotate_world_bridge_token",
)
def rotate_world_bridge_token(request: HttpRequest, world_slug: str) -> dict[str, Any]:
    ctx = resolve_world_context(_user(request), world_slug)
    return services.rotate_bridge_token(ctx)


# -----------------------------------------------------------------------------
# Members & Account <-> Foundry User/Actor Linking
# -----------------------------------------------------------------------------


@router.get(
    "/worlds/{world_slug}/members",
    response=list[WorldMemberOut],
    auth=django_auth,
    operation_id="list_world_members",
)
def list_world_members(request: HttpRequest, world_slug: str) -> list[dict[str, Any]]:
    ctx = resolve_world_context(_user(request), world_slug)
    return services.list_world_members(ctx)


@router.patch(
    "/worlds/{world_slug}/members/{member_id}",
    response=WorldMemberOut,
    auth=django_auth,
    operation_id="update_world_member",
)
def update_world_member(
    request: HttpRequest,
    world_slug: str,
    member_id: UUID,
    payload: WorldMemberUpdateIn,
) -> dict[str, Any]:
    ctx = resolve_world_context(_user(request), world_slug)
    return services.update_world_member(
        ctx,
        member_id=member_id,
        role=payload.role,
        foundry_user_id=payload.foundry_user_id,
        assigned_actor_ids=payload.assigned_actor_ids,
        color=payload.color,
    )


@router.delete(
    "/worlds/{world_slug}/members/{member_id}",
    response=StatusOut,
    auth=django_auth,
    operation_id="remove_world_member",
)
def remove_world_member(
    request: HttpRequest,
    world_slug: str,
    member_id: UUID,
) -> dict[str, str]:
    ctx = resolve_world_context(_user(request), world_slug)
    return services.remove_world_member(ctx, member_id=member_id)


# -----------------------------------------------------------------------------
# World Invites
# -----------------------------------------------------------------------------


@router.get(
    "/worlds/{world_slug}/invites",
    response=list[WorldInviteOut],
    auth=django_auth,
    operation_id="list_world_invites",
)
def list_world_invites(request: HttpRequest, world_slug: str) -> list[dict[str, Any]]:
    ctx = resolve_world_context(_user(request), world_slug)
    return services.list_world_invites(ctx)


@router.post(
    "/worlds/{world_slug}/invites",
    response={201: WorldInviteOut},
    auth=django_auth,
    operation_id="create_world_invite",
)
def create_world_invite(
    request: HttpRequest,
    world_slug: str,
    payload: WorldInviteCreateIn,
) -> Status[dict[str, Any]]:
    ctx = resolve_world_context(_user(request), world_slug)
    inv = services.create_world_invite(
        ctx,
        label=payload.label,
        default_role=payload.default_role,
        prebound_foundry_user_id=payload.prebound_foundry_user_id,
        max_uses=payload.max_uses,
        expires_in_hours=payload.expires_in_hours,
    )
    return Status(201, inv)


@router.delete(
    "/worlds/{world_slug}/invites/{invite_id}",
    response=StatusOut,
    auth=django_auth,
    operation_id="revoke_world_invite",
)
def revoke_world_invite(
    request: HttpRequest,
    world_slug: str,
    invite_id: UUID,
) -> dict[str, str]:
    ctx = resolve_world_context(_user(request), world_slug)
    return services.revoke_world_invite(ctx, invite_id=invite_id)


@router.get(
    "/world-invites/{token}",
    response=WorldInvitePreviewOut,
    auth=None,
    operation_id="preview_world_invite",
)
def preview_world_invite(request: HttpRequest, token: str) -> dict[str, Any]:
    return services.preview_world_invite(token)


@router.post(
    "/world-invites/{token}/redeem",
    response=WorldSummaryOut,
    auth=django_auth,
    operation_id="redeem_world_invite",
)
def redeem_world_invite(request: HttpRequest, token: str) -> dict[str, Any]:
    return services.redeem_world_invite(_user(request), token)


# -----------------------------------------------------------------------------
# Synced Foundry Snapshots (Privacy-Filtered)
# -----------------------------------------------------------------------------


@router.get(
    "/worlds/{world_slug}/foundry-users",
    response=list[FoundryUserSnapshotOut],
    auth=django_auth,
    operation_id="list_foundry_users",
)
def list_foundry_users(request: HttpRequest, world_slug: str) -> list[dict[str, Any]]:
    ctx = resolve_world_context(_user(request), world_slug)
    return services.list_foundry_users(ctx)


@router.get(
    "/worlds/{world_slug}/actors",
    response=list[FoundryActorSummaryOut],
    auth=django_auth,
    operation_id="list_world_actors",
)
def list_world_actors(request: HttpRequest, world_slug: str) -> list[dict[str, Any]]:
    ctx = resolve_world_context(_user(request), world_slug)
    return services.list_visible_actors(ctx)


@router.get(
    "/worlds/{world_slug}/actors/{foundry_actor_id}",
    response=FoundryActorDetailOut,
    auth=django_auth,
    operation_id="get_world_actor",
)
def get_world_actor(
    request: HttpRequest,
    world_slug: str,
    foundry_actor_id: str,
) -> dict[str, Any]:
    ctx = resolve_world_context(_user(request), world_slug)
    return services.get_visible_actor(ctx, foundry_actor_id)


@router.post(
    "/worlds/{world_slug}/actors/{foundry_actor_id}/actions",
    response=ActorActionOut,
    auth=async_django_auth,
    operation_id="execute_world_actor_action",
)
async def execute_world_actor_action(
    request: HttpRequest,
    world_slug: str,
    foundry_actor_id: str,
    payload: ActorActionIn,
) -> dict[str, Any]:
    user = request.auth  # type: ignore[attr-defined]

    def _prepare() -> tuple[Any, str, str, dict[str, Any]]:
        ctx = resolve_world_context(user, world_slug)
        return services.prepare_actor_action(
            ctx,
            foundry_actor_id,
            payload.model_dump(exclude_none=True),
        )

    world, command_type, foundry_user_id, cmd_payload = await sync_to_async(_prepare)()
    return await services.execute_actor_action_async(
        world,
        command_type=command_type,
        foundry_user_id=foundry_user_id,
        cmd_payload=cmd_payload,
    )


@router.get(
    "/worlds/{world_slug}/macros",
    response=list[FoundryMacroOut],
    auth=django_auth,
    operation_id="list_world_macros",
)
def list_world_macros(request: HttpRequest, world_slug: str) -> list[dict[str, Any]]:
    ctx = resolve_world_context(_user(request), world_slug)
    return services.list_visible_macros(ctx)


@router.post(
    "/worlds/{world_slug}/macros/{foundry_macro_id}/execute",
    response=MacroExecuteOut,
    auth=async_django_auth,
    operation_id="execute_world_macro",
)
async def execute_world_macro(
    request: HttpRequest,
    world_slug: str,
    foundry_macro_id: str,
    payload: MacroExecuteIn,
) -> dict[str, Any]:
    user = request.auth  # type: ignore[attr-defined]

    def _prepare() -> tuple[Any, str, dict[str, Any], str]:
        ctx = resolve_world_context(user, world_slug)
        return services.prepare_macro_execute(
            ctx,
            foundry_macro_id,
            actor_id=payload.actor_id,
        )

    world, foundry_user_id, cmd_payload, macro_name = await sync_to_async(_prepare)()
    return await services.execute_macro_async(
        world,
        foundry_user_id=foundry_user_id,
        cmd_payload=cmd_payload,
        macro_name=macro_name,
    )


@router.get(
    "/worlds/{world_slug}/chat",
    response=list[FoundryChatMessageOut],
    auth=django_auth,
    operation_id="list_world_chat",
)
def list_world_chat(
    request: HttpRequest,
    world_slug: str,
    limit: int = 80,
) -> list[dict[str, Any]]:
    ctx = resolve_world_context(_user(request), world_slug)
    return services.list_visible_chat_messages(ctx, limit=limit)


@router.post(
    "/worlds/{world_slug}/chat",
    response=WorldChatSendOut,
    auth=async_django_auth,
    operation_id="send_world_chat",
)
async def send_world_chat(
    request: HttpRequest,
    world_slug: str,
    payload: WorldChatSendIn,
) -> dict[str, Any]:
    user = request.auth  # type: ignore[attr-defined]

    def _prepare() -> tuple[Any, str, dict[str, Any], bool, bool]:
        ctx = resolve_world_context(user, world_slug)
        world, fuid, cmd_payload, is_blind = services.prepare_chat_send(
            ctx,
            payload.model_dump(),
        )
        return world, fuid, cmd_payload, is_blind, ctx.is_dm

    world, fuid, cmd_payload, is_blind, is_dm = await sync_to_async(_prepare)()
    return await services.execute_chat_send_async(
        world,
        foundry_user_id=fuid,
        cmd_payload=cmd_payload,
        is_blind=is_blind,
        viewer_is_dm=is_dm,
    )


# -----------------------------------------------------------------------------
# Bridge HTTP Sync Fallback & Proxied Asset Endpoint
# -----------------------------------------------------------------------------


@router.post(
    "/worlds/{world_slug}/sync",
    response=BridgeFullSyncOut,
    auth=None,
    operation_id="bridge_http_full_sync",
)
def bridge_http_full_sync(
    request: HttpRequest,
    world_slug: str,
    payload: BridgeFullSyncIn,
) -> dict[str, int]:
    """HTTP fallback for full snapshot push authenticated by `X-Bloodstone-Bridge-Token`."""
    raw_token = request.headers.get("X-Bloodstone-Bridge-Token", "")
    world = services.authenticate_bridge(world_slug, raw_token)
    if world is None:
        raise PermissionDeniedError("Invalid bridge token.")
    counts = sync.ingest_full_sync(world, payload.model_dump())
    broadcast_world_event_sync(world.id, {"type": "sync.updated", "counts": counts})
    return counts


@router.get(
    "/worlds/{world_slug}/assets",
    auth=django_auth,
    operation_id="proxy_foundry_asset",
)
def proxy_foundry_asset(
    request: HttpRequest,
    world_slug: str,
    path: str,
) -> HttpResponse:
    """Proxy and cache a Foundry portrait or item icon safely for World members."""
    ctx = resolve_world_context(_user(request), world_slug)
    body, content_type = services.fetch_proxied_foundry_asset(ctx, path)
    resp = HttpResponse(body, content_type=content_type)
    resp["Cache-Control"] = "private, max-age=3600"
    return resp
