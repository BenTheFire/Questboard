import { getCookie } from "@/lib/utils";

export interface AllauthProvider {
  id: string;
  name: string;
  flows: string[];
}

export interface AllauthConfigResponse {
  status: number;
  data: {
    socialaccount?: {
      providers: AllauthProvider[];
    };
  };
}

export interface AllauthErrorItem {
  message: string;
  code: string;
  param?: string;
}

export class AllauthApiError extends Error {
  readonly status: number;
  readonly errors: AllauthErrorItem[];

  constructor(status: number, errors: AllauthErrorItem[]) {
    super(errors[0]?.message ?? `Authentication request failed (${status})`);
    this.name = "AllauthApiError";
    this.status = status;
    this.errors = errors;
  }
}

async function allauthFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const method = (init.method ?? "GET").toUpperCase();

  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    let csrfToken = getCookie("csrftoken");
    if (!csrfToken) {
      await fetch("/_allauth/browser/v1/config", { credentials: "include" });
      csrfToken = getCookie("csrftoken");
    }
    if (csrfToken) {
      headers.set("X-CSRFToken", csrfToken);
    }
  }

  const response = await fetch(`/_allauth/browser/v1${path}`, {
    ...init,
    credentials: "include",
    headers,
  });

  const payload = (await response.json().catch(() => ({}))) as {
    status?: number;
    errors?: AllauthErrorItem[];
  };

  // allauth headless returns 401 on successful logout (unauthenticated state)
  if (path === "/auth/session" && method === "DELETE" && response.status === 401) {
    return payload as T;
  }

  if (!response.ok) {
    throw new AllauthApiError(response.status, payload.errors ?? []);
  }

  return payload as T;
}

export function fetchAllauthConfig(): Promise<AllauthConfigResponse> {
  return allauthFetch<AllauthConfigResponse>("/config");
}

export function loginWithPassword(params: {
  identifier: string;
  password: string;
}): Promise<unknown> {
  const trimmed = params.identifier.trim();
  const body = trimmed.includes("@")
    ? { email: trimmed, password: params.password }
    : { username: trimmed, password: params.password };

  return allauthFetch("/auth/login", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function signupWithPassword(params: {
  username: string;
  email: string;
  password: string;
}): Promise<unknown> {
  return allauthFetch("/auth/signup", {
    method: "POST",
    body: JSON.stringify({
      username: params.username.trim(),
      email: params.email.trim(),
      password: params.password,
    }),
  });
}

export function logoutSession(): Promise<unknown> {
  return allauthFetch("/auth/session", { method: "DELETE" });
}
