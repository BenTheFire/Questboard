"""Pydantic / Django Ninja schemas for account endpoints."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from ninja import Schema


class UserMeOut(Schema):
    id: UUID
    username: str
    email: str
    platform_role: str
    is_site_moderator: bool
    date_joined: datetime
    connected_providers: list[str]
