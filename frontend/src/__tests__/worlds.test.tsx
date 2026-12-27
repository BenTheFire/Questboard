import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorldWorkspacePage } from "@/features/worlds/WorldWorkspacePage";

function createTestClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
}

class MockWebSocket {
  url: string;
  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    queueMicrotask(() => {
      this.onopen?.(new Event("open"));
      this.onmessage?.(
        new MessageEvent("message", {
          data: JSON.stringify({
            type: "connection.ready",
            world_slug: "curse-of-bloodstone",
            role: "dm",
          }),
        }),
      );
    });
  }

  close() {}
}

describe("Milestone 1 — Foundry World Workspace, Linking & Bridge Setup", () => {
  beforeEach(() => {
    vi.stubGlobal("WebSocket", MockWebSocket as unknown as typeof WebSocket);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders synced actors, links a member to a Foundry User ID, and rotates the bridge token", async () => {
    let memberFoundryId = "";
    const patchPayloads: Array<Record<string, unknown>> = [];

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

      if (url.includes("/bridge-token/rotate") && method === "POST") {
        return new Response(
          JSON.stringify({
            bridge_token: "bsb_new_rotated_secret_token_999",
            bridge_token_prefix: "bsb_new_rota",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("/members/mem-p1") && method === "PATCH") {
        const body = await readBody();
        patchPayloads.push(body);
        memberFoundryId = String(body.foundry_user_id ?? "");
        return new Response(
          JSON.stringify({
            id: "mem-p1",
            user_id: "u-p1",
            username: "alice",
            email: "alice@test.dev",
            role: "player",
            foundry_user_id: memberFoundryId,
            foundry_user_name: memberFoundryId === "fu_alice" ? "Alice (Foundry)" : null,
            assigned_actor_ids: body.assigned_actor_ids ?? [],
            color: "#3b82f6",
            created_at: "2026-12-23T12:00:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("/members")) {
        return new Response(
          JSON.stringify([
            {
              id: "mem-p1",
              user_id: "u-p1",
              username: "alice",
              email: "alice@test.dev",
              role: "player",
              foundry_user_id: memberFoundryId,
              foundry_user_name: memberFoundryId === "fu_alice" ? "Alice (Foundry)" : null,
              assigned_actor_ids: [],
              color: "#3b82f6",
              created_at: "2026-12-23T12:00:00Z",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("/foundry-users")) {
        return new Response(
          JSON.stringify([
            {
              foundry_user_id: "fu_alice",
              name: "Alice (Foundry)",
              foundry_role: 1,
              color: "#3b82f6",
              default_actor_id: "act_lyra",
              is_active: true,
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("/actors")) {
        return new Response(
          JSON.stringify([
            {
              foundry_actor_id: "act_lyra",
              foundry_uuid: "Actor.act_lyra",
              name: "Lyra Dusk",
              actor_type: "character",
              img_path: "worlds/curse/lyra.webp",
              class_summary: "Rogue 5",
              level: 5,
              hp_value: 33,
              hp_max: 33,
              hp_temp: 0,
              ac: 16,
              can_edit: true,
              synced_at: "2026-12-23T18:00:00Z",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("/invites")) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url.includes("/api/v1/worlds/curse-of-bloodstone")) {
        return new Response(
          JSON.stringify({
            id: "w-1",
            slug: "curse-of-bloodstone",
            title: "Curse of Bloodstone",
            description: "Main v14 World",
            foundry_world_id: "curse-of-bloodstone",
            foundry_base_url: "http://10.0.0.50:30000",
            bridge_token_prefix: "bsb_init1234",
            system_id: "dnd5e",
            system_version: "4.3.0",
            core_version: "14.366",
            is_online: true,
            last_synced_at: "2026-12-23T18:00:00Z",
            my_role: "dm",
            my_foundry_user_id: "fu_dm",
            my_assigned_actor_ids: [],
            member_count: 2,
            actor_count: 1,
            created_at: "2026-12-20T00:00:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      throw new Error(`Unexpected fetch: ${method} ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <QueryClientProvider client={createTestClient()}>
        <MemoryRouter initialEntries={["/w/curse-of-bloodstone"]}>
          <Routes>
            <Route path="/w/:worldSlug" element={<WorldWorkspacePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    // Header + Online badge + Synced Actor card
    expect(await screen.findByText("Curse of Bloodstone")).toBeInTheDocument();
    expect(screen.getByTestId("world-online-badge")).toHaveTextContent("Online in Foundry");
    const actorCard = await screen.findByTestId("actor-card-act_lyra");
    expect(actorCard).toHaveTextContent("Lyra Dusk");
    expect(actorCard).toHaveTextContent("33 / 33 HP");
    expect(actorCard).toHaveTextContent("AC 16");

    // Switch to Members & Linking and link alice -> fu_alice
    fireEvent.click(screen.getByRole("button", { name: /Members & Linking/i }));
    expect(await screen.findByTestId("member-row-alice")).toHaveTextContent("Not linked yet");

    fireEvent.click(screen.getByRole("button", { name: /Link Foundry User/i }));
    fireEvent.change(screen.getByLabelText("Linked Foundry User"), {
      target: { value: "fu_alice" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Link" }));

    await waitFor(() => {
      expect(patchPayloads).toHaveLength(1);
    });
    expect(patchPayloads[0].foundry_user_id).toBe("fu_alice");
    expect(await screen.findByTestId("member-row-alice")).toHaveTextContent("Alice (Foundry)");

    // Switch to Bridge & Invites and rotate the bridge token
    fireEvent.click(screen.getByRole("button", { name: /Bridge & Invites/i }));
    fireEvent.click(screen.getByRole("button", { name: /Rotate Bridge Token/i }));
    expect(await screen.findByTestId("rotated-token-box")).toHaveTextContent(
      "bsb_new_rotated_secret_token_999",
    );
  });
});
