"""Service helpers for recording immutable AuditLog events."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from apps.core.models import AuditLog


def record_audit_event(
    *,
    action: str,
    actor: Any = None,
    group_id: UUID | None = None,
    campaign_id: UUID | None = None,
    target_type: str = "",
    target_id: str | UUID = "",
    reason: str = "",
    metadata: dict[str, Any] | None = None,
) -> AuditLog:
    """Append an immutable audit log entry."""
    return AuditLog.objects.create(
        actor=actor,
        action=action,
        group_id=group_id,
        campaign_id=campaign_id,
        target_type=target_type,
        target_id=str(target_id) if target_id else "",
        reason=reason,
        metadata=metadata or {},
    )
