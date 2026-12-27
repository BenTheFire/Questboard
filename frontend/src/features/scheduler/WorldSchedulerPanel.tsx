import {
  Calendar,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Link2,
  Lock,
  MapPin,
  Sparkles,
  Trash2,
} from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  type ScheduleDay,
  type ScheduledSession,
  singleSessionIcsUrl,
  useCalendarFeedToken,
  useCreateScheduledSession,
  useDeleteScheduledSession,
  useSetAvailability,
  useWorldSchedule,
  worldCalendarIcsUrl,
} from "@/features/scheduler/useScheduler";

interface WorldSchedulerPanelProps {
  worldSlug: string;
  initialYear?: number;
  initialMonth?: number;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function formatMonthTitle(year: number, month: number): string {
  return new Date(year, month - 1, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
}

function localDateKeyFromIso(iso: string): string {
  const dt = new Date(iso);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatSessionTimeRange(startIso: string, endIso: string): string {
  const s = new Date(startIso);
  const e = new Date(endIso);
  const datePart = s.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const startTime = s.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const endTime = e.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return `${datePart} · ${startTime} – ${endTime}`;
}

export function WorldSchedulerPanel({
  worldSlug,
  initialYear,
  initialMonth,
}: WorldSchedulerPanelProps) {
  const now = new Date();
  const [year, setYear] = useState(initialYear ?? now.getFullYear());
  const [month, setMonth] = useState(initialMonth ?? now.getMonth() + 1);
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const y = initialYear ?? now.getFullYear();
    const m = String(initialMonth ?? now.getMonth() + 1).padStart(2, "0");
    const d = String(initialYear ? 1 : now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  });

  // Session creation form (DM only)
  const [sessTitle, setSessTitle] = useState("");
  const [sessStartTime, setSessStartTime] = useState("19:00");
  const [sessEndTime, setSessEndTime] = useState("22:00");
  const [sessLocation, setSessLocation] = useState("Foundry VTT");
  const [sessDesc, setSessDesc] = useState("");
  const [availNote, setAvailNote] = useState("");
  const [copiedFeed, setCopiedFeed] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const schedQuery = useWorldSchedule(worldSlug, year, month);
  const setAvailMutation = useSetAvailability(worldSlug, year, month);
  const createSessionMutation = useCreateScheduledSession(worldSlug, year, month);
  const deleteSessionMutation = useDeleteScheduledSession(worldSlug, year, month);
  const feedTokenMutation = useCalendarFeedToken(worldSlug);

  const schedule = schedQuery.data;
  const isDm = Boolean(schedule?.is_dm);

  const daysByDate = useMemo(() => {
    const map = new Map<string, ScheduleDay>();
    for (const day of schedule?.days ?? []) {
      map.set(day.date, day);
    }
    return map;
  }, [schedule?.days]);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, ScheduledSession[]>();
    for (const s of schedule?.sessions ?? []) {
      const key = localDateKeyFromIso(s.start_at);
      const list = map.get(key) ?? [];
      list.push(s);
      map.set(key, list);
    }
    return map;
  }, [schedule?.sessions]);

  // Leading blank slots so Monday is column 0
  const leadingBlanks = useMemo(() => {
    const firstDow = new Date(year, month - 1, 1).getDay(); // 0=Sun..6=Sat
    return (firstDow + 6) % 7;
  }, [year, month]);

  const goMonth = (delta: number) => {
    const next = new Date(year, month - 1 + delta, 1);
    const ny = next.getFullYear();
    const nm = next.getMonth() + 1;
    setYear(ny);
    setMonth(nm);
    setSelectedDate(`${ny}-${String(nm).padStart(2, "0")}-01`);
  };

  const goToday = () => {
    const t = new Date();
    const ny = t.getFullYear();
    const nm = t.getMonth() + 1;
    const nd = String(t.getDate()).padStart(2, "0");
    setYear(ny);
    setMonth(nm);
    setSelectedDate(`${ny}-${String(nm).padStart(2, "0")}-${nd}`);
  };

  const selectedDay = daysByDate.get(selectedDate) ?? schedule?.days?.[0] ?? null;
  const activeDateStr = selectedDay?.date ?? selectedDate;
  const selectedDaySessions = sessionsByDate.get(activeDateStr) ?? [];

  const handleToggleDay = async (day: ScheduleDay, noteOverride?: string) => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      const nextState = !day.my_available;
      await setAvailMutation.mutateAsync({
        date: day.date,
        available: nextState,
        note: nextState ? (noteOverride ?? availNote) : "",
      });
      setAvailNote("");
      setFeedback(
        nextState
          ? `Marked ${day.date} as available.`
          : `Removed availability for ${day.date}.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update availability");
    }
  };

  const handleAssignSession = async (e: FormEvent) => {
    e.preventDefault();
    if (!sessTitle.trim() || !activeDateStr) return;
    setErrorMsg(null);
    setFeedback(null);

    const startLocal = new Date(`${activeDateStr}T${sessStartTime}:00`);
    const endLocal = new Date(`${activeDateStr}T${sessEndTime}:00`);
    if (Number.isNaN(startLocal.getTime()) || Number.isNaN(endLocal.getTime())) {
      setErrorMsg("Please enter valid start and end times.");
      return;
    }
    if (endLocal <= startLocal) {
      setErrorMsg("End time must be after start time.");
      return;
    }

    try {
      await createSessionMutation.mutateAsync({
        title: sessTitle.trim(),
        description: sessDesc.trim(),
        start_at: startLocal.toISOString(),
        end_at: endLocal.toISOString(),
        location: sessLocation.trim(),
      });
      setSessTitle("");
      setSessDesc("");
      setFeedback(`Assigned session on ${activeDateStr}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to assign session");
    }
  };

  const handleCopyFeedUrl = async () => {
    setErrorMsg(null);
    try {
      const res = await feedTokenMutation.mutateAsync();
      const fullUrl = `${window.location.origin}${res.feed_path}`;
      await navigator.clipboard.writeText(fullUrl);
      setCopiedFeed(true);
      setFeedback("Personal .ics calendar subscription URL copied to clipboard.");
      window.setTimeout(() => setCopiedFeed(false), 2500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to copy feed URL");
    }
  };

  return (
    <div className="space-y-4" data-testid="world-scheduler-panel">
      {/* Top Toolbar: Month Navigation & .ics Export */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              aria-label="Previous month"
              onClick={() => goMonth(-1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <h2 className="min-w-40 text-center text-base font-bold text-stone-100">
              {formatMonthTitle(year, month)}
            </h2>
            <Button
              size="sm"
              variant="secondary"
              aria-label="Next month"
              onClick={() => goMonth(1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button size="sm" variant="ghost" onClick={goToday}>
              Today
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="sm" variant="secondary">
              <a href={worldCalendarIcsUrl(worldSlug)} download>
                <Download className="h-3.5 w-3.5" />
                Export All (.ics)
              </a>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={feedTokenMutation.isPending}
              onClick={() => void handleCopyFeedUrl()}
            >
              {copiedFeed ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Link2 className="h-3.5 w-3.5" />}
              {copiedFeed ? "Feed Copied" : "Copy .ics Feed"}
            </Button>
          </div>
        </div>

        <p className="mt-2.5 flex items-center gap-1.5 text-xs text-stone-400">
          {isDm ? (
            <>
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              DM View: Player Free Days appear as stacked bars under one another. Days where all{" "}
              <strong className="text-stone-200">{schedule?.total_players ?? 0}</strong> players are
              free are highlighted in emerald.
            </>
          ) : (
            <>
              <Lock className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              Mark your Free Days on the calendar — your Free Days are private and only visible to
              the World DM.
            </>
          )}
        </p>
      </Card>

      {feedback && (
        <div className="rounded-lg border border-emerald-800/70 bg-emerald-950/50 px-3.5 py-2 text-xs text-emerald-200">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-red-800/70 bg-red-950/60 px-3.5 py-2 text-xs text-red-200"
        >
          {errorMsg}
        </div>
      )}

      {/* Main Split: Calendar Grid + Selected Day & Sessions Panel */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT: Monthly Calendar Grid */}
        <Card className="p-3 sm:p-4 lg:col-span-8">
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold uppercase tracking-wider text-stone-500">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="py-1">
                {wd}
              </div>
            ))}
          </div>

          {schedQuery.isLoading ? (
            <p className="py-12 text-center text-xs text-stone-500">Loading World schedule...</p>
          ) : (
            <div className="mt-1 grid grid-cols-7 gap-1 sm:gap-1.5">
              {Array.from({ length: leadingBlanks }).map((_, i) => (
                <div
                  key={`blank-${i}`}
                  className="min-h-20 rounded-lg border border-transparent bg-stone-950/30 sm:min-h-24"
                />
              ))}

              {(schedule?.days ?? []).map((day) => {
                const dayNum = Number.parseInt(day.date.slice(-2), 10);
                const isSelected = activeDateStr === day.date;
                const daySessions = sessionsByDate.get(day.date) ?? [];
                const playerBars = day.player_free_bars ?? [];
                const dmAvail = day.dm_available ?? [];

                return (
                  <button
                    key={day.date}
                    type="button"
                    data-testid={`calendar-day-${day.date}`}
                    data-all-free={day.all_players_free ? "true" : "false"}
                    onClick={() => setSelectedDate(day.date)}
                    className={`flex min-h-20 flex-col items-stretch gap-1 rounded-lg border p-1.5 text-left transition-colors sm:min-h-24 sm:p-2 ${
                      day.all_players_free
                        ? "border-emerald-500/80 bg-emerald-950/35 ring-1 ring-emerald-500/40"
                        : isSelected
                          ? "border-crimson-500 bg-stone-900"
                          : "border-stone-800/90 bg-stone-950/70 hover:border-stone-700 hover:bg-stone-900/70"
                    } ${isSelected && day.all_players_free ? "ring-2 ring-crimson-400" : ""}`}
                  >
                    {/* Day Header */}
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`font-mono text-xs font-bold ${
                          day.all_players_free ? "text-emerald-200" : "text-stone-200"
                        }`}
                      >
                        {dayNum}
                      </span>

                      {day.all_players_free ? (
                        <span
                          data-testid={`all-free-badge-${day.date}`}
                          className="rounded bg-emerald-700 px-1 py-0.5 text-[9px] font-bold uppercase text-white"
                        >
                          All Free
                        </span>
                      ) : day.my_available ? (
                        <span className="rounded bg-sky-900/80 px-1 py-0.5 text-[9px] font-semibold text-sky-200">
                          {isDm ? "DM OK" : "Free"}
                        </span>
                      ) : !isDm && dmAvail.length > 0 ? (
                        <span className="rounded bg-amber-950/80 px-1 py-0.5 text-[9px] font-medium text-amber-300">
                          DM
                        </span>
                      ) : null}
                    </div>

                    {/* DM-ONLY: Stacked Colored Player Free-Day Bars Under One Another */}
                    {isDm && playerBars.length > 0 && (
                      <div
                        data-testid={`player-bars-${day.date}`}
                        className="flex flex-col gap-0.5"
                      >
                        {playerBars.map((bar) => (
                          <div
                            key={`${day.date}-${bar.user_id}`}
                            title={`${bar.username}${bar.note ? `: ${bar.note}` : ""}`}
                            className="truncate rounded px-1 py-0.5 text-[9px] font-bold leading-none text-white shadow-xs"
                            style={{ backgroundColor: bar.color || "#3b82f6" }}
                          >
                            {bar.username}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Scheduled Session Pills */}
                    {daySessions.map((sess) => (
                      <div
                        key={sess.id}
                        className="truncate rounded bg-crimson-800/90 px-1 py-0.5 text-[9px] font-bold leading-tight text-crimson-50"
                        title={sess.title}
                      >
                        {sess.title}
                      </div>
                    ))}
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        {/* RIGHT: Selected Day Controls + DM Session Assignment + Monthly Sessions */}
        <div className="space-y-4 lg:col-span-4">
          {selectedDay && (
            <Card className="space-y-3 p-4" data-testid="selected-day-card">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-stone-100">
                  <Calendar className="h-4 w-4 text-crimson-400" />
                  {selectedDay.date}
                </h3>
                {isDm && selectedDay.all_players_free && (
                  <span className="rounded-full bg-emerald-950 px-2 py-0.5 text-[10px] font-bold text-emerald-300 ring-1 ring-emerald-700/60">
                    All {schedule?.total_players} Players Free!
                  </span>
                )}
              </div>

              {/* Mark / Unmark Own Availability */}
              <div className="space-y-2 rounded-xl border border-stone-800 bg-stone-950/75 p-3">
                <input
                  type="text"
                  value={availNote}
                  onChange={(e) => setAvailNote(e.target.value)}
                  placeholder="Optional note (e.g. Free after 18:00)"
                  className="h-8 w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 text-xs text-stone-100 placeholder:text-stone-500"
                />
                <Button
                  size="sm"
                  className="w-full"
                  variant={selectedDay.my_available ? "secondary" : "primary"}
                  disabled={setAvailMutation.isPending}
                  onClick={() => void handleToggleDay(selectedDay)}
                >
                  {selectedDay.my_available
                    ? isDm
                      ? "Remove My DM Availability"
                      : "Remove My Free Day"
                    : isDm
                      ? "Mark Myself Available (DM)"
                      : "Mark Myself Free"}
                </Button>
              </div>

              {/* DM-only breakdown of Free Players on selected day */}
              {isDm && (
                <div className="space-y-1.5 text-xs">
                  <p className="font-semibold text-stone-300">
                    Free Players ({selectedDay.free_player_count ?? 0}/{schedule?.total_players ?? 0}):
                  </p>
                  {(selectedDay.player_free_bars ?? []).length === 0 ? (
                    <p className="text-stone-500">No players marked free on this day.</p>
                  ) : (
                    <div className="space-y-1">
                      {(selectedDay.player_free_bars ?? []).map((bar) => (
                        <div
                          key={bar.user_id}
                          className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1 text-xs font-semibold text-white"
                          style={{ backgroundColor: bar.color || "#3b82f6" }}
                        >
                          <span>{bar.username}</span>
                          {bar.note && <span className="truncate text-[10px] opacity-90">{bar.note}</span>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Sessions on Selected Day */}
              {selectedDaySessions.length > 0 && (
                <div className="space-y-2 border-t border-stone-800 pt-3">
                  <p className="text-xs font-semibold text-stone-300">Sessions on This Day</p>
                  {selectedDaySessions.map((sess) => (
                    <div
                      key={sess.id}
                      className="rounded-lg border border-crimson-800/50 bg-crimson-950/20 p-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-stone-100">{sess.title}</span>
                        <div className="flex items-center gap-1">
                          <a
                            href={singleSessionIcsUrl(worldSlug, sess.id)}
                            download
                            className="inline-flex items-center gap-1 rounded bg-stone-900 px-2 py-0.5 text-[10px] font-semibold text-stone-200 hover:bg-stone-800"
                          >
                            <Download className="h-3 w-3" />
                            .ics
                          </a>
                          {isDm && (
                            <button
                              type="button"
                              aria-label={`Delete ${sess.title}`}
                              onClick={() => void deleteSessionMutation.mutateAsync(sess.id)}
                              className="rounded p-1 text-stone-400 hover:bg-stone-800 hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="mt-1 text-[11px] text-stone-400">
                        {formatSessionTimeRange(sess.start_at, sess.end_at)}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {/* DM Session Assignment Form (Works on ANY Day) */}
              {isDm && (
                <form
                  onSubmit={handleAssignSession}
                  className="space-y-2.5 border-t border-stone-800 pt-3"
                >
                  <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-300">
                    <CalendarPlus className="h-3.5 w-3.5 text-crimson-400" />
                    Assign Session to {selectedDay.date}
                  </h4>
                  <input
                    required
                    aria-label="Session Title"
                    value={sessTitle}
                    onChange={(e) => setSessTitle(e.target.value)}
                    placeholder="e.g. Session 12: Blood Moon Ritual"
                    className="h-9 w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 text-xs text-stone-100"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[11px] text-stone-400">
                      Start
                      <input
                        type="time"
                        value={sessStartTime}
                        onChange={(e) => setSessStartTime(e.target.value)}
                        className="mt-0.5 h-8 w-full rounded-lg border border-stone-700 bg-stone-950 px-2 font-mono text-xs text-stone-100"
                      />
                    </label>
                    <label className="text-[11px] text-stone-400">
                      End
                      <input
                        type="time"
                        value={sessEndTime}
                        onChange={(e) => setSessEndTime(e.target.value)}
                        className="mt-0.5 h-8 w-full rounded-lg border border-stone-700 bg-stone-950 px-2 font-mono text-xs text-stone-100"
                      />
                    </label>
                  </div>
                  <input
                    value={sessLocation}
                    onChange={(e) => setSessLocation(e.target.value)}
                    placeholder="Location / Foundry URL"
                    className="h-8 w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 text-xs text-stone-100"
                  />
                  <input
                    value={sessDesc}
                    onChange={(e) => setSessDesc(e.target.value)}
                    placeholder="Notes (optional)"
                    className="h-8 w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 text-xs text-stone-100"
                  />
                  <Button size="sm" type="submit" className="w-full" disabled={createSessionMutation.isPending}>
                    Assign Session
                  </Button>
                </form>
              )}
            </Card>
          )}

          {/* Monthly Scheduled Sessions List */}
          <Card className="space-y-3 p-4">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-300">
              <Clock className="h-3.5 w-3.5 text-crimson-400" />
              Scheduled Sessions ({(schedule?.sessions ?? []).length})
            </h3>
            {(schedule?.sessions ?? []).length === 0 ? (
              <p className="text-xs text-stone-500">No sessions scheduled in this month yet.</p>
            ) : (
              <div className="space-y-2">
                {(schedule?.sessions ?? []).map((sess) => (
                  <div
                    key={sess.id}
                    data-testid={`scheduled-session-${sess.id}`}
                    className="rounded-xl border border-stone-800 bg-stone-950/75 p-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-stone-100">{sess.title}</span>
                      <a
                        href={singleSessionIcsUrl(worldSlug, sess.id)}
                        download
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-stone-700 bg-stone-900 px-2 py-0.5 text-[10px] font-semibold text-stone-200 hover:border-crimson-600 hover:text-white"
                      >
                        <Download className="h-3 w-3" />
                        .ics
                      </a>
                    </div>
                    <p className="mt-1 text-[11px] text-crimson-200">
                      {formatSessionTimeRange(sess.start_at, sess.end_at)}
                    </p>
                    {sess.location && (
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-stone-400">
                        <MapPin className="h-3 w-3" />
                        {sess.location}
                      </p>
                    )}
                    {sess.description && (
                      <p className="mt-1 text-[11px] text-stone-400">{sess.description}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
