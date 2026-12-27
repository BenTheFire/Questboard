import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FoundryActorSummary } from "@/features/worlds/useWorlds";
import { WorldChatMacrosPanel } from "@/features/worlds/WorldChatMacrosPanel";

function createTestClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
}

const SAMPLE_ACTORS: FoundryActorSummary[] = [
  {
    foundry_actor_id: "act_lyra",
    foundry_uuid: "Actor.act_lyra",
    name: "Lyra Dusk",
    actor_type: "character",
    img_path: "worlds/curse/tokens/lyra.svg",
    class_summary: "Rogue 5",
    level: 5,
    hp_value: 33,
    hp_max: 38,
    hp_temp: 4,
    ac: 16,
    can_edit: true,
    synced_at: "2026-12-26T20:00:00Z",
  },
];

describe("Milestone 3 — Live Foundry Chat, Rolls & Macro Bar", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders Foundry macros & chat rolls, sends Blind GM roll, and executes a macro", async () => {
    const sentChats: Array<Record<string, unknown>> = [];
    const executedMacros: Array<{ url: string; body: Record<string, unknown> }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const method = (
        input instanceof Request ? input.method : (init?.method ?? "GET")
      ).toUpperCase();

      const readBody = async (): Promise<Record<string, unknown>> => {
        if (input instanceof Request) {
          const text = await input.clone().text();
          return text ? (JSON.parse(text) as Record<string, unknown>) : {};
        }
        return init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      };

      if (url.includes("/macros/mac_sneak/execute") && method === "POST") {
        executedMacros.push({ url, body: await readBody() });
        return new Response(
          JSON.stringify({
            ok: true,
            executed_macro_id: "mac_sneak",
            name: "Roll Sneak Attack (3d6)",
            data: { total: 14 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("/macros") && method === "GET") {
        return new Response(
          JSON.stringify([
            {
              foundry_macro_id: "mac_sneak",
              name: "Roll Sneak Attack (3d6)",
              macro_type: "script",
              img_path: "icons/features/dagger.svg",
              synced_at: "2026-12-26T20:00:00Z",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("/chat") && method === "POST") {
        const body = await readBody();
        sentChats.push(body);
        const isBlind = body.whisper_mode === "blind";
        return new Response(
          JSON.stringify({
            ok: true,
            foundry_message_id: "msg_new",
            total: isBlind ? null : 18,
            formula: isBlind ? null : "1d20",
            is_blind: isBlind,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("/chat") && method === "GET") {
        return new Response(
          JSON.stringify([
            {
              foundry_message_id: "msg_1",
              author_foundry_user_id: "fu_alice",
              speaker_actor_id: "act_lyra",
              speaker_alias: "Lyra Dusk",
              flavor: "Stealth Check",
              content_html: "<p>Glides across the roof.</p>",
              rolls_summary: [
                {
                  formula: "1d20 + 10",
                  total: 26,
                  dice: [
                    { faces: 20, number: 1, results: [{ result: 16, active: true }] },
                  ],
                },
              ],
              whisper_user_ids: [],
              is_blind: false,
              timestamp: "2026-12-26T20:00:00Z",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      throw new Error(`Unexpected fetch: ${method} ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <QueryClientProvider client={createTestClient()}>
        <WorldChatMacrosPanel
          worldSlug="curse-of-bloodstone"
          isOnline={true}
          actors={SAMPLE_ACTORS}
          defaultActorId="act_lyra"
        />
      </QueryClientProvider>,
    );

    // Synced chat roll & macro bar appear
    expect(await screen.findByTestId("foundry-roll-total-msg_1")).toHaveTextContent("26");
    const macroBtn = await screen.findByTestId("macro-btn-mac_sneak");
    expect(macroBtn).toHaveTextContent("Roll Sneak Attack (3d6)");

    // Execute Macro bound to act_lyra
    fireEvent.click(macroBtn);
    await waitFor(() => expect(executedMacros).toHaveLength(1));
    expect(executedMacros[0].body).toEqual({ actor_id: "act_lyra" });
    expect(await screen.findByTestId("chat-macros-feedback")).toHaveTextContent(
      "Executed Foundry macro: Roll Sneak Attack (3d6)",
    );

    // Send a Blind GM Roll via visibility selector + quick roll button
    fireEvent.change(screen.getByLabelText("Chat Visibility"), {
      target: { value: "blind" },
    });
    fireEvent.click(screen.getByRole("button", { name: "1d20" }));
    await waitFor(() => expect(sentChats).toHaveLength(1));
    expect(sentChats[0]).toMatchObject({
      formula: "1d20",
      actor_id: "act_lyra",
      whisper_mode: "blind",
    });
    expect(await screen.findByTestId("chat-macros-feedback")).toHaveTextContent(
      "Blind GM roll sent privately to the DM.",
    );
  });

  it("shows cached chat history in read-only mode when World is offline", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    render(
      <QueryClientProvider client={createTestClient()}>
        <WorldChatMacrosPanel
          worldSlug="curse-of-bloodstone"
          isOnline={false}
          actors={SAMPLE_ACTORS}
        />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText(/World is currently offline in Foundry/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Foundry chat message or roll")).toBeDisabled();
    expect(screen.getByRole("button", { name: "1d20" })).toBeDisabled();
  });
});
