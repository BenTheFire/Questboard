"""System WebSocket smoke-test consumer verifying ASGI + Session Auth + Channel Layer."""

from __future__ import annotations

from typing import Any

from channels.generic.websocket import AsyncJsonWebsocketConsumer

UNAUTHENTICATED_CLOSE_CODE = 4401


class SystemPingConsumer(AsyncJsonWebsocketConsumer):
    """Authenticated WebSocket consumer echoing pings through the Channels layer."""

    group_name: str | None = None

    async def connect(self) -> None:
        user = self.scope.get("user")
        if user is None or not user.is_authenticated:
            await self.close(code=UNAUTHENTICATED_CLOSE_CODE)
            return

        self.group_name = f"system_ping_{user.id}"
        assert self.channel_layer is not None
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()

    async def disconnect(self, code: int) -> None:
        if self.group_name and self.channel_layer is not None:
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def receive_json(self, content: dict[str, Any], **kwargs: Any) -> None:
        msg_type = content.get("type")
        if msg_type != "ping" or not self.group_name or self.channel_layer is None:
            await self.send_json({"type": "error", "detail": "Unsupported message type."})
            return

        user = self.scope["user"]
        await self.channel_layer.group_send(
            self.group_name,
            {
                "type": "system.pong",
                "user_id": str(user.id),
                "payload": content.get("payload", ""),
            },
        )

    async def system_pong(self, event: dict[str, Any]) -> None:
        await self.send_json(
            {
                "type": "pong",
                "user_id": event["user_id"],
                "payload": event["payload"],
            }
        )
