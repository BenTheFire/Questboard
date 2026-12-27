import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FoundryActorSheetPage } from "@/features/worlds/FoundryActorSheetPage";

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
            role: "player",
          }),
        }),
      );
    });
  }

  close() {}
}

const MOCK_LYRA_ACTOR = {
  foundry_actor_id: "act_lyra",
  foundry_uuid: "Actor.act_lyra",
  name: "Lyra Dusk",
  actor_type: "character",
  img_path: "worlds/curse/tokens/lyra.svg",
  class_summary: "Rogue (Arcane Trickster) 5",
  level: 5,
  hp_value: 33,
  hp_max: 38,
  hp_temp: 4,
  ac: 16,
  can_edit: true,
  synced_at: "2026-12-26T20:00:00Z",
  ownership: {},
  raw_summary: { system_id: "dnd5e" },
  normalized_data: {
    level: 5,
    class_summary: "Rogue (Arcane Trickster) 5",
    species: "Wood Elf",
    background: "Urchin",
    alignment: "Chaotic Good",
    hp: { value: 33, max: 38, temp: 4, tempmax: 0 },
    ac: 16,
    initiative: 4,
    proficiency_bonus: 3,
    inspiration: true,
    exhaustion: 0,
    death: { success: 0, failure: 0 },
    spellcasting_ability: "int",
    spell_dc: 13,
    movement: { walk: 35 },
    senses: { darkvision: 60 },
    abilities: {
      str: { value: 10, mod: 0, save: 0, proficient: 0 },
      dex: { value: 18, mod: 4, save: 7, proficient: 1 },
      con: { value: 14, mod: 2, save: 2, proficient: 0 },
      int: { value: 14, mod: 2, save: 5, proficient: 1 },
      wis: { value: 12, mod: 1, save: 1, proficient: 0 },
      cha: { value: 12, mod: 1, save: 1, proficient: 0 },
    },
    skills: {
      ste: { ability: "dex", value: 2, total: 10, passive: 20 },
      prc: { ability: "wis", value: 2, total: 7, passive: 17 },
    },
    currency: { cp: 14, sp: 35, ep: 0, gp: 142, pp: 2 },
    spell_slots: {
      spell1: { value: 2, max: 3, level: 1 },
    },
    traits: { size: "med", di: [], dr: ["poison"], dv: [], ci: [], languages: ["common"] },
    items: [
      {
        id: "itm_rapier",
        name: "Moon-Touched Rapier +1",
        type: "weapon",
        img: "icons/weapons/rapier.svg",
        quantity: 1,
        weight: 2,
        equipped: true,
        attuned: false,
        attunement_required: false,
        rarity: "uncommon",
        activation_type: "action",
        range: "5 ft",
        uses: null,
        activities: [],
        description_html: "<p>Sheds bright moonlight in a 15-foot radius.</p>",
      },
      {
        id: "spl_silvery_barbs",
        name: "Silvery Barbs",
        type: "spell",
        img: "icons/spells/spark.svg",
        quantity: 1,
        weight: 0,
        equipped: false,
        attuned: false,
        attunement_required: false,
        rarity: "",
        spell_level: 1,
        school: "enc",
        prepared: true,
        preparation_mode: "prepared",
        activation_type: "reaction",
        range: "60 ft",
        uses: null,
        activities: [],
        description_html: "<p>Force a triggering creature to reroll a d20.</p>",
      },
    ],
    effects: [
      {
        id: "eff_bless",
        name: "Bless",
        img: "",
        disabled: false,
        is_suppressed: false,
        statuses: [],
        changes: [{ key: "system.bonuses.mwak.attack", mode: 2, value: "+1d4" }],
      },
    ],
    biography_html: "<p>Scout for the Crimson Watch.</p>",
  },
};

function mockWorldResponse(isOnline: boolean) {
  return {
    id: "w-1",
    slug: "curse-of-bloodstone",
    title: "Curse of Bloodstone",
    description: "",
    foundry_world_id: "curse-of-bloodstone",
    foundry_base_url: "",
    bridge_token_prefix: "",
    system_id: "dnd5e",
    system_version: "4.3.6",
    core_version: "14.366",
    is_online: isOnline,
    last_synced_at: "2026-12-26T20:00:00Z",
    my_role: "player",
    my_foundry_user_id: "fu_alice",
    my_assigned_actor_ids: [],
    member_count: 3,
    actor_count: 1,
    created_at: "2026-12-20T00:00:00Z",
  };
}

describe("Milestone 2 — Mobile & Desktop Foundry Actor Sheet", () => {
  beforeEach(() => {
    vi.stubGlobal("WebSocket", MockWebSocket as unknown as typeof WebSocket);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders full Foundry actor data and dispatches live HP, Skill Roll (Advantage), and Spell Slot actions", async () => {
    const dispatched: Array<Record<string, unknown>> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const method = (
        input instanceof Request ? input.method : (init?.method ?? "GET")
      ).toUpperCase();

      if (url.includes("/actors/act_lyra/actions") && method === "POST") {
        const text =
          input instanceof Request ? await input.clone().text() : String(init?.body ?? "{}");
        const body = JSON.parse(text) as Record<string, unknown>;
        dispatched.push(body);
        if (body.action_type === "roll") {
          return new Response(
            JSON.stringify({
              ok: true,
              command_type: "actor.roll",
              data: { roll_type: "skill", key: "ste", formula: "1d20+10", total: 27 },
              error: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            ok: true,
            command_type: "actor.update",
            data: { updated_actor_id: "act_lyra" },
            error: null,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("/actors/act_lyra")) {
        return new Response(JSON.stringify(MOCK_LYRA_ACTOR), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url.includes("/chat") || url.includes("/macros")) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url.includes("/api/v1/worlds/curse-of-bloodstone")) {
        return new Response(JSON.stringify(mockWorldResponse(true)), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      throw new Error(`Unexpected fetch: ${method} ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <QueryClientProvider client={createTestClient()}>
        <MemoryRouter initialEntries={["/w/curse-of-bloodstone/actors/act_lyra"]}>
          <Routes>
            <Route
              path="/w/:worldSlug/actors/:foundryActorId"
              element={<FoundryActorSheetPage />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Lyra Dusk")).toBeInTheDocument();
    expect(screen.getByTestId("sheet-live-badge")).toHaveTextContent("Live Two-Way");
    expect(screen.getByTestId("sheet-hp-readout")).toHaveTextContent("33 / 38");
    expect(screen.getByTestId("foundry-effect-eff_bless")).toHaveTextContent("Bless");

    // Expand enriched Foundry HTML description for Moon-Touched Rapier +1
    fireEvent.click(screen.getByText("Moon-Touched Rapier +1"));
    expect(screen.getByTestId("foundry-item-desc-itm_rapier")).toHaveTextContent(
      "Sheds bright moonlight in a 15-foot radius.",
    );

    // Adjust HP by -1 -> sends hp_value: 32
    fireEvent.click(screen.getByRole("button", { name: "Adjust HP by -1" }));
    await waitFor(() => expect(dispatched).toHaveLength(1));
    expect(dispatched[0]).toMatchObject({ action_type: "update", hp_value: 32 });

    // Select Advantage & click Stealth skill roll -> sends advantage: true & displays 27
    fireEvent.click(screen.getByRole("button", { name: "Advantage" }));
    fireEvent.click(screen.getByRole("button", { name: "Roll Stealth" }));
    await waitFor(() => expect(dispatched).toHaveLength(2));
    expect(dispatched[1]).toMatchObject({
      action_type: "roll",
      roll_type: "skill",
      key: "ste",
      advantage: true,
    });
    expect(await screen.findByTestId("actor-action-banner")).toHaveTextContent("1d20+10 = 27");

    // Spend Level 1 Spell Slot
    fireEvent.click(screen.getByRole("button", { name: "Spend Level 1 slot" }));
    await waitFor(() => expect(dispatched).toHaveLength(3));
    expect(dispatched[2]).toMatchObject({
      action_type: "update",
      spell_slot: { key: "spell1", value: 1 },
    });
  });

  it("renders full character sheet in Offline Snapshot (Read-Only) mode with live buttons disabled", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (url.includes("/actors/act_lyra")) {
          return new Response(JSON.stringify(MOCK_LYRA_ACTOR), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/chat") || url.includes("/macros")) {
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify(mockWorldResponse(false)), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    render(
      <QueryClientProvider client={createTestClient()}>
        <MemoryRouter initialEntries={["/w/curse-of-bloodstone/actors/act_lyra"]}>
          <Routes>
            <Route
              path="/w/:worldSlug/actors/:foundryActorId"
              element={<FoundryActorSheetPage />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Lyra Dusk")).toBeInTheDocument();
    expect(screen.getByTestId("sheet-offline-badge")).toHaveTextContent(
      "Offline Snapshot (Read-Only)",
    );
    expect(screen.getByRole("button", { name: "Adjust HP by -1" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Roll Stealth" })).toBeDisabled();

    // Players can still expand and read enriched item descriptions offline
    fireEvent.click(screen.getByText("Moon-Touched Rapier +1"));
    expect(screen.getByTestId("foundry-item-desc-itm_rapier")).toHaveTextContent(
      "Sheds bright moonlight",
    );
  });
});
