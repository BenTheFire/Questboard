from typing import Any

from django.contrib import admin
from django.http import HttpRequest

from apps.core.models import AuditLog


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    """Read-only Django Admin view preserving AuditLog immutability."""

    list_display = ("created_at", "action", "actor", "group_id", "target_type", "target_id")
    list_filter = ("action",)
    search_fields = ("action", "target_type", "target_id", "reason")
    readonly_fields = (
        "id",
        "actor",
        "action",
        "group_id",
        "campaign_id",
        "target_type",
        "target_id",
        "reason",
        "metadata",
        "created_at",
    )

    def has_add_permission(self, request: HttpRequest) -> bool:
        return False

    def has_change_permission(self, request: HttpRequest, obj: Any = None) -> bool:
        return False

    def has_delete_permission(self, request: HttpRequest, obj: Any = None) -> bool:
        return False
