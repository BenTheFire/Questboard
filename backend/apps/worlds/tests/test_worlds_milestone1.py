"""Milestone 1 tests: Foundry Worlds, Invites, Linking, Bridge Sync, Privacy, Relay & Assets."""

from __future__ import annotations

import asyncio
import json
from typing import Any

import pytest
from channels.db import database_sync_to_async
from channels.routing import URLRouter
from channels.testing import WebsocketCommunicator
from django.contrib.auth.models import AnonymousUser
from django.test import Client

from apps.accounts.models import User
from apps.worlds.bridge_relay import WorldOfflineError, dispatch_bridge_command_async
from apps.worlds.models import FoundryActorSnapshot, FoundryWorld
from config.routing import websocket_urlpatterns


class _InjectUserMiddleware:
    """Test ASGI middleware injecting a specific Django user into WS scope."""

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


def _bridge_ws(query: str = "") -> WebsocketCommunicator:
    app = URLRouter(websocket_urlpatterns)
    suffix = f"?{query}" if query else ""
    return WebsocketCommunicator(app, f"/ws/foundry/bridge/{suffix}")


def _http_client(user: User) -> Client:
    c = Client()
    c.force_login(user)
    return c


@pytest.mark.django_db
def test_world_crud_invites_linking_and_isolation() -> None:
    dm = User.objects.create_user(username="w1_dm", email="w1_dm@test.dev", password="Password123!")
    p1 = User.objects.create_user(username="w1_p1", email="w1_p1@test.dev", password="Password123!")
    outsider = User.objects.create_user(
        username="w1_out", email="w1_out@test.dev", password="Password123!"
    )

    dm_c = _http_client(dm)
    p1_c = _http_client(p1)
    out_c = _http_client(outsider)

    # 1. Create World returns plaintext bridge_token once
    res = dm_c.post(
        "/api/v1/worlds",
        data=json.dumps(
            {
                "title": "Curse of Bloodstone",
                "foundry_base_url": "http://10.0.0.50:30000",
            }
        ),
        content_type="application/json",
    )
    assert res.status_code == 201
    created = res.json()
    slug = created["slug"]
    token = created["bridge_token"]
    assert token.startswith("bsb_")
    assert created["my_role"] == "dm"

    # 2. Outsider cannot probe World (strict 404)
    assert out_c.get(f"/api/v1/worlds/{slug}").status_code == 404
    assert out_c.get(f"/api/v1/worlds/{slug}/actors").status_code == 404

    # 3. DM creates pre-bound invite for Foundry User "fuser_p1"
    inv_res = dm_c.post(
        f"/api/v1/worlds/{slug}/invites",
        data=json.dumps(
            {
                "label": "Alice's Seat",
                "default_role": "player",
                "prebound_foundry_user_id": "fuser_p1",
                "max_uses": 1,
            }
        ),
        content_type="application/json",
    )
    assert inv_res.status_code == 201
    inv_token = inv_res.json()["token"]

    # Preview works anonymously
    preview = Client().get(f"/api/v1/world-invites/{inv_token}")
    assert preview.status_code == 200
    assert preview.json()["world_slug"] == slug
    assert preview.json()["is_usable"] is True

    # Player 1 redeems invite and is auto-linked to fuser_p1
    redeem = p1_c.post(f"/api/v1/world-invites/{inv_token}/redeem")
    assert redeem.status_code == 200
    assert redeem.json()["my_foundry_user_id"] == "fuser_p1"
    assert redeem.json()["my_role"] == "player"

    # Max uses = 1 blocks second user from redeeming
    assert out_c.post(f"/api/v1/world-invites/{inv_token}/redeem").status_code == 400

    # Player 1 cannot rotate bridge token or view foundry-users directory (403)
    assert p1_c.post(f"/api/v1/worlds/{slug}/bridge-token/rotate").status_code == 403
    assert p1_c.get(f"/api/v1/worlds/{slug}/foundry-users").status_code == 403

    # DM rotates bridge token; old token stops working for HTTP sync
    rot = dm_c.post(f"/api/v1/worlds/{slug}/bridge-token/rotate")
    assert rot.status_code == 200
    new_token = rot.json()["bridge_token"]
    assert new_token != token

    old_sync = Client().post(
        f"/api/v1/worlds/{slug}/sync",
        data=json.dumps({"world": {"core_version": "14.366"}}),
        content_type="application/json",
        HTTP_X_BLOODSTONE_BRIDGE_TOKEN=token,
    )
    assert old_sync.status_code == 403

    ok_sync = Client().post(
        f"/api/v1/worlds/{slug}/sync",
        data=json.dumps({"world": {"id": "curse-of-bloodstone", "core_version": "14.366"}}),
        content_type="application/json",
        HTTP_X_BLOODSTONE_BRIDGE_TOKEN=new_token,
    )
    assert ok_sync.status_code == 200

    # Asset proxy rejects traversal & external SSRF paths
    assert p1_c.get(f"/api/v1/worlds/{slug}/assets?path=../../etc/passwd").status_code == 400
    ssrf_url = f"/api/v1/worlds/{slug}/assets?path=http://169.254.169.254/latest"
    assert p1_c.get(ssrf_url).status_code == 400


@pytest.mark.asyncio
@pytest.mark.django_db(transaction=True)
async def test_bridge_sync_privacy_filtering_and_two_way_command_relay() -> None:
    def _setup() -> dict[str, Any]:
        dm = User.objects.create_user(
            username="ws_dm", email="ws_dm@test.dev", password="Password123!"
        )
        p1 = User.objects.create_user(
            username="ws_p1", email="ws_p1@test.dev", password="Password123!"
        )
        p2 = User.objects.create_user(
            username="ws_p2", email="ws_p2@test.dev", password="Password123!"
        )
        outsider = User.objects.create_user(
            username="ws_out", email="ws_out@test.dev", password="Password123!"
        )

        dm_c = _http_client(dm)
        created = dm_c.post(
            "/api/v1/worlds",
            data=json.dumps({"title": "Foundry v14 Table"}),
            content_type="application/json",
        ).json()
        slug = created["slug"]
        token = created["bridge_token"]

        inv1 = dm_c.post(
            f"/api/v1/worlds/{slug}/invites",
            data=json.dumps({"prebound_foundry_user_id": "fu_p1"}),
            content_type="application/json",
        ).json()["token"]
        _http_client(p1).post(f"/api/v1/world-invites/{inv1}/redeem")

        inv2 = dm_c.post(
            f"/api/v1/worlds/{slug}/invites",
            data=json.dumps({"prebound_foundry_user_id": "fu_p2"}),
            content_type="application/json",
        ).json()["token"]
        _http_client(p2).post(f"/api/v1/world-invites/{inv2}/redeem")

        world = FoundryWorld.objects.get(slug=slug)
        return {
            "dm": dm,
            "p1": p1,
            "p2": p2,
            "outsider": outsider,
            "slug": slug,
            "token": token,
            "world": world,
        }

    fx = await database_sync_to_async(_setup)()
    slug = fx["slug"]

    # Unauthenticated & outsider client sockets are rejected
    anon_ws = _client_ws(AnonymousUser(), slug)
    assert (await anon_ws.connect()) == (False, 4401)
    out_ws = _client_ws(fx["outsider"], slug)
    assert (await out_ws.connect()) == (False, 4403)

    # Invalid bridge token closes with 4401
    bad_bridge = _bridge_ws(f"world={slug}&token=wrong_token")
    assert (await bad_bridge.connect()) == (False, 4401)

    # Dispatching a command while offline raises WorldOfflineError (503)
    with pytest.raises(WorldOfflineError):
        await dispatch_bridge_command_async(
            fx["world"],
            command_type="actor.update",
            foundry_user_id="fu_p1",
            payload={"actor_id": "act_p1", "hp": 25},
        )

    # Connect DM, P1, P2 client sockets
    dm_ws = _client_ws(fx["dm"], slug)
    p1_ws = _client_ws(fx["p1"], slug)
    p2_ws = _client_ws(fx["p2"], slug)
    assert (await dm_ws.connect())[0]
    assert (await p1_ws.connect())[0]
    assert (await p2_ws.connect())[0]
    assert (await dm_ws.receive_json_from())["type"] == "connection.ready"
    assert (await p1_ws.receive_json_from())["type"] == "connection.ready"
    assert (await p2_ws.receive_json_from())["type"] == "connection.ready"

    # Connect Foundry Bridge via first-frame bridge.auth (no token in URL!)
    bridge_ws = _bridge_ws()
    assert (await bridge_ws.connect())[0]

    try:
        await bridge_ws.send_json_to(
            {"type": "bridge.auth", "world_slug": slug, "token": fx["token"]}
        )
        ready = await bridge_ws.receive_json_from()
        assert ready["type"] == "bridge.ready"
        assert ready["world_slug"] == slug

        # All clients receive live world.status online=True
        for sock in (dm_ws, p1_ws, p2_ws):
            status_ev = await sock.receive_json_from()
            assert status_ev == {"type": "world.status", "world_slug": slug, "is_online": True}

        # Push full sync with XSS script in biography, owned/secret actors, and whispers
        await bridge_ws.send_json_to(
            {
                "type": "sync.full",
                "data": {
                    "world": {
                        "id": "foundry-v14-table",
                        "system_id": "dnd5e",
                        "system_version": "4.3.0",
                        "core_version": "14.366",
                    },
                    "users": [
                        {"id": "fu_dm", "name": "Gamemaster", "role": 4, "color": "#c82d42"},
                        {"id": "fu_p1", "name": "Alice", "role": 1, "color": "#3b82f6"},
                        {"id": "fu_p2", "name": "Bob", "role": 1, "color": "#10b981"},
                    ],
                    "actors": [
                        {
                            "id": "act_p1",
                            "uuid": "Actor.act_p1",
                            "name": "Lyra Dusk",
                            "type": "character",
                            "img": "worlds/t/tokens/lyra.webp",
                            "ownership": {"default": 0, "fu_p1": 3},
                            "normalized_data": {
                                "level": 5,
                                "class_summary": "Rogue 5",
                                "hp": {"value": 33, "max": 33, "temp": 0},
                                "ac": 16,
                                "biography_html": "<p>Stealthy</p><script>alert(1)</script>",
                            },
                        },
                        {
                            "id": "act_boss",
                            "uuid": "Actor.act_boss",
                            "name": "Secret Lich",
                            "type": "npc",
                            "ownership": {"default": 0},
                            "normalized_data": {"hp": {"value": 135, "max": 135}, "ac": 17},
                        },
                    ],
                    "macros": [
                        {
                            "id": "mac_sneak",
                            "name": "Sneak Attack",
                            "type": "script",
                            "ownership": {"default": 0, "fu_p1": 3},
                        },
                        {
                            "id": "mac_dm",
                            "name": "Spawn Ambush",
                            "type": "script",
                            "ownership": {"default": 0},
                        },
                    ],
                    "chat_messages": [
                        {
                            "id": "msg_pub",
                            "author": "fu_p1",
                            "speaker_alias": "Lyra Dusk",
                            "content_html": "<p>I check the door.</p>",
                            "whisper_user_ids": [],
                            "is_blind": False,
                        },
                        {
                            "id": "msg_blind",
                            "author": "fu_p1",
                            "speaker_alias": "Lyra Dusk",
                            "content_html": "<p>Rolled 2 on Stealth</p>",
                            "whisper_user_ids": ["fu_dm"],
                            "is_blind": True,
                        },
                    ],
                },
            }
        )
        ack = await bridge_ws.receive_json_from()
        assert ack["type"] == "sync.ack"
        assert ack["counts"] == {"users": 3, "actors": 2, "macros": 2, "chat_messages": 2}

        for sock in (dm_ws, p1_ws, p2_ws):
            ev = await sock.receive_json_from()
            assert ev["type"] == "sync.updated"

        # Verify XSS script was stripped from normalized biography_html
        def _check_sanitized_and_rest_privacy() -> None:
            lyra = FoundryActorSnapshot.objects.get(world=fx["world"], foundry_actor_id="act_p1")
            assert "<script>" not in lyra.normalized_data["biography_html"]
            assert "<p>Stealthy</p>" in lyra.normalized_data["biography_html"]

            dm_c = _http_client(fx["dm"])
            p1_c = _http_client(fx["p1"])
            p2_c = _http_client(fx["p2"])

            # Actors privacy
            assert len(dm_c.get(f"/api/v1/worlds/{slug}/actors").json()) == 2
            p1_actors = p1_c.get(f"/api/v1/worlds/{slug}/actors").json()
            assert [a["foundry_actor_id"] for a in p1_actors] == ["act_p1"]
            assert p1_actors[0]["can_edit"] is True
            assert p1_c.get(f"/api/v1/worlds/{slug}/actors/act_boss").status_code == 404
            assert p2_c.get(f"/api/v1/worlds/{slug}/actors").json() == []

            # Macros privacy
            assert len(dm_c.get(f"/api/v1/worlds/{slug}/macros").json()) == 2
            assert [
                m["foundry_macro_id"] for m in p1_c.get(f"/api/v1/worlds/{slug}/macros").json()
            ] == ["mac_sneak"]
            assert p2_c.get(f"/api/v1/worlds/{slug}/macros").json() == []

            # Chat blind-roll privacy (DM sees both; P1 & P2 see only public)
            assert len(dm_c.get(f"/api/v1/worlds/{slug}/chat").json()) == 2
            assert [
                m["foundry_message_id"] for m in p1_c.get(f"/api/v1/worlds/{slug}/chat").json()
            ] == ["msg_pub"]
            assert [
                m["foundry_message_id"] for m in p2_c.get(f"/api/v1/worlds/{slug}/chat").json()
            ] == ["msg_pub"]

        await database_sync_to_async(_check_sanitized_and_rest_privacy)()

        # Live actor update for Secret Lich goes ONLY to DM socket, NOT P1 or P2
        await bridge_ws.send_json_to(
            {
                "type": "actor.upsert",
                "data": {
                    "id": "act_boss",
                    "name": "Secret Lich",
                    "type": "npc",
                    "ownership": {"default": 0},
                    "normalized_data": {"hp": {"value": 120, "max": 135}, "ac": 17},
                },
            }
        )
        dm_actor_ev = await dm_ws.receive_json_from()
        assert dm_actor_ev["type"] == "actor.updated"
        assert dm_actor_ev["data"]["hp_value"] == 120
        assert await p1_ws.receive_nothing(timeout=0.15)
        assert await p2_ws.receive_nothing(timeout=0.15)

        # Live whisper from DM to P1 goes to DM & P1, NEVER P2
        await bridge_ws.send_json_to(
            {
                "type": "chat.upsert",
                "data": {
                    "id": "msg_whisper_p1",
                    "author": "fu_dm",
                    "speaker_alias": "Gamemaster",
                    "content_html": "<p>You spot a hidden lever.</p>",
                    "whisper_user_ids": ["fu_p1"],
                    "is_blind": False,
                },
            }
        )
        assert (await dm_ws.receive_json_from())["data"]["foundry_message_id"] == "msg_whisper_p1"
        assert (await p1_ws.receive_json_from())["data"]["foundry_message_id"] == "msg_whisper_p1"
        assert await p2_ws.receive_nothing(timeout=0.15)

        # Two-way correlated command dispatch -> Foundry Bridge receives cmd -> replies cmd.result
        online_world = await database_sync_to_async(FoundryWorld.objects.get)(slug=slug)
        assert online_world.is_online is True

        async def _foundry_responder() -> None:
            cmd = await bridge_ws.receive_json_from()
            assert cmd["type"] == "cmd"
            assert cmd["command_type"] == "actor.update"
            assert cmd["foundry_user_id"] == "fu_p1"
            await bridge_ws.send_json_to(
                {
                    "type": "cmd.result",
                    "request_id": cmd["request_id"],
                    "ok": True,
                    "data": {"hp_value": 28},
                }
            )

        responder_task = asyncio.create_task(_foundry_responder())
        cmd_res = await dispatch_bridge_command_async(
            online_world,
            command_type="actor.update",
            foundry_user_id="fu_p1",
            payload={"actor_id": "act_p1", "hp": 28},
            timeout=3.0,
        )
        await responder_task
        assert cmd_res == {"ok": True, "data": {"hp_value": 28}, "error": None}
    finally:
        await bridge_ws.disconnect()
        # Disconnect flips world.is_online back to False & notifies clients
        status_off = await dm_ws.receive_json_from()
        assert status_off == {"type": "world.status", "world_slug": slug, "is_online": False}
        await dm_ws.disconnect()
        await p1_ws.disconnect()
        await p2_ws.disconnect()


@pytest.mark.django_db
def test_seed_dev_world_and_mock_foundry_engine() -> None:
    from django.core.management import call_command

    from apps.worlds.mock_foundry_data import MockFoundryWorldEngine

    call_command("seed_dev_world", force=True)
    assert FoundryWorld.objects.filter(slug="curse-of-bloodstone").exists()
    assert FoundryWorld.objects.filter(slug="vault-of-echoes").exists()

    alice = User.objects.get(username="alice")
    alice_actors = _http_client(alice).get("/api/v1/worlds/curse-of-bloodstone/actors").json()
    assert [a["foundry_actor_id"] for a in alice_actors] == ["act_lyra"]

    engine = MockFoundryWorldEngine("curse-of-bloodstone")
    # Alice can update Lyra's HP
    res, frames = engine.execute_command(
        command_type="actor.update",
        foundry_user_id="fu_alice",
        payload={"actor_id": "act_lyra", "hp_value": 21},
    )
    assert res["hp_value"] == 21
    assert frames[0]["type"] == "actor.upsert"

    # Alice cannot mutate Thorin (owned by Bob)
    with pytest.raises(ValueError, match="not OWNER"):
        engine.execute_command(
            command_type="actor.update",
            foundry_user_id="fu_alice",
            payload={"actor_id": "act_thorin", "hp_value": 1},
        )

    # Alice can roll Stealth and run Sneak Attack macro
    roll_res, roll_frames = engine.execute_command(
        command_type="actor.roll",
        foundry_user_id="fu_alice",
        payload={"actor_id": "act_lyra", "roll_type": "skill", "key": "ste"},
    )
    assert roll_res["formula"] == "1d20+10"
    assert roll_frames[0]["type"] == "chat.upsert"

    macro_res, macro_frames = engine.execute_command(
        command_type="macro.execute",
        foundry_user_id="fu_alice",
        payload={"macro_id": "mac_sneak_attack", "actor_id": "act_lyra"},
    )
    assert macro_res["executed_macro_id"] == "mac_sneak_attack"
    assert macro_frames[0]["type"] == "chat.upsert"
