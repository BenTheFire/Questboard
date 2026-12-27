import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorldSchedulerPanel } from "@/features/scheduler/WorldSchedulerPanel";

function createTestClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
}

function buildMockDays(isDm: boolean) {
  return Array.from({ length: 28 }, (_, i) => {
    const dayStr = `2027-02-${String(i + 1).padStart(2, "0")}`;
    if (dayStr === "2027-02-10") {
      return {
        date: dayStr,
        my_available: true,
        my_note: "",
        dm_available: [{ user_id: "u-dm", username: "dm", color: "#c82d42", note: "" }],
        player_free_bars: isDm
          ? [
              { user_id: "u-alice", username: "alice", color: "#38bdf8", note: "" },
              { user_id: "u-bob", username: "bob", color: "#34d399", note: "" },
            ]
          : [],
        free_player_count: isDm ? 2 : null,
        all_players_free: isDm,
      };
    }
    return {
      date: dayStr,
      my_available: false,
      my_note: "",
      dm_available: [],
      player_free_bars: [],
      free_player_count: isDm ? 0 : null,
      all_players_free: false,
    };
  });
}

describe("Milestone 4 — World Availability Scheduler & .ics Export", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders DM stacked player Free-Day bars, highlights All-Players-Free day, and assigns sessions", async () => {
    const createdSessions: Array<Record<string, unknown>> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const method = (
        input instanceof Request ? input.method : (init?.method ?? "GET")
      ).toUpperCase();

      if (url.includes("/schedule/sessions") && method === "POST") {
        const text =
          input instanceof Request ? await input.clone().text() : String(init?.body ?? "{}");
        const body = JSON.parse(text) as Record<string, unknown>;
        createdSessions.push(body);
        return new Response(
          JSON.stringify({
            id: "sess-1",
            world_slug: "curse-of-bloodstone",
            title: body.title,
            description: body.description ?? "",
            start_at: body.start_at,
            end_at: body.end_at,
            location: body.location ?? "",
            status: "scheduled",
            created_by_username: "dm",
            created_at: "2026-12-26T20:00:00Z",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("/schedule")) {
        return new Response(
          JSON.stringify({
            world_slug: "curse-of-bloodstone",
            year: 2027,
            month: 2,
            is_dm: true,
            total_players: 2,
            days: buildMockDays(true),
            sessions: [
              {
                id: "sess-existing",
                world_slug: "curse-of-bloodstone",
                title: "Sanguine Spire Finale",
                description: "Boss encounter",
                start_at: "2027-02-10T19:00:00Z",
                end_at: "2027-02-10T22:00:00Z",
                location: "Foundry VTT",
                status: "scheduled",
                created_by_username: "dm",
                created_at: "2026-12-26T20:00:00Z",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      throw new Error(`Unexpected fetch: ${method} ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <QueryClientProvider client={createTestClient()}>
        <WorldSchedulerPanel
          worldSlug="curse-of-bloodstone"
          initialYear={2027}
          initialMonth={2}
        />
      </QueryClientProvider>,
    );

    const feb10 = await screen.findByTestId("calendar-day-2027-02-10");
    expect(feb10).toHaveAttribute("data-all-free", "true");
    expect(screen.getByTestId("all-free-badge-2027-02-10")).toHaveTextContent("All Free");

    // Stacked colored player Free-Day bars appear under one another
    const bars = screen.getByTestId("player-bars-2027-02-10");
    expect(bars).toHaveTextContent("alice");
    expect(bars).toHaveTextContent("bob");

    // Export All (.ics) link is present
    const exportAll = screen.getByRole("link", { name: /Export All \(\.ics\)/i });
    expect(exportAll).toHaveAttribute("href", "/api/v1/worlds/curse-of-bloodstone/calendar.ics");

    // DM selects Feb 20 (nobody free) and assigns a session anyway
    fireEvent.click(screen.getByTestId("calendar-day-2027-02-20"));
    fireEvent.change(screen.getByLabelText("Session Title"), {
      target: { value: "Midnight Ambush" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Assign Session" }));

    await waitFor(() => expect(createdSessions).toHaveLength(1));
    expect(createdSessions[0].title).toBe("Midnight Ambush");
  });

  it("hides other players' Free Days and DM controls from Players while allowing Free-Day toggle and .ics export", async () => {
    const toggled: Array<Record<string, unknown>> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const method = (
        input instanceof Request ? input.method : (init?.method ?? "GET")
      ).toUpperCase();

      if (url.includes("/schedule/availability") && method === "PUT") {
        const text =
          input instanceof Request ? await input.clone().text() : String(init?.body ?? "{}");
        const body = JSON.parse(text) as Record<string, unknown>;
        toggled.push(body);
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response(
        JSON.stringify({
          world_slug: "curse-of-bloodstone",
          year: 2027,
          month: 2,
          is_dm: false,
          total_players: 2,
          days: buildMockDays(false),
          sessions: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <QueryClientProvider client={createTestClient()}>
        <WorldSchedulerPanel
          worldSlug="curse-of-bloodstone"
          initialYear={2027}
          initialMonth={2}
        />
      </QueryClientProvider>,
    );

    const feb10 = await screen.findByTestId("calendar-day-2027-02-10");
    expect(feb10).toHaveAttribute("data-all-free", "false");
    expect(screen.queryByTestId("player-bars-2027-02-10")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Assign Session" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Export All \(\.ics\)/i })).toBeInTheDocument();

    // Player selects Feb 15 and marks themselves Free
    fireEvent.click(screen.getByTestId("calendar-day-2027-02-15"));
    fireEvent.click(screen.getByRole("button", { name: "Mark Myself Free" }));
    await waitFor(() => expect(toggled).toHaveLength(1));
    expect(toggled[0]).toMatchObject({ date: "2027-02-15", available: true });
  });
});
