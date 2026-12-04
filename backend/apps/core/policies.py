"""Domain policy exceptions and authorization primitives.

All domain-level authorization, tenant isolation, and elevation-lock rules
should raise these typed exceptions so Django Ninja maps them consistently
to HTTP responses without leaking cross-tenant information.
"""

from __future__ import annotations


class DomainError(Exception):
    """Base class for domain and authorization errors."""

    status_code: int = 400
    error_code: str = "domain_error"

    def __init__(self, message: str, *, error_code: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        if error_code is not None:
            self.error_code = error_code


class PolicyError(DomainError):
    """Base class for RBAC / policy failures."""

    status_code = 403
    error_code = "permission_denied"


class PermissionDeniedError(PolicyError):
    """Raised when the acting user lacks required Platform, Group, or Campaign permissions."""

    status_code = 403
    error_code = "permission_denied"


class ElevationLockError(PolicyError):
    """Raised when a DM attempts to edit or delete content elevated to Group-wide scope."""

    status_code = 403
    error_code = "elevation_locked"


class TenantIsolationError(DomainError):
    """Raised on cross-group or cross-campaign access attempts.

    Returns 404 by default so callers cannot probe whether a resource ID
    exists inside another tenant or sibling campaign.
    """

    status_code = 404
    error_code = "not_found"


class ResourceNotFoundError(DomainError):
    """Raised when an entity cannot be found within the active tenant scope."""

    status_code = 404
    error_code = "not_found"
