"""Django admin registration for World Scheduler models."""

from __future__ import annotations

from django.contrib import admin

from apps.scheduler.models import CalendarFeedToken, ScheduledSession, WorldAvailability


@admin.register(WorldAvailability)
class WorldAvailabilityAdmin(admin.ModelAdmin):
    list_display = ("world", "user", "date", "note")
    list_filter = ("world", "date")
    search_fields = ("user__username", "note")


@admin.register(ScheduledSession)
class ScheduledSessionAdmin(admin.ModelAdmin):
    list_display = ("title", "world", "start_at", "end_at", "status")
    list_filter = ("world", "status")
    search_fields = ("title", "description")


@admin.register(CalendarFeedToken)
class CalendarFeedTokenAdmin(admin.ModelAdmin):
    list_display = ("world", "user", "created_at")
    list_filter = ("world",)
