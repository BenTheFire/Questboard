"""Standards-compliant RFC 5545 (.ics / iCalendar) generator for Scheduled Sessions."""

from __future__ import annotations

from collections.abc import Iterable
from datetime import UTC, datetime

from django.utils import timezone

from apps.scheduler.models import ScheduledSession, SessionStatus
from apps.worlds.models import FoundryWorld


def _escape_ics_text(value: str) -> str:
    return (
        value.replace("\\", "\\\\")
        .replace("\r\n", "\n")
        .replace("\r", "\n")
        .replace("\n", "\\n")
        .replace(";", "\\;")
        .replace(",", "\\,")
    )


def _format_utc(dt: datetime) -> str:
    aware = dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)
    return aware.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")


def _fold_line(line: str) -> str:
    """Fold lines longer than 75 octets per RFC 5545 §3.1."""
    encoded = line.encode("utf-8")
    if len(encoded) <= 75:
        return line
    chunks: list[str] = []
    cur = ""
    limit = 75
    for ch in line:
        ch_len = len(ch.encode("utf-8"))
        if len(cur.encode("utf-8")) + ch_len > limit:
            chunks.append(cur)
            cur = f" {ch}"
            limit = 75
        else:
            cur += ch
    if cur:
        chunks.append(cur)
    return "\r\n".join(chunks)


def build_world_ics(
    world: FoundryWorld,
    sessions: Iterable[ScheduledSession],
) -> str:
    """Render one or more ScheduledSessions as a valid RFC 5545 .ics calendar payload."""
    now_stamp = _format_utc(timezone.now())
    cal_name = _escape_ics_text(f"{world.title} — D&D Sessions")

    lines: list[str] = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Bloodstone Questboard//Foundry World Scheduler//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"X-WR-CALNAME:{cal_name}",
    ]

    for sess in sessions:
        uid = f"session-{sess.id}@bloodstone.questboard"
        ics_status = "CANCELLED" if sess.status == SessionStatus.CANCELLED else "CONFIRMED"
        summary = _escape_ics_text(f"[{world.title}] {sess.title}")
        lines.extend(
            [
                "BEGIN:VEVENT",
                f"UID:{uid}",
                f"DTSTAMP:{now_stamp}",
                f"DTSTART:{_format_utc(sess.start_at)}",
                f"DTEND:{_format_utc(sess.end_at)}",
                f"SUMMARY:{summary}",
                f"STATUS:{ics_status}",
            ]
        )
        if sess.description:
            lines.append(f"DESCRIPTION:{_escape_ics_text(sess.description)}")
        if sess.location:
            lines.append(f"LOCATION:{_escape_ics_text(sess.location)}")
        lines.append("END:VEVENT")

    lines.append("END:VCALENDAR")
    return "\r\n".join(_fold_line(line) for line in lines) + "\r\n"
