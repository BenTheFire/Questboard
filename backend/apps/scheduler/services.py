"""Transactional services & strict DM-only Free-Day privacy enforcement for World Scheduler."""

from __future__ import annotations

import calendar
import secrets
from datetime import UTC, date, datetime
from typing import Any
from uuid import UUID

from django.db import transaction

from apps.core.audit import record_audit_event
from apps.core.policies import DomainError, ResourceNotFoundError
from apps.scheduler.ics import build_world_ics
from apps.scheduler.models import (
    CalendarFeedToken,
    ScheduledSession,
    SessionStatus,
    WorldAvailability,
)
from apps.worlds.models import WorldMember, WorldRole
from apps.worlds.policies import WorldContext, require_world_dm


def serialize_session(sess: ScheduledSession) -> dict[str, Any]:
    return {
        "id": str(sess.id),
        "world_slug": sess.world.slug,
        "title": sess.title,
        "description": sess.description,
        "start_at": sess.start_at.isoformat(),
        "end_at": sess.end_at.isoformat(),
        "location": sess.location,
        "status": sess.status,
        "created_by_username": sess.created_by.username if sess.created_by else None,
        "created_at": sess.created_at.isoformat(),
    }


def get_world_schedule_month(
    ctx: WorldContext,
    *,
    year: int,
    month: int,
) -> dict[str, Any]:
    """Return monthly calendar data with server-side Player Free-Day privacy enforcement.

    - DMs see all players' Free Days as ordered bars + `all_players_free` highlight.
    - Players NEVER receive other players' Free Days (`player_free_bars=[]`,
      `free_player_count=None`, `all_players_free=False`).
    """
    if year < 2000 or year > 2100 or month < 1 or month > 12:
        raise DomainError("Invalid year or month.")

    _, num_days = calendar.monthrange(year, month)
    first_day = date(year, month, 1)
    last_day = date(year, month, num_days)

    members = list(
        WorldMember.objects.select_related("user")
        .filter(world=ctx.world)
        .order_by("user__username")
    )
    members_by_uid = {m.user_id: m for m in members}
    player_user_ids = {m.user_id for m in members if m.role == WorldRole.PLAYER}
    dm_user_ids = {m.user_id for m in members if m.role == WorldRole.DM}
    total_players = len(player_user_ids)

    avail_rows = list(
        WorldAvailability.objects.select_related("user")
        .filter(world=ctx.world, date__gte=first_day, date__lte=last_day)
        .order_by("date", "user__username")
    )

    by_date: dict[date, list[WorldAvailability]] = {}
    for row in avail_rows:
        by_date.setdefault(row.date, []).append(row)

    days_out: list[dict[str, Any]] = []
    for day_num in range(1, num_days + 1):
        d = date(year, month, day_num)
        entries = by_date.get(d, [])

        my_available = False
        my_note = ""
        dm_avail: list[dict[str, Any]] = []
        player_bars: list[dict[str, Any]] = []

        for entry in entries:
            member = members_by_uid.get(entry.user_id)
            if member is None:
                continue
            item = {
                "user_id": str(entry.user_id),
                "username": entry.user.username,
                "color": member.color or "#3b82f6",
                "note": entry.note,
            }
            if entry.user_id == ctx.user.id:
                my_available = True
                my_note = entry.note
            if entry.user_id in dm_user_ids:
                dm_avail.append(item)
            elif ctx.is_dm and entry.user_id in player_user_ids:
                player_bars.append(item)

        if ctx.is_dm:
            free_count: int | None = len(player_bars)
            all_free = total_players > 0 and len(player_bars) == total_players
        else:
            player_bars = []
            free_count = None
            all_free = False

        days_out.append(
            {
                "date": d.isoformat(),
                "my_available": my_available,
                "my_note": my_note,
                "dm_available": dm_avail,
                "player_free_bars": player_bars,
                "free_player_count": free_count,
                "all_players_free": all_free,
            }
        )

    month_start_dt = datetime(year, month, 1, 0, 0, 0, tzinfo=UTC)
    next_year, next_month = (year + 1, 1) if month == 12 else (year, month + 1)
    month_end_dt = datetime(next_year, next_month, 1, 0, 0, 0, tzinfo=UTC)

    sessions = list(
        ScheduledSession.objects.select_related("world", "created_by")
        .filter(
            world=ctx.world,
            end_at__gte=month_start_dt,
            start_at__lt=month_end_dt,
        )
        .order_by("start_at")
    )

    return {
        "world_slug": ctx.world.slug,
        "year": year,
        "month": month,
        "is_dm": ctx.is_dm,
        "total_players": total_players,
        "days": days_out,
        "sessions": [serialize_session(s) for s in sessions],
    }


def set_my_availability(
    ctx: WorldContext,
    *,
    target_date: date,
    available: bool,
    note: str = "",
) -> dict[str, Any]:
    clean_note = note.strip()[:140]
    if available:
        WorldAvailability.objects.update_or_create(
            world=ctx.world,
            user=ctx.user,
            date=target_date,
            defaults={"note": clean_note},
        )
        return {"date": target_date.isoformat(), "available": True, "note": clean_note}

    WorldAvailability.objects.filter(
        world=ctx.world,
        user=ctx.user,
        date=target_date,
    ).delete()
    return {"date": target_date.isoformat(), "available": False, "note": ""}


def _ensure_aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)


def create_scheduled_session(
    ctx: WorldContext,
    *,
    title: str,
    description: str,
    start_at: datetime,
    end_at: datetime,
    location: str,
) -> dict[str, Any]:
    require_world_dm(ctx)
    clean_title = title.strip()
    if not clean_title:
        raise DomainError("Session title cannot be empty.")

    start_utc = _ensure_aware(start_at)
    end_utc = _ensure_aware(end_at)
    if end_utc <= start_utc:
        raise DomainError("Session end time must be after start time.")

    with transaction.atomic():
        sess = ScheduledSession.objects.create(
            world=ctx.world,
            created_by=ctx.user,
            title=clean_title[:160],
            description=description.strip(),
            start_at=start_utc,
            end_at=end_utc,
            location=location.strip()[:240],
        )
        record_audit_event(
            action="scheduler.session_created",
            actor=ctx.user,
            group_id=ctx.world.id,
            target_type="ScheduledSession",
            target_id=sess.id,
            metadata={"title": sess.title, "start_at": sess.start_at.isoformat()},
        )
    return serialize_session(sess)


def update_scheduled_session(
    ctx: WorldContext,
    *,
    session_id: UUID,
    title: str | None = None,
    description: str | None = None,
    start_at: datetime | None = None,
    end_at: datetime | None = None,
    location: str | None = None,
    status: str | None = None,
) -> dict[str, Any]:
    require_world_dm(ctx)
    sess = (
        ScheduledSession.objects.select_related("world", "created_by")
        .filter(world=ctx.world, id=session_id)
        .first()
    )
    if sess is None:
        raise ResourceNotFoundError("Scheduled session not found.")

    update_fields = ["updated_at"]
    if title is not None:
        clean = title.strip()
        if not clean:
            raise DomainError("Session title cannot be empty.")
        sess.title = clean[:160]
        update_fields.append("title")
    if description is not None:
        sess.description = description.strip()
        update_fields.append("description")
    if start_at is not None:
        sess.start_at = _ensure_aware(start_at)
        update_fields.append("start_at")
    if end_at is not None:
        sess.end_at = _ensure_aware(end_at)
        update_fields.append("end_at")
    if sess.end_at <= sess.start_at:
        raise DomainError("Session end time must be after start time.")
    if location is not None:
        sess.location = location.strip()[:240]
        update_fields.append("location")
    if status is not None:
        if status not in SessionStatus.values:
            raise DomainError("Status must be 'scheduled' or 'cancelled'.")
        sess.status = status
        update_fields.append("status")

    sess.save(update_fields=update_fields)
    return serialize_session(sess)


def delete_scheduled_session(ctx: WorldContext, *, session_id: UUID) -> dict[str, str]:
    require_world_dm(ctx)
    deleted, _ = ScheduledSession.objects.filter(world=ctx.world, id=session_id).delete()
    if not deleted:
        raise ResourceNotFoundError("Scheduled session not found.")
    return {"status": "deleted"}


def export_world_calendar_ics(ctx: WorldContext) -> tuple[str, str]:
    sessions = ScheduledSession.objects.filter(world=ctx.world).order_by("start_at")
    body = build_world_ics(ctx.world, sessions)
    filename = f"{ctx.world.slug}-sessions.ics"
    return body, filename


def export_single_session_ics(ctx: WorldContext, *, session_id: UUID) -> tuple[str, str]:
    sess = ScheduledSession.objects.filter(world=ctx.world, id=session_id).first()
    if sess is None:
        raise ResourceNotFoundError("Scheduled session not found.")
    body = build_world_ics(ctx.world, [sess])
    filename = f"{ctx.world.slug}-session-{str(sess.id)[:8]}.ics"
    return body, filename


def get_or_create_feed_token(ctx: WorldContext) -> dict[str, str]:
    obj, _ = CalendarFeedToken.objects.get_or_create(
        world=ctx.world,
        user=ctx.user,
        defaults={"token": secrets.token_urlsafe(24)},
    )
    return {
        "token": obj.token,
        "feed_path": f"/api/v1/calendar/feed/{obj.token}.ics",
    }


def export_feed_by_token(token: str) -> tuple[str, str]:
    feed = (
        CalendarFeedToken.objects.select_related("world", "user")
        .filter(token=token.strip())
        .first()
    )
    if feed is None:
        raise ResourceNotFoundError("Calendar feed not found.")
    # Ensure user is still a member of this World
    if not WorldMember.objects.filter(world=feed.world, user=feed.user).exists():
        raise ResourceNotFoundError("Calendar feed not found.")
    sessions = ScheduledSession.objects.filter(world=feed.world).order_by("start_at")
    body = build_world_ics(feed.world, sessions)
    return body, f"{feed.world.slug}-sessions.ics"
