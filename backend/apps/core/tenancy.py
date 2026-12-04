"""Tenant-scoped QuerySets and Managers enforcing Group & Campaign isolation."""

from __future__ import annotations

from typing import Any, Self, TypeVar
from uuid import UUID

from django.db import models

_MT = TypeVar("_MT", bound=models.Model)


class SoftDeleteQuerySet(models.QuerySet[_MT]):
    """QuerySet helpers for non-destructive archiving."""

    def active(self) -> Self:
        return self.filter(archived_at__isnull=True)

    def archived(self) -> Self:
        return self.filter(archived_at__isnull=False)


class GroupScopedQuerySet(SoftDeleteQuerySet[_MT]):
    """QuerySet requiring explicit `group_id` scoping for tenant-owned models."""

    def for_group(self, group_id: UUID | str) -> Self:
        if not group_id:
            raise ValueError("group_id is required for tenant-scoped queries.")
        return self.filter(group_id=group_id)


class CampaignScopedQuerySet(GroupScopedQuerySet[_MT]):
    """QuerySet enforcing strict multi-campaign DM isolation."""

    def for_campaign(self, group_id: UUID | str, campaign_id: UUID | str) -> Self:
        if not group_id or not campaign_id:
            raise ValueError("Both group_id and campaign_id are required for campaign queries.")
        return self.filter(group_id=group_id, campaign_id=campaign_id)


class GroupScopedManager(models.Manager[_MT]):
    """Manager exposing `.for_group(...)` and soft-delete helpers."""

    def get_queryset(self) -> GroupScopedQuerySet[_MT]:
        return GroupScopedQuerySet(self.model, using=self._db)

    def for_group(self, group_id: UUID | str) -> GroupScopedQuerySet[_MT]:
        return self.get_queryset().for_group(group_id)

    def active_for_group(self, group_id: UUID | str) -> GroupScopedQuerySet[_MT]:
        return self.get_queryset().for_group(group_id).active()


class CampaignScopedManager(models.Manager[_MT]):
    """Manager exposing `.for_campaign(...)` and `.for_group(...)` helpers."""

    def get_queryset(self) -> CampaignScopedQuerySet[_MT]:
        return CampaignScopedQuerySet(self.model, using=self._db)

    def for_group(self, group_id: UUID | str) -> CampaignScopedQuerySet[_MT]:
        return self.get_queryset().for_group(group_id)

    def for_campaign(
        self, group_id: UUID | str, campaign_id: UUID | str
    ) -> CampaignScopedQuerySet[_MT]:
        return self.get_queryset().for_campaign(group_id, campaign_id)

    def active_for_campaign(
        self, group_id: UUID | str, campaign_id: UUID | str
    ) -> CampaignScopedQuerySet[_MT]:
        return self.get_queryset().for_campaign(group_id, campaign_id).active()


def assert_same_group(resource_group_id: Any, expected_group_id: Any) -> None:
    """Guard asserting a loaded object belongs to the active tenant group."""
    from apps.core.policies import TenantIsolationError

    if str(resource_group_id) != str(expected_group_id):
        raise TenantIsolationError("Resource not found in active group.")


def assert_same_campaign(
    resource_group_id: Any,
    resource_campaign_id: Any,
    expected_group_id: Any,
    expected_campaign_id: Any,
) -> None:
    """Guard asserting a loaded object belongs to the active group and campaign."""
    from apps.core.policies import TenantIsolationError

    if str(resource_group_id) != str(expected_group_id) or str(resource_campaign_id) != str(
        expected_campaign_id
    ):
        raise TenantIsolationError("Resource not found in active campaign.")
