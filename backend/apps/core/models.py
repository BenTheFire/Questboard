"""Shared abstract base models and the immutable compliance AuditLog."""

from __future__ import annotations

import uuid
from typing import Any

from django.conf import settings
from django.db import models
from django.utils import timezone


class UUIDModel(models.Model):
    """Abstract base providing a non-enumerable UUID primary key."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    class Meta:
        abstract = True


class TimeStampedModel(UUIDModel):
    """Abstract base with UUID primary key and creation/update timestamps."""

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class SoftDeleteModel(TimeStampedModel):
    """Abstract base supporting non-destructive archiving (`Deprecated` badge support)."""

    archived_at = models.DateTimeField(null=True, blank=True, db_index=True)
    archived_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )

    class Meta:
        abstract = True

    @property
    def is_archived(self) -> bool:
        return self.archived_at is not None

    def archive(self, *, by_user: Any = None, save: bool = True) -> None:
        self.archived_at = timezone.now()
        self.archived_by = by_user
        if save:
            self.save(update_fields=["archived_at", "archived_by", "updated_at"])

    def restore(self, *, save: bool = True) -> None:
        self.archived_at = None
        self.archived_by = None
        if save:
            self.save(update_fields=["archived_at", "archived_by", "updated_at"])


class ImmutableAuditLogQuerySet(models.QuerySet["AuditLog"]):
    """Prevents bulk updates or deletes on AuditLog records."""

    def update(self, **kwargs: Any) -> int:
        raise PermissionError("AuditLog entries are immutable and cannot be updated.")

    def delete(self) -> tuple[int, dict[str, int]]:
        raise PermissionError("AuditLog entries are immutable and cannot be deleted.")


class AuditLogManager(models.Manager["AuditLog"]):
    def get_queryset(self) -> ImmutableAuditLogQuerySet:
        return ImmutableAuditLogQuerySet(self.model, using=self._db)


class AuditLog(UUIDModel):
    """Immutable append-only audit log for governance, RBAC, and Site Mod actions.

    Records content elevations, deletions/archives, role changes, bans, and
    Site Moderator compliance inspections.
    """

    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="audit_events",
    )
    action = models.CharField(max_length=120, db_index=True)
    group_id = models.UUIDField(null=True, blank=True, db_index=True)
    campaign_id = models.UUIDField(null=True, blank=True, db_index=True)
    target_type = models.CharField(max_length=100, blank=True, default="")
    target_id = models.CharField(max_length=100, blank=True, default="")
    reason = models.TextField(blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    objects = AuditLogManager()

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["group_id", "-created_at"], name="audit_group_created_idx"),
            models.Index(fields=["campaign_id", "-created_at"], name="audit_campaign_created_idx"),
        ]

    def __str__(self) -> str:
        return f"[{self.created_at}] {self.action} ({self.target_type}:{self.target_id})"

    def save(self, *args: Any, **kwargs: Any) -> None:
        if not self._state.adding:
            raise PermissionError("AuditLog entries are immutable and cannot be modified.")
        super().save(*args, **kwargs)

    def delete(self, *args: Any, **kwargs: Any) -> tuple[int, dict[str, int]]:
        raise PermissionError("AuditLog entries are immutable and cannot be deleted.")
