"""Django Ninja Pydantic schemas for World Scheduler & .ics feeds."""

from __future__ import annotations

from datetime import date as date_type
from datetime import datetime

from ninja import Field, Schema


class AvailableMemberOut(Schema):
    user_id: str
    username: str
    color: str
    note: str = ""


class ScheduledSessionOut(Schema):
    id: str
    world_slug: str
    title: str
    description: str
    start_at: str
    end_at: str
    location: str
    status: str
    created_by_username: str | None = None
    created_at: str


class ScheduleDayOut(Schema):
    date: str  # YYYY-MM-DD
    my_available: bool
    my_note: str = ""
    dm_available: list[AvailableMemberOut] = Field(default_factory=list)
    # Strictly DM-only — always empty/None for Players!
    player_free_bars: list[AvailableMemberOut] = Field(default_factory=list)
    free_player_count: int | None = None
    all_players_free: bool = False


class WorldScheduleMonthOut(Schema):
    world_slug: str
    year: int
    month: int
    is_dm: bool
    total_players: int
    days: list[ScheduleDayOut] = Field(default_factory=list)
    sessions: list[ScheduledSessionOut] = Field(default_factory=list)


class AvailabilitySetIn(Schema):
    date: date_type
    available: bool
    note: str = ""


class AvailabilitySetOut(Schema):
    date: str
    available: bool
    note: str = ""


class ScheduledSessionCreateIn(Schema):
    title: str
    description: str = ""
    start_at: datetime
    end_at: datetime
    location: str = ""


class ScheduledSessionUpdateIn(Schema):
    title: str | None = None
    description: str | None = None
    start_at: datetime | None = None
    end_at: datetime | None = None
    location: str | None = None
    status: str | None = None


class CalendarFeedTokenOut(Schema):
    token: str
    feed_path: str
