"""Django Ninja REST API for World Availability Scheduler & .ics Export."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from django.http import HttpRequest, HttpResponse
from django.utils import timezone
from ninja import Router, Status
from ninja.security import django_auth

from apps.accounts.models import User
from apps.scheduler import services
from apps.scheduler.schemas import (
    AvailabilitySetIn,
    AvailabilitySetOut,
    CalendarFeedTokenOut,
    ScheduledSessionCreateIn,
    ScheduledSessionOut,
    ScheduledSessionUpdateIn,
    WorldScheduleMonthOut,
)
from apps.worlds.policies import resolve_world_context
from apps.worlds.schemas import StatusOut

router = Router(tags=["scheduler"])


def _user(request: HttpRequest) -> User:
    return request.user  # type: ignore[return-value]


@router.get(
    "/worlds/{world_slug}/schedule",
    response=WorldScheduleMonthOut,
    auth=django_auth,
    operation_id="get_world_schedule",
)
def get_world_schedule(
    request: HttpRequest,
    world_slug: str,
    year: int | None = None,
    month: int | None = None,
) -> dict[str, Any]:
    now = timezone.now()
    ctx = resolve_world_context(_user(request), world_slug)
    return services.get_world_schedule_month(
        ctx,
        year=year if year is not None else now.year,
        month=month if month is not None else now.month,
    )


@router.put(
    "/worlds/{world_slug}/schedule/availability",
    response=AvailabilitySetOut,
    auth=django_auth,
    operation_id="set_world_availability",
)
def set_world_availability(
    request: HttpRequest,
    world_slug: str,
    payload: AvailabilitySetIn,
) -> dict[str, Any]:
    ctx = resolve_world_context(_user(request), world_slug)
    return services.set_my_availability(
        ctx,
        target_date=payload.date,
        available=payload.available,
        note=payload.note,
    )


@router.post(
    "/worlds/{world_slug}/schedule/sessions",
    response={201: ScheduledSessionOut},
    auth=django_auth,
    operation_id="create_world_session",
)
def create_world_session(
    request: HttpRequest,
    world_slug: str,
    payload: ScheduledSessionCreateIn,
) -> Status[dict[str, Any]]:
    ctx = resolve_world_context(_user(request), world_slug)
    created = services.create_scheduled_session(
        ctx,
        title=payload.title,
        description=payload.description,
        start_at=payload.start_at,
        end_at=payload.end_at,
        location=payload.location,
    )
    return Status(201, created)


@router.patch(
    "/worlds/{world_slug}/schedule/sessions/{session_id}",
    response=ScheduledSessionOut,
    auth=django_auth,
    operation_id="update_world_session",
)
def update_world_session(
    request: HttpRequest,
    world_slug: str,
    session_id: UUID,
    payload: ScheduledSessionUpdateIn,
) -> dict[str, Any]:
    ctx = resolve_world_context(_user(request), world_slug)
    return services.update_scheduled_session(
        ctx,
        session_id=session_id,
        title=payload.title,
        description=payload.description,
        start_at=payload.start_at,
        end_at=payload.end_at,
        location=payload.location,
        status=payload.status,
    )


@router.delete(
    "/worlds/{world_slug}/schedule/sessions/{session_id}",
    response=StatusOut,
    auth=django_auth,
    operation_id="delete_world_session",
)
def delete_world_session(
    request: HttpRequest,
    world_slug: str,
    session_id: UUID,
) -> dict[str, str]:
    ctx = resolve_world_context(_user(request), world_slug)
    return services.delete_scheduled_session(ctx, session_id=session_id)


@router.get(
    "/worlds/{world_slug}/schedule/feed-token",
    response=CalendarFeedTokenOut,
    auth=django_auth,
    operation_id="get_world_calendar_feed_token",
)
def get_world_calendar_feed_token(request: HttpRequest, world_slug: str) -> dict[str, str]:
    ctx = resolve_world_context(_user(request), world_slug)
    return services.get_or_create_feed_token(ctx)


@router.get(
    "/worlds/{world_slug}/calendar.ics",
    auth=django_auth,
    operation_id="export_world_calendar_ics",
)
def export_world_calendar_ics(request: HttpRequest, world_slug: str) -> HttpResponse:
    ctx = resolve_world_context(_user(request), world_slug)
    body, filename = services.export_world_calendar_ics(ctx)
    resp = HttpResponse(body, content_type="text/calendar; charset=utf-8")
    resp["Content-Disposition"] = f'attachment; filename="{filename}"'
    return resp


@router.get(
    "/worlds/{world_slug}/sessions/{session_id}.ics",
    auth=django_auth,
    operation_id="export_single_session_ics",
)
def export_single_session_ics(
    request: HttpRequest,
    world_slug: str,
    session_id: UUID,
) -> HttpResponse:
    ctx = resolve_world_context(_user(request), world_slug)
    body, filename = services.export_single_session_ics(ctx, session_id=session_id)
    resp = HttpResponse(body, content_type="text/calendar; charset=utf-8")
    resp["Content-Disposition"] = f'attachment; filename="{filename}"'
    return resp


@router.get(
    "/calendar/feed/{token}.ics",
    auth=None,
    operation_id="export_calendar_feed_ics",
)
def export_calendar_feed_ics(request: HttpRequest, token: str) -> HttpResponse:
    body, filename = services.export_feed_by_token(token)
    resp = HttpResponse(body, content_type="text/calendar; charset=utf-8")
    resp["Content-Disposition"] = f'inline; filename="{filename}"'
    return resp
