import createClient, { type Middleware } from "openapi-fetch";
import type { paths } from "@/api/schema";
import { getCookie } from "@/lib/utils";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS", "TRACE"]);

const csrfMiddleware: Middleware = {
  onRequest({ request }) {
    if (!SAFE_METHODS.has(request.method.toUpperCase())) {
      const csrfToken = getCookie("csrftoken");
      if (csrfToken) {
        request.headers.set("X-CSRFToken", csrfToken);
      }
    }
    return request;
  },
};

const resolvedBaseUrl =
  typeof window !== "undefined" && window.location.origin && window.location.origin !== "null"
    ? window.location.origin
    : "";

export const apiClient = createClient<paths>({
  baseUrl: resolvedBaseUrl,
  credentials: "include",
  fetch: (input) => globalThis.fetch(input),
});

apiClient.use(csrfMiddleware);
