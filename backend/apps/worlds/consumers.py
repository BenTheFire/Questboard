"""WebSocket consumers for the Foundry VTT v14 Bridge and Bloodstone World Clients."""

from __future__ import annotations

from typing import Any
from urllib.parse import parse_qs
from uuid import UUID

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer

from apps.accounts.models import User
from apps.core.policies import DomainError
from apps.worlds import services, sync
from apps.worlds.bridge_relay import (
    broadcast_world_event_async,
    foundry_bridge_group,
    world_clients_group,
)
from apps.worlds.models import (
    FoundryActorSnapshot,
    FoundryChatMessage,
    FoundryWorld,
)
from apps.worlds.policies import resolve_world_context

UNAUTHENTICATED_CLOSE_CODE = 4401
FORBIDDEN_CLOSE_CODE = 4403


@database_sync_to_async
def _authenticate_bridge_sync(world_slug: str, raw_token: str) -> FoundryWorld | None:
    return services.authenticate_bridge(world_slug, raw_token)


@database_sync_to_async
def _set_world_online(world_id: UUID, *, is_online: bool) -> None:
    FoundryWorld.objects.filter(id=world_id).update(is_online=is_online)


@database_sync_to_async
def _ingest_full_sync(world_id: UUID, payload: dict[str, Any]) -> dict[str, int]:
    world = FoundryWorld.objects.get(id=world_id)
    return sync.ingest_full_sync(world, payload)


@database_sync_to_async
def _ingest_actor_upsert(world_id: UUID, actor_raw: dict[str, Any]) -> str | None:
    world = FoundryWorld.objects.get(id=world_id)
    obj = sync.upsert_foundry_actor(world, actor_raw)
    return obj.foundry_actor_id if obj else None


@database_sync_to_async
def _ingest_actor_delete(world_id: UUID, foundry_actor_id: str) -> bool:
    world = FoundryWorld.objects.get(id=world_id)
    return sync.delete_foundry_actor(world, foundry_actor_id)


@database_sync_to_async
def _ingest_user_upsert(world_id: UUID, user_raw: dict[str, Any]) -> str | None:
    world = FoundryWorld.objects.get(id=world_id)
    obj = sync.upsert_foundry_user(world, user_raw)
    return obj.foundry_user_id if obj else None


@database_sync_to_async
def _ingest_macro_upsert(world_id: UUID, macro_raw: dict[str, Any]) -> str | None:
    world = FoundryWorld.objects.get(id=world_id)
    obj = sync.upsert_foundry_macro(world, macro_raw)
    return obj.foundry_macro_id if obj else None


@database_sync_to_async
def _ingest_macro_delete(world_id: UUID, foundry_macro_id: str) -> bool:
    world = FoundryWorld.objects.get(id=world_id)
    return sync.delete_foundry_macro(world, foundry_macro_id)


@database_sync_to_async
def _ingest_chat_upsert(world_id: UUID, msg_raw: dict[str, Any]) -> str | None:
    world = FoundryWorld.objects.get(id=world_id)
    obj = sync.upsert_foundry_chat_message(world, msg_raw)
    return obj.foundry_message_id if obj else None


@database_sync_to_async
def _ingest_chat_delete(world_id: UUID, foundry_message_id: str) -> bool:
    world = FoundryWorld.objects.get(id=world_id)
    return sync.delete_foundry_chat_message(world, foundry_message_id)


@database_sync_to_async
def _resolve_client_world(user: User, world_slug: str) -> tuple[UUID, str]:
    ctx = resolve_world_context(user, world_slug)
    return ctx.world.id, ctx.membership.role


@database_sync_to_async
def _project_event_for_client(
    user: User,
    world_slug: str,
    event: dict[str, Any],
) -> dict[str, Any] | None:
    """Apply strict server-side per-viewer filtering before forwarding an event to a client."""
    try:
        ctx = resolve_world_context(user, world_slug)
    except DomainError:
        return None

    ev_type = str(event.get("type") or "")
    if ev_type in ("world.status", "sync.updated", "macros.updated"):
        return event

    if ev_type == "actor.updated":
        actor_id = str(event.get("foundry_actor_id") or "")
        actor = FoundryActorSnapshot.objects.filter(
            world=ctx.world,
            foundry_actor_id=actor_id,
        ).first()
        if actor is None or not ctx.can_view_actor(actor):
            return None
        return {
            "type": "actor.updated",
            "data": services.serialize_actor_summary(ctx, actor),
        }

    if ev_type == "actor.deleted":
        return event

    if ev_type == "chat.message":
        msg_id = str(event.get("foundry_message_id") or "")
        msg = FoundryChatMessage.objects.filter(
            world=ctx.world,
            foundry_message_id=msg_id,
        ).first()
        if msg is None or not ctx.can_view_chat_message(msg):
            return None
        return {
            "type": "chat.message",
            "data": services.serialize_chat_message(msg),
        }

    if ev_type == "chat.deleted":
        return event

    return None


class FoundryBridgeConsumer(AsyncJsonWebsocketConsumer):
    """Persistent outbound WebSocket endpoint for `bloodstone-bridge` on Foundry VTT v14.366.

    Authenticates either via query params (`?world=<slug>&token=<secret>`) or via an
    initial `{"type": "bridge.auth", "world_slug": ..., "token": ...}` frame.
    """

    world_id: UUID | None = None
    world_slug: str = ""
    bridge_group: str | None = None
    _pending_replies: dict[str, str]

    async def connect(self) -> None:
        self._pending_replies = {}
        self.world_id = None
        self.world_slug = ""
        self.bridge_group = None

        qs_raw = self.scope.get("query_string", b"").decode("utf-8", errors="ignore")
        qs = parse_qs(qs_raw)
        q_slug = (qs.get("world") or [""])[0].strip()
        q_token = (qs.get("token") or [""])[0].strip()

        if q_slug and q_token:
            world = await _authenticate_bridge_sync(q_slug, q_token)
            if world is None:
                await self.close(code=UNAUTHENTICATED_CLOSE_CODE)
                return
            await self.accept()
            await self._bind_world(world)
            return

        # Allow first-frame authentication so bridge tokens never have to appear in URLs
        await self.accept()

    async def _bind_world(self, world: FoundryWorld) -> None:
        self.world_id = world.id
        self.world_slug = world.slug
        self.bridge_group = foundry_bridge_group(world.id)
        assert self.channel_layer is not None
        await self.channel_layer.group_add(self.bridge_group, self.channel_name)
        await _set_world_online(world.id, is_online=True)
        await broadcast_world_event_async(
            world.id,
            {"type": "world.status", "world_slug": world.slug, "is_online": True},
        )
        await self.send_json(
            {
                "type": "bridge.ready",
                "world_id": str(world.id),
                "world_slug": world.slug,
            }
        )

    async def disconnect(self, code: int) -> None:
        if self.bridge_group and self.channel_layer is not None:
            await self.channel_layer.group_discard(self.bridge_group, self.channel_name)
        if self.world_id is not None:
            await _set_world_online(self.world_id, is_online=False)
            await broadcast_world_event_async(
                self.world_id,
                {"type": "world.status", "world_slug": self.world_slug, "is_online": False},
            )
        self._pending_replies.clear()

    async def receive_json(self, content: dict[str, Any], **kwargs: Any) -> None:
        if not isinstance(content, dict):
            await self.send_json({"type": "error", "detail": "JSON object expected."})
            return

        msg_type = str(content.get("type") or "")

        if msg_type == "ping":
            await self.send_json({"type": "pong"})
            return

        if self.world_id is None:
            if msg_type != "bridge.auth":
                await self.close(code=UNAUTHENTICATED_CLOSE_CODE)
                return
            slug = str(content.get("world_slug") or "").strip()
            token = str(content.get("token") or "").strip()
            world = await _authenticate_bridge_sync(slug, token)
            if world is None:
                await self.close(code=UNAUTHENTICATED_CLOSE_CODE)
                return
            await self._bind_world(world)
            return

        if msg_type == "sync.full":
            payload = content.get("data") if isinstance(content.get("data"), dict) else content
            counts = await _ingest_full_sync(self.world_id, payload)
            await broadcast_world_event_async(
                self.world_id,
                {"type": "sync.updated", "counts": counts},
            )
            await self.send_json({"type": "sync.ack", "counts": counts})
            return

        if msg_type == "actor.upsert":
            raw = content.get("data")
            if isinstance(raw, dict):
                actor_id = await _ingest_actor_upsert(self.world_id, raw)
                if actor_id:
                    await broadcast_world_event_async(
                        self.world_id,
                        {"type": "actor.updated", "foundry_actor_id": actor_id},
                    )
            return

        if msg_type == "actor.delete":
            actor_id = str(content.get("foundry_actor_id") or "").strip()
            if actor_id and await _ingest_actor_delete(self.world_id, actor_id):
                await broadcast_world_event_async(
                    self.world_id,
                    {"type": "actor.deleted", "foundry_actor_id": actor_id},
                )
            return

        if msg_type == "user.upsert":
            raw = content.get("data")
            if isinstance(raw, dict):
                await _ingest_user_upsert(self.world_id, raw)
                await broadcast_world_event_async(self.world_id, {"type": "sync.updated"})
            return

        if msg_type == "macro.upsert":
            raw = content.get("data")
            if isinstance(raw, dict):
                await _ingest_macro_upsert(self.world_id, raw)
                await broadcast_world_event_async(self.world_id, {"type": "macros.updated"})
            return

        if msg_type == "macro.delete":
            macro_id = str(content.get("foundry_macro_id") or "").strip()
            if macro_id and await _ingest_macro_delete(self.world_id, macro_id):
                await broadcast_world_event_async(self.world_id, {"type": "macros.updated"})
            return

        if msg_type == "chat.upsert":
            raw = content.get("data")
            if isinstance(raw, dict):
                msg_id = await _ingest_chat_upsert(self.world_id, raw)
                if msg_id:
                    await broadcast_world_event_async(
                        self.world_id,
                        {"type": "chat.message", "foundry_message_id": msg_id},
                    )
            return

        if msg_type == "chat.delete":
            msg_id = str(content.get("foundry_message_id") or "").strip()
            if msg_id and await _ingest_chat_delete(self.world_id, msg_id):
                await broadcast_world_event_async(
                    self.world_id,
                    {"type": "chat.deleted", "foundry_message_id": msg_id},
                )
            return

        if msg_type == "cmd.result":
            req_id = str(content.get("request_id") or "").strip()
            reply_channel = self._pending_replies.pop(req_id, None)
            if reply_channel and self.channel_layer is not None:
                await self.channel_layer.send(
                    reply_channel,
                    {
                        "type": "bridge.reply",
                        "result": {
                            "ok": bool(content.get("ok", False)),
                            "data": content.get("data"),
                            "error": content.get("error"),
                        },
                    },
                )
            return

        await self.send_json({"type": "error", "detail": f"Unsupported frame '{msg_type}'."})

    async def bridge_command(self, event: dict[str, Any]) -> None:
        """Forward a correlated command from Bloodstone API views to the Foundry module."""
        req_id = str(event["request_id"])
        reply_channel = str(event["reply_channel"])
        self._pending_replies[req_id] = reply_channel
        await self.send_json(
            {
                "type": "cmd",
                "request_id": req_id,
                "command_type": event["command_type"],
                "foundry_user_id": event["foundry_user_id"],
                "payload": event.get("payload") or {},
            }
        )


class WorldClientConsumer(AsyncJsonWebsocketConsumer):
    """Authenticated live WebSocket for Bloodstone users connected to a Foundry World."""

    world_id: UUID | None = None
    world_slug: str = ""
    client_group: str | None = None

    async def connect(self) -> None:
        self.world_id = None
        self.world_slug = ""
        self.client_group = None

        user = self.scope.get("user")
        if user is None or not user.is_authenticated:
            await self.close(code=UNAUTHENTICATED_CLOSE_CODE)
            return

        kwargs = self.scope.get("url_route", {}).get("kwargs", {})
        slug = str(kwargs.get("world_slug") or "").strip()
        try:
            world_id, role = await _resolve_client_world(user, slug)
        except DomainError:
            await self.close(code=FORBIDDEN_CLOSE_CODE)
            return

        self.world_id = world_id
        self.world_slug = slug
        self.client_group = world_clients_group(world_id)
        assert self.channel_layer is not None
        await self.channel_layer.group_add(self.client_group, self.channel_name)
        await self.accept()
        await self.send_json(
            {
                "type": "connection.ready",
                "world_slug": slug,
                "role": role,
            }
        )

    async def disconnect(self, code: int) -> None:
        if self.client_group and self.channel_layer is not None:
            await self.channel_layer.group_discard(self.client_group, self.channel_name)

    async def receive_json(self, content: dict[str, Any], **kwargs: Any) -> None:
        if isinstance(content, dict) and content.get("type") == "ping":
            await self.send_json({"type": "pong"})

    async def world_event(self, event: dict[str, Any]) -> None:
        user = self.scope.get("user")
        if user is None or not user.is_authenticated:
            return
        raw_event = event.get("event")
        if not isinstance(raw_event, dict):
            return
        projected = await _project_event_for_client(user, self.world_slug, raw_event)
        if projected is not None:
            await self.send_json(projected)
