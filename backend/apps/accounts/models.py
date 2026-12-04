"""Custom User model locked in before initial migrations."""

from __future__ import annotations

import uuid

from django.contrib.auth.models import AbstractUser
from django.db import models


class PlatformRole(models.TextChoices):
    USER = "user", "User"
    SITE_MODERATOR = "site_moderator", "Site Moderator"


class User(AbstractUser):
    """Global platform account supporting UUID primary keys and platform-level RBAC."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField("email address", unique=True)
    platform_role = models.CharField(
        max_length=32,
        choices=PlatformRole.choices,
        default=PlatformRole.USER,
        db_index=True,
    )

    class Meta:
        ordering = ["username"]

    @property
    def is_site_moderator(self) -> bool:
        return self.platform_role == PlatformRole.SITE_MODERATOR or self.is_superuser
