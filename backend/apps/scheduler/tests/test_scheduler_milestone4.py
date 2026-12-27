"""Milestone 4 tests: DM-only Free-Day privacy, All-Free highlights, Sessions & .ics export."""

from __future__ import annotations

import json

import pytest
from django.core.management import call_command
from django.test import Client

from apps.accounts.models import User


def _client(user: User) -> Client:
    c = Client()
    c.force_login(user)
    return c


@pytest.mark.django_db
def test_scheduler_privacy_stacked_bars_all_free_highlight_and_ics_export() -> None:
    call_command("seed_dev_world", force=True)
    slug = "curse-of-bloodstone"

    dm = User.objects.get(username="dm")
    alice = User.objects.get(username="alice")
    bob = User.objects.get(username="bob")
    outsider = User.objects.create_user(
        username="sched_outsider",
        email="sched_out@test.dev",
        password="Password123!",
    )

    dm_c = _client(dm)
    alice_c = _client(alice)
    bob_c = _client(bob)
    out_c = _client(outsider)

    # Pick a clean future month with zero seeded overlap: 2027-02
    # 1. DM marks Feb 10 & Feb 14; Alice marks Feb 10 & Feb 12; Bob marks Feb 10
    assert (
        dm_c.put(
            f"/api/v1/worlds/{slug}/schedule/availability",
            data=json.dumps({"date": "2027-02-10", "available": True, "note": "Evening OK"}),
            content_type="application/json",
        ).status_code
        == 200
    )
    assert (
        alice_c.put(
            f"/api/v1/worlds/{slug}/schedule/availability",
            data=json.dumps({"date": "2027-02-10", "available": True}),
            content_type="application/json",
        ).status_code
        == 200
    )
    assert (
        alice_c.put(
            f"/api/v1/worlds/{slug}/schedule/availability",
            data=json.dumps({"date": "2027-02-12", "available": True}),
            content_type="application/json",
        ).status_code
        == 200
    )
    assert (
        bob_c.put(
            f"/api/v1/worlds/{slug}/schedule/availability",
            data=json.dumps({"date": "2027-02-10", "available": True}),
            content_type="application/json",
        ).status_code
        == 200
    )

    # 2. DM view: sees stacked player bars AND all_players_free=True ONLY on 2027-02-10
    dm_sched = dm_c.get(f"/api/v1/worlds/{slug}/schedule?year=2027&month=2").json()
    assert dm_sched["is_dm"] is True
    assert dm_sched["total_players"] == 2
    dm_days = {d["date"]: d for d in dm_sched["days"]}

    feb10_dm = dm_days["2027-02-10"]
    assert feb10_dm["my_available"] is True
    assert [b["username"] for b in feb10_dm["player_free_bars"]] == ["alice", "bob"]
    assert feb10_dm["free_player_count"] == 2
    assert feb10_dm["all_players_free"] is True

    feb12_dm = dm_days["2027-02-12"]
    assert [b["username"] for b in feb12_dm["player_free_bars"]] == ["alice"]
    assert feb12_dm["free_player_count"] == 1
    assert feb12_dm["all_players_free"] is False

    # 3. HARD PRIVACY INVARIANT: Alice & Bob NEVER see each other's Free Days or counts!
    alice_sched = alice_c.get(f"/api/v1/worlds/{slug}/schedule?year=2027&month=2").json()
    assert alice_sched["is_dm"] is False
    alice_days = {d["date"]: d for d in alice_sched["days"]}
    assert alice_days["2027-02-10"]["my_available"] is True
    assert alice_days["2027-02-10"]["dm_available"][0]["username"] == "dm"
    assert alice_days["2027-02-10"]["player_free_bars"] == []
    assert alice_days["2027-02-10"]["free_player_count"] is None
    assert alice_days["2027-02-10"]["all_players_free"] is False

    bob_sched = bob_c.get(f"/api/v1/worlds/{slug}/schedule?year=2027&month=2").json()
    bob_days = {d["date"]: d for d in bob_sched["days"]}
    assert bob_days["2027-02-12"]["my_available"] is False
    assert bob_days["2027-02-12"]["player_free_bars"] == []
    assert bob_days["2027-02-12"]["free_player_count"] is None
    assert "alice" not in json.dumps(bob_sched)

    # 4. Players cannot assign sessions (403); DM can assign on ANY day (even Feb 20 with 0 free)
    player_create = alice_c.post(
        f"/api/v1/worlds/{slug}/schedule/sessions",
        data=json.dumps(
            {
                "title": "Unauthorized Session",
                "start_at": "2027-02-20T18:00:00Z",
                "end_at": "2027-02-20T21:00:00Z",
            }
        ),
        content_type="application/json",
    )
    assert player_create.status_code == 403

    dm_create = dm_c.post(
        f"/api/v1/worlds/{slug}/schedule/sessions",
        data=json.dumps(
            {
                "title": "Siege of Bloodstone Keep",
                "description": "Boss fight, bring snacks; prepare spells!",
                "start_at": "2027-02-20T18:00:00Z",
                "end_at": "2027-02-20T21:30:00Z",
                "location": "Foundry VTT",
            }
        ),
        content_type="application/json",
    )
    assert dm_create.status_code == 201
    session_id = dm_create.json()["id"]

    # 5. All World users (DM & Players) can export full & single .ics + tokenized feed; Outsider 404
    for client_for_role in (dm_c, alice_c, bob_c):
        full_ics = client_for_role.get(f"/api/v1/worlds/{slug}/calendar.ics")
        assert full_ics.status_code == 200
        assert "text/calendar" in full_ics["Content-Type"]
        body = full_ics.content.decode("utf-8")
        assert "BEGIN:VCALENDAR" in body
        assert "BEGIN:VEVENT" in body
        assert "Siege of Bloodstone Keep" in body
        assert "DTSTART:20270220T180000Z" in body
        assert "DTEND:20270220T213000Z" in body

        single_ics = client_for_role.get(f"/api/v1/worlds/{slug}/sessions/{session_id}.ics")
        assert single_ics.status_code == 200
        assert single_ics.content.decode("utf-8").count("BEGIN:VEVENT") == 1

    # Personal tokenized .ics feed works anonymously (for Google/Apple Calendar subscribe)
    feed_info = alice_c.get(f"/api/v1/worlds/{slug}/schedule/feed-token").json()
    feed_resp = Client().get(feed_info["feed_path"])
    assert feed_resp.status_code == 200
    assert "Siege of Bloodstone Keep" in feed_resp.content.decode("utf-8")

    # Outsider gets strict 404 on schedule & .ics export
    assert out_c.get(f"/api/v1/worlds/{slug}/schedule?year=2027&month=2").status_code == 404
    assert out_c.get(f"/api/v1/worlds/{slug}/calendar.ics").status_code == 404
