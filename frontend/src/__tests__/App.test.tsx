import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/App";
import { getCookie } from "@/lib/utils";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Phase 0 Frontend Foundation", () => {
  it("parses CSRF cookies accurately", () => {
    document.cookie = "csrftoken=test_csrf_token_123";
    expect(getCookie("csrftoken")).toBe("test_csrf_token_123");
    expect(getCookie("missing_cookie")).toBeNull();
  });

  it("redirects unauthenticated users to the Login page", async () => {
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
        <MemoryRouter initialEntries={["/"]}>
          <AppRoutes />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("heading", { name: /Bloodstone Questboard/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Sign in$/i })).toBeInTheDocument();
    expect(screen.getByText(/Discord Login/i)).toBeInTheDocument();
  });
});
