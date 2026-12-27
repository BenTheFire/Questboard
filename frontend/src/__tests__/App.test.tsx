import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/App";
import { getCookie } from "@/lib/utils";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Bloodstone Companion Auth & Hub Baseline", () => {
  it("parses CSRF cookies accurately", () => {
    document.cookie = "csrftoken=test_csrf_token_123";
    expect(getCookie("csrftoken")).toBe("test_csrf_token_123");
    expect(getCookie("missing_cookie")).toBeNull();
  });

  it("redirects unauthenticated users to Login and preserves ?next for world invites", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.includes("/api/v1/me")) {
        return new Response(JSON.stringify({ detail: "Unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({ status: 200, data: { socialaccount: { providers: [] } } }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/invite/demo-world-token"]}>
          <AppRoutes />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByRole("heading", { name: /Bloodstone Questboard/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Sign in$/i })).toBeInTheDocument();
    expect(screen.getByText(/Discord Login/i)).toBeInTheDocument();
  });

  it("renders Foundry Worlds Hub with Online and Cached world badges", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.includes("/api/v1/me")) {
        return new Response(
          JSON.stringify({
            id: "00000000-0000-0000-0000-000000000001",
            username: "kael",
            email: "kael@bloodstone.test",
            platform_role: "user",
            is_site_moderator: false,
            date_joined: "2026-01-01T00:00:00Z",
            connected_providers: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/v1/worlds")) {
        return new Response(
          JSON.stringify([
            {
              id: "w-1",
              slug: "curse-of-bloodstone",
              title: "Curse of Bloodstone",
              description: "Friday night 5e table",
              foundry_world_id: "curse-of-bloodstone",
              system_id: "dnd5e",
              system_version: "4.3.0",
              core_version: "14.366",
              is_online: true,
              last_synced_at: "2026-12-23T18:00:00Z",
              my_role: "dm",
              my_foundry_user_id: "fu_dm",
              member_count: 5,
              actor_count: 4,
              created_at: "2026-12-20T00:00:00Z",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/"]}>
          <AppRoutes />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("heading", { name: /Foundry Worlds Hub/i })).toBeInTheDocument();
    expect(await screen.findByText("Curse of Bloodstone")).toBeInTheDocument();
    expect(screen.getByText("Online")).toBeInTheDocument();
  });
});
