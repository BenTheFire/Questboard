"""Phase 0 foundation tests: health, allauth headless, WebSockets, AuditLog, tenancy, media."""

from __future__ import annotations

import io
import json
import uuid
from typing import Any

import pytest
from channels.testing.websocket import WebsocketCommunicator
from django.core.management import call_command
from django.test import Client
from PIL import Image

from apps.accounts.models import PlatformRole, User
from apps.core.audit import record_audit_event
from apps.core.media import InvalidImageUploadError, validate_and_optimize_image
from apps.core.models import AuditLog
from apps.core.policies import TenantIsolationError
from apps.core.tenancy import assert_same_campaign, assert_same_group
from config.asgi import application


@pytest.mark.django_db
def test_health_endpoint_ok(client: Client) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "database": "ok",
        "cache": "ok",
    }


@pytest.mark.django_db
def test_me_requires_authentication(client: Client) -> None:
    response = client.get("/api/v1/me")
    assert response.status_code == 401


@pytest.mark.django_db
def test_allauth_headless_signup_me_logout_flow() -> None:
    client = Client(enforce_csrf_checks=True)

    # Fetch headless config to obtain a CSRF cookie
    config_res = client.get("/_allauth/browser/v1/config")
    assert config_res.status_code == 200
    csrf_token = client.cookies["csrftoken"].value

    # Sign up via django-allauth headless API
    signup_res = client.post(
        "/_allauth/browser/v1/auth/signup",
        data=json.dumps(
            {
                "username": "kael_bloodstone",
                "email": "kael@bloodstone.example",
                "password": "Str0ngTabletopPassword!2026",
            }
        ),
        content_type="application/json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert signup_res.status_code == 200

    # Refresh CSRF token after authentication rotation
    csrf_token = client.cookies["csrftoken"].value

    # Authenticated /api/v1/me returns custom UUID user payload
    me_res = client.get("/api/v1/me")
    assert me_res.status_code == 200
    body = me_res.json()
    assert body["username"] == "kael_bloodstone"
    assert body["email"] == "kael@bloodstone.example"
    assert body["platform_role"] == PlatformRole.USER
    assert body["is_site_moderator"] is False
    assert body["connected_providers"] == []
    uuid.UUID(body["id"])

    # Logout via headless API
    logout_res = client.delete(
        "/_allauth/browser/v1/auth/session",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert logout_res.status_code == 401

    # Subsequent /api/v1/me is rejected
    assert client.get("/api/v1/me").status_code == 401


@pytest.mark.django_db
def test_user_site_moderator_role() -> None:
    mod = User.objects.create_user(
        username="site_mod",
        email="mod@bloodstone.example",
        password="Str0ngTabletopPassword!2026",
        platform_role=PlatformRole.SITE_MODERATOR,
    )
    assert mod.is_site_moderator is True


@pytest.mark.django_db
def test_audit_log_is_immutable() -> None:
    actor = User.objects.create_user(
        username="admin_user",
        email="admin@bloodstone.example",
        password="Str0ngTabletopPassword!2026",
    )
    group_id = uuid.uuid4()
    entry = record_audit_event(
        action="ruleset.elevated",
        actor=actor,
        group_id=group_id,
        target_type="RulesetEntry",
        target_id=uuid.uuid4(),
        reason="Approved for group-wide ruleset",
        metadata={"from_scope": "campaign", "to_scope": "group"},
    )
    assert AuditLog.objects.filter(id=entry.id).exists()

    entry.reason = "tampered"
    with pytest.raises(PermissionError):
        entry.save()

    with pytest.raises(PermissionError):
        entry.delete()

    with pytest.raises(PermissionError):
        AuditLog.objects.filter(id=entry.id).update(reason="tampered")

    with pytest.raises(PermissionError):
        AuditLog.objects.filter(id=entry.id).delete()


def test_tenancy_isolation_guards() -> None:
    g1, g2 = uuid.uuid4(), uuid.uuid4()
    c1, c2 = uuid.uuid4(), uuid.uuid4()

    assert_same_group(g1, g1)
    with pytest.raises(TenantIsolationError) as exc_info:
        assert_same_group(g1, g2)
    assert exc_info.value.status_code == 404

    assert_same_campaign(g1, c1, g1, c1)
    with pytest.raises(TenantIsolationError):
        assert_same_campaign(g1, c1, g1, c2)
    with pytest.raises(TenantIsolationError):
        assert_same_campaign(g1, c1, g2, c1)


def test_media_validation_and_webp_conversion() -> None:
    buf = io.BytesIO()
    Image.new("RGBA", (64, 32), color=(180, 20, 40, 255)).save(buf, format="PNG")
    buf.seek(0)

    processed = validate_and_optimize_image(buf, filename="portrait.png", max_bytes=1024 * 1024)
    assert processed.content.name == "portrait.webp"
    assert processed.width == 64
    assert processed.height == 32
    assert processed.byte_size > 0

    with pytest.raises(InvalidImageUploadError):
        validate_and_optimize_image(io.BytesIO(b"not-an-image"), filename="evil.png")

    buf.seek(0)
    with pytest.raises(InvalidImageUploadError):
        validate_and_optimize_image(buf, filename="too_big.png", max_bytes=10)


@pytest.mark.asyncio
@pytest.mark.django_db(transaction=True)
async def test_websocket_rejects_unauthenticated() -> None:
    communicator = WebsocketCommunicator(
        application,
        "/ws/system/ping/",
        headers=[(b"origin", b"http://localhost")],
    )
    try:
        connected, close_code = await communicator.connect()
        assert connected is False
        assert close_code == 4401
    finally:
        await communicator.disconnect()


@pytest.mark.asyncio
@pytest.mark.django_db(transaction=True)
async def test_websocket_authenticated_ping_pong() -> None:
    from asgiref.sync import sync_to_async

    def _create_user_and_session() -> tuple[User, str]:
        user = User.objects.create_user(
            username="ws_tester",
            email="ws@bloodstone.example",
            password="Str0ngTabletopPassword!2026",
        )
        http_client = Client()
        http_client.force_login(user)
        return user, http_client.cookies["sessionid"].value

    user, session_id = await sync_to_async(_create_user_and_session)()
    communicator = WebsocketCommunicator(
        application,
        "/ws/system/ping/",
        headers=[
            (b"origin", b"http://localhost"),
            (b"cookie", f"sessionid={session_id}".encode()),
        ],
    )
    try:
        connected, _ = await communicator.connect()
        assert connected is True

        await communicator.send_json_to({"type": "ping", "payload": "bloodstone"})
        response: dict[str, Any] = await communicator.receive_json_from()
        assert response == {
            "type": "pong",
            "user_id": str(user.id),
            "payload": "bloodstone",
        }
    finally:
        await communicator.disconnect()


def test_export_openapi_command() -> None:
    out = io.StringIO()
    call_command("export_openapi", stdout=out)
    schema = json.loads(out.getvalue())
    assert schema["info"]["title"] == "Bloodstone Questboard API"
    assert "/api/v1/health" in schema["paths"]
    assert "/api/v1/me" in schema["paths"]
