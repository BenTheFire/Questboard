"""Milestone 3 tests: Live Foundry Chat, /r Rolls, Blind GM Privacy, and Macro Execution."""

from __future__ import annotations

import asyncio
import json
from typing import Any

import pytest
from channels.db import database_sync_to_async
from channels.routing import URLRouter
from channels.testing import WebsocketCommunicator
from django.core.management import call_command
from django.test import AsyncClient, Client

from apps.accounts.models import User
from apps.worlds.mock_foundry_data import DEV_BRIDGE_TOKENS, MockFoundryWorldEngine
from config.routing import websocket_urlpatterns


class _InjectUserMiddleware:
    def __init__(self, inner: Any, user: Any) -> None:
        self.inner = inner
        self.user = user

    async def __call__(self, scope: dict[str, Any], receive: Any, send: Any) -> Any:
        patched = dict(scope)
        patched["user"] = self.user
        return await self.inner(patched, receive, send)


def _client_ws(user: Any, world_slug: str) -> WebsocketCommunicator:
    app = _InjectUserMiddleware(URLRouter(websocket_urlpatterns), user)
    return WebsocketCommunicator(app, f"/ws/worlds/{world_slug}/live/")


def _bridge_ws() -> WebsocketCommunicator:
    return WebsocketCommunicator(URLRouter(websocket_urlpatterns), "/ws/foundry/bridge/")


@pytest.mark.django_db
def test_chat_and_macro_offline_and_authorization_guards() -> None:
    call_command("seed_dev_world", force=True)
    slug = "curse-of-bloodstone"
    alice = User.objects.get(username="alice")
    c = Client()
    c.force_login(alice)

    # Cached GET endpoints work 24/7 while offline
    assert c.get(f"/api/v1/worlds/{slug}/chat").status_code == 200
    assert c.get(f"/api/v1/worlds/{slug}/macros").status_code == 200

    # Live POST endpoints reject with 503 world_offline
    chat_off = c.post(
        f"/api/v1/worlds/{slug}/chat",
        data=json.dumps({"content": "Hello Foundry!"}),
        content_type="application/json",
    )
    assert chat_off.status_code == 503
    assert chat_off.json()["code"] == "world_offline"

    macro_off = c.post(
        f"/api/v1/worlds/{slug}/macros/mac_sneak_attack/execute",
        data=json.dumps({"actor_id": "act_lyra"}),
        content_type="application/json",
    )
    assert macro_off.status_code == 503

    # Alice cannot execute DM-only macro (404)
    dm_macro = c.post(
        f"/api/v1/worlds/{slug}/macros/mac_dm_ambush/execute",
        data=json.dumps({}),
        content_type="application/json",
    )
    assert dm_macro.status_code == 404


@pytest.mark.asyncio
@pytest.mark.django_db(transaction=True)
async def test_live_foundry_chat_slash_rolls_blind_privacy_and_macros() -> None:
    def _seed() -> dict[str, Any]:
        call_command("seed_dev_world", force=True)
        return {
            "slug": "curse-of-bloodstone",
            "token": DEV_BRIDGE_TOKENS["curse-of-bloodstone"],
            "dm": User.objects.get(username="dm"),
            "alice": User.objects.get(username="alice"),
            "bob": User.objects.get(username="bob"),
        }

    fx = await database_sync_to_async(_seed)()
    slug = fx["slug"]
    engine = MockFoundryWorldEngine(slug)

    dm_ws = _client_ws(fx["dm"], slug)
    alice_ws = _client_ws(fx["alice"], slug)
    bob_ws = _client_ws(fx["bob"], slug)
    for sock in (dm_ws, alice_ws, bob_ws):
        assert (await sock.connect())[0]
        assert (await sock.receive_json_from())["type"] == "connection.ready"

    bridge_ws = _bridge_ws()
    assert (await bridge_ws.connect())[0]

    async def _serve_one_command() -> dict[str, Any]:
        cmd = await bridge_ws.receive_json_from()
        assert cmd["type"] == "cmd"
        res_data, followups = engine.execute_command(
            command_type=cmd["command_type"],
            foundry_user_id=cmd["foundry_user_id"],
            payload=cmd["payload"],
        )
        await bridge_ws.send_json_to(
            {
                "type": "cmd.result",
                "request_id": cmd["request_id"],
                "ok": True,
                "data": res_data,
            }
        )
        for frame in followups:
            await bridge_ws.send_json_to(frame)
        return cmd

    async_alice = AsyncClient()
    await async_alice.aforce_login(fx["alice"])

    try:
        await bridge_ws.send_json_to(
            {"type": "bridge.auth", "world_slug": slug, "token": fx["token"]}
        )
        assert (await bridge_ws.receive_json_from())["type"] == "bridge.ready"
        for sock in (dm_ws, alice_ws, bob_ws):
            assert (await sock.receive_json_from())["type"] == "world.status"

        # 1. Public /r slash roll as Lyra Dusk -> attributed to fu_alice + act_lyra
        task1 = asyncio.create_task(_serve_one_command())
        resp1 = await async_alice.post(
            f"/api/v1/worlds/{slug}/chat",
            data=json.dumps({"content": "/r 2d6+4", "actor_id": "act_lyra"}),
            content_type="application/json",
        )
        cmd1 = await task1
        assert resp1.status_code == 200
        body1 = resp1.json()
        assert body1["ok"] is True
        assert body1["formula"] == "2d6+4"
        assert isinstance(body1["total"], int)
        assert cmd1["foundry_user_id"] == "fu_alice"
        assert cmd1["payload"]["actor_id"] == "act_lyra"

        for sock in (dm_ws, alice_ws, bob_ws):
            ev = await sock.receive_json_from()
            assert ev["type"] == "chat.message"
            assert ev["data"]["speaker_alias"] == "Lyra Dusk"
            assert ev["data"]["rolls_summary"][0]["total"] == body1["total"]

        # 2. Blind GM roll -> ZERO numbers in HTTP response or WS for Alice/Bob; DM sees full roll!
        task2 = asyncio.create_task(_serve_one_command())
        resp2 = await async_alice.post(
            f"/api/v1/worlds/{slug}/chat",
            data=json.dumps(
                {
                    "formula": "1d20+10",
                    "flavor": "Blind Stealth Check",
                    "actor_id": "act_lyra",
                    "whisper_mode": "blind",
                }
            ),
            content_type="application/json",
        )
        await task2
        assert resp2.status_code == 200
        body2 = resp2.json()
        assert body2["is_blind"] is True
        assert body2["total"] is None
        assert body2["formula"] is None

        dm_blind = await dm_ws.receive_json_from()
        assert dm_blind["data"]["is_blind"] is True
        assert isinstance(dm_blind["data"]["rolls_summary"][0]["total"], int)
        assert await alice_ws.receive_nothing(timeout=0.15)
        assert await bob_ws.receive_nothing(timeout=0.15)

        # 3. GM Whisper -> DM and Alice (sender) receive it; Bob receives NOTHING!
        task3 = asyncio.create_task(_serve_one_command())
        resp3 = await async_alice.post(
            f"/api/v1/worlds/{slug}/chat",
            data=json.dumps(
                {
                    "content": "I palm the signet ring.",
                    "actor_id": "act_lyra",
                    "whisper_mode": "gm",
                }
            ),
            content_type="application/json",
        )
        await task3
        assert resp3.status_code == 200
        dm_w = await dm_ws.receive_json_from()
        alice_w = await alice_ws.receive_json_from()
        assert "signet ring" in dm_w["data"]["content_html"]
        assert "signet ring" in alice_w["data"]["content_html"]
        assert await bob_ws.receive_nothing(timeout=0.15)

        # 4. Macro execution -> Sneak Attack (3d6) runs in Foundry and broadcasts result
        task4 = asyncio.create_task(_serve_one_command())
        resp4 = await async_alice.post(
            f"/api/v1/worlds/{slug}/macros/mac_sneak_attack/execute",
            data=json.dumps({"actor_id": "act_lyra"}),
            content_type="application/json",
        )
        await task4
        assert resp4.status_code == 200
        body4 = resp4.json()
        assert body4["executed_macro_id"] == "mac_sneak_attack"
        assert "Sneak Attack" in body4["name"]

        for sock in (dm_ws, alice_ws, bob_ws):
            ev = await sock.receive_json_from()
            assert ev["type"] == "chat.message"
            assert "Sneak Attack" in ev["data"]["flavor"]
    finally:
        await bridge_ws.disconnect()
        await dm_ws.disconnect()
        await alice_ws.disconnect()
        await bob_ws.disconnect()
