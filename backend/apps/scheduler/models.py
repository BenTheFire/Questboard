"""Database models for World Availability (DM & Player Free Days) and Scheduled Sessions."""

from __future__ import annotations

from django.conf import settings
from django.db import models

from apps.core.models import TimeStampedModel
from apps.worlds.models import FoundryWorld


class WorldAvailability(TimeStampedModel):
    """Marks a single calendar date as available for a World member (DM or Player)."""

    world = models.ForeignKey(
        FoundryWorld,
        on_delete=models.CASCADE,
        related_name="availabilities",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="world_availabilities",
    )
    date = models.DateField(db_index=True)
    note = models.CharField(max_length=140, blank=True, default="")

    class Meta:
        ordering = ["date", "user__username"]
        constraints = [
            models.UniqueConstraint(
                fields=["world", "user", "date"],
                name="world_avail_unique_user_date",
            ),
        ]
        indexes = [
            models.Index(fields=["world", "date"], name="world_avail_world_date_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.user} available {self.date} @ {self.world.slug}"


class SessionStatus(models.TextChoices):
    SCHEDULED = "scheduled", "Scheduled"
    CANCELLED = "cancelled", "Cancelled"


class ScheduledSession(TimeStampedModel):
    """A session assigned to any calendar day by a World DM (exportable as .ics)."""

    world = models.ForeignKey(
        FoundryWorld,
        on_delete=models.CASCADE,
        related_name="scheduled_sessions",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="created_scheduled_sessions",
    )
    title = models.CharField(max_length=160)
    description = models.TextField(blank=True, default="")
    start_at = models.DateTimeField(db_index=True)
    end_at = models.DateTimeField()
    location = models.CharField(max_length=240, blank=True, default="")
    status = models.CharField(
        max_length=16,
        choices=SessionStatus.choices,
        default=SessionStatus.SCHEDULED,
        db_index=True,
    )

    class Meta:
        ordering = ["start_at"]
        indexes = [
            models.Index(fields=["world", "start_at"], name="sched_sess_world_start_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.title} ({self.start_at.isoformat()})"


class CalendarFeedToken(TimeStampedModel):
    """Secret per-user subscription token for live .ics calendar feeds."""

    world = models.ForeignKey(
        FoundryWorld,
        on_delete=models.CASCADE,
        related_name="calendar_feed_tokens",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="calendar_feed_tokens",
    )
    token = models.CharField(max_length=64, unique=True, db_index=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["world", "user"],
                name="cal_feed_unique_world_user",
            ),
        ]
