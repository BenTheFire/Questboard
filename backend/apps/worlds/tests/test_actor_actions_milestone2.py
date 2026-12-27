"""Milestone 2 tests: Live two-way Actor Actions (HP, Spell Slots, Rests, Rolls) & Security."""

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
from apps.worlds.models import FoundryActorSnapshot, FoundryWorld, WorldMember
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


def _http_client(user: User) -> Client:
    c = Client()
    c.force_login(user)
    return c


@pytest.mark.django_db
def test_actor_action_offline_guard_and_permission_boundaries() -> None:
    call_command("seed_dev_world", force=True)
    slug = "curse-of-bloodstone"
    alice = User.objects.get(username="alice")
    bob = User.objects.get(username="bob")

    # 1. Offline world: GET actor still returns 200 (24/7 cache), POST action returns 503
    alice_c = _http_client(alice)
    get_res = alice_c.get(f"/api/v1/worlds/{slug}/actors/act_lyra")
    assert get_res.status_code == 200
    assert get_res.json()["normalized_data"]["hp"]["value"] == 33

    post_off = alice_c.post(
        f"/api/v1/worlds/{slug}/actors/act_lyra/actions",
        data=json.dumps({"action_type": "update", "hp_value": 25}),
        content_type="application/json",
    )
    assert post_off.status_code == 503
    assert post_off.json()["code"] == "world_offline"

    # 2. Bob cannot inspect or act on Alice's unshared actor (404)
    bob_c = _http_client(bob)
    assert (
        bob_c.post(
            f"/api/v1/worlds/{slug}/actors/act_lyra/actions",
            data=json.dumps({"action_type": "update", "hp_value": 1}),
            content_type="application/json",
        ).status_code
        == 404
    )

    # 3. Observer-only permission gets 200 on GET, 403 on POST action
    lyra = FoundryActorSnapshot.objects.get(world__slug=slug, foundry_actor_id="act_lyra")
    lyra.ownership = {"default": 0, "fu_alice": 3, "fu_bob": 2}
    lyra.save(update_fields=["ownership"])

    obs_get = bob_c.get(f"/api/v1/worlds/{slug}/actors/act_lyra")
    assert obs_get.status_code == 200
    assert obs_get.json()["can_edit"] is False

    obs_post = bob_c.post(
        f"/api/v1/worlds/{slug}/actors/act_lyra/actions",
        data=json.dumps({"action_type": "update", "hp_value": 10}),
        content_type="application/json",
    )
    assert obs_post.status_code == 403

    # 4. Unlinked player gets 400 foundry_user_not_linked
    world = FoundryWorld.objects.get(slug=slug)
    WorldMember.objects.filter(world=world, user=alice).update(
        foundry_user_id="",
        assigned_actor_ids=["act_lyra"],
    )
    unlinked_res = alice_c.post(
        f"/api/v1/worlds/{slug}/actors/act_lyra/actions",
        data=json.dumps({"action_type": "update", "hp_value": 30}),
        content_type="application/json",
    )
    assert unlinked_res.status_code == 400
    assert unlinked_res.json()["code"] == "foundry_user_not_linked"


@pytest.mark.asyncio
@pytest.mark.django_db(transaction=True)
async def test_live_two_way_actor_update_rest_and_skill_roll_end_to_end() -> None:
    def _seed() -> dict[str, Any]:
        call_command("seed_dev_world", force=True)
        return {
            "slug": "curse-of-bloodstone",
            "token": DEV_BRIDGE_TOKENS["curse-of-bloodstone"],
            "alice": User.objects.get(username="alice"),
        }

    fx = await database_sync_to_async(_seed)()
    slug = fx["slug"]
    engine = MockFoundryWorldEngine(slug)

    alice_ws = _client_ws(fx["alice"], slug)
    assert (await alice_ws.connect())[0]
    assert (await alice_ws.receive_json_from())["type"] == "connection.ready"

    bridge_ws = _bridge_ws()
    assert (await bridge_ws.connect())[0]

    async def _serve_one_command() -> None:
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

    try:
        await bridge_ws.send_json_to(
            {"type": "bridge.auth", "world_slug": slug, "token": fx["token"]}
        )
        assert (await bridge_ws.receive_json_from())["type"] == "bridge.ready"
        assert (await alice_ws.receive_json_from()) == {
            "type": "world.status",
            "world_slug": slug,
            "is_online": True,
        }

        # 1. Alice adjusts Lyra's HP down to 22 via ASGI AsyncClient -> live Bridge -> WS update
        async_alice = AsyncClient()
        await async_alice.aforce_login(fx["alice"])

        async def _post_alice(body: dict[str, Any]) -> tuple[int, dict[str, Any]]:
            resp = await async_alice.post(
                f"/api/v1/worlds/{slug}/actors/act_lyra/actions",
                data=json.dumps(body),
                content_type="application/json",
            )
            return resp.status_code, resp.json()

        task1 = asyncio.create_task(_serve_one_command())
        status1, res1 = await _post_alice({"action_type": "update", "hp_value": 22})
        await task1
        assert status1 == 200
        assert res1["ok"] is True
        assert res1["data"]["hp_value"] == 22

        ws_actor_ev = await alice_ws.receive_json_from()
        assert ws_actor_ev["type"] == "actor.updated"
        assert ws_actor_ev["data"]["hp_value"] == 22

        # 2. Alice triggers Long Rest -> HP restores to max (38) and spell1 slot to max (3)
        task2 = asyncio.create_task(_serve_one_command())
        status2, res2 = await _post_alice({"action_type": "update", "rest": "long"})
        await task2
        assert status2 == 200
        assert res2["ok"] is True
        ws_rest_ev = await alice_ws.receive_json_from()
        assert ws_rest_ev["type"] == "actor.updated"
        assert ws_rest_ev["data"]["hp_value"] == 38

        # 3. Alice rolls Stealth skill -> Foundry rolls 1d20+10 and broadcasts chat.message
        task3 = asyncio.create_task(_serve_one_command())
        status3, res3 = await _post_alice(
            {"action_type": "roll", "roll_type": "skill", "key": "ste", "advantage": True}
        )
        await task3
        assert status3 == 200
        assert res3["command_type"] == "actor.roll"
        assert res3["data"]["formula"] == "1d20+10"
        assert isinstance(res3["data"]["total"], int)

        ws_chat_ev = await alice_ws.receive_json_from()
        assert ws_chat_ev["type"] == "chat.message"
        assert ws_chat_ev["data"]["speaker_alias"] == "Lyra Dusk"
        assert ws_chat_ev["data"]["rolls_summary"][0]["total"] == res3["data"]["total"]
    finally:
        await bridge_ws.disconnect()
        await alice_ws.disconnect()
