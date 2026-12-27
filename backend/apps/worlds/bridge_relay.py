"""Distributed Channels relay for broadcasting World events and awaiting Foundry commands."""

from __future__ import annotations

import asyncio
import uuid
from typing import Any
from uuid import UUID

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer

from apps.core.policies import DomainError
from apps.worlds.models import FoundryWorld


class WorldOfflineError(DomainError):
    """Raised when a live two-way command is requested while the Foundry World is offline."""

    status_code = 503
    error_code = "world_offline"


class BridgeTimeoutError(DomainError):
    """Raised when the Foundry bridge does not respond within the command timeout."""

    status_code = 504
    error_code = "bridge_timeout"


def foundry_bridge_group(world_id: UUID | str) -> str:
    return f"foundry_bridge_{world_id}"


def world_clients_group(world_id: UUID | str) -> str:
    return f"world_clients_{world_id}"


async def broadcast_world_event_async(world_id: UUID | str, event_payload: dict[str, Any]) -> None:
    layer = get_channel_layer()
    if layer is None:
        return
    await layer.group_send(
        world_clients_group(world_id),
        {
            "type": "world.event",
            "event": event_payload,
        },
    )


def broadcast_world_event_sync(world_id: UUID | str, event_payload: dict[str, Any]) -> None:
    layer = get_channel_layer()
    if layer is None:
        return
    async_to_sync(layer.group_send)(
        world_clients_group(world_id),
        {
            "type": "world.event",
            "event": event_payload,
        },
    )


async def dispatch_bridge_command_async(
    world: FoundryWorld,
    *,
    command_type: str,
    foundry_user_id: str,
    payload: dict[str, Any],
    timeout: float = 8.0,
) -> dict[str, Any]:
    """Dispatch a correlated two-way command to Foundry and await its `cmd.result` reply."""
    if not world.is_online:
        raise WorldOfflineError(
            "This Foundry World is currently offline or switched to another table."
        )
    layer = get_channel_layer()
    if layer is None:
        raise WorldOfflineError("Realtime bridge channel layer is unavailable.")

    request_id = str(uuid.uuid4())
    reply_channel = await layer.new_channel("bridge_reply.")

    await layer.group_send(
        foundry_bridge_group(world.id),
        {
            "type": "bridge.command",
            "request_id": request_id,
            "reply_channel": reply_channel,
            "command_type": command_type,
            "foundry_user_id": foundry_user_id,
            "payload": payload,
        },
    )

    try:
        reply = await asyncio.wait_for(layer.receive(reply_channel), timeout=timeout)
    except TimeoutError as exc:
        raise BridgeTimeoutError(
            "Foundry VTT did not respond in time. Ensure the GM client is active."
        ) from exc

    result = reply.get("result") if isinstance(reply, dict) else None
    if not isinstance(result, dict):
        raise DomainError(
            "Invalid response received from Foundry bridge.",
            error_code="bridge_error",
        )
    return result


def dispatch_bridge_command_sync(
    world: FoundryWorld,
    *,
    command_type: str,
    foundry_user_id: str,
    payload: dict[str, Any],
    timeout: float = 8.0,
) -> dict[str, Any]:
    return async_to_sync(dispatch_bridge_command_async)(
        world,
        command_type=command_type,
        foundry_user_id=foundry_user_id,
        payload=payload,
        timeout=timeout,
    )
