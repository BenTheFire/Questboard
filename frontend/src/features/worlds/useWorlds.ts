import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { apiClient } from "@/api/client";
import type { components } from "@/api/schema";
import { buildWebSocketUrl } from "@/lib/utils";

export type WorldSummary = components["schemas"]["WorldSummaryOut"];
export type WorldDetail = components["schemas"]["WorldDetailOut"];
export type WorldCreated = components["schemas"]["WorldCreatedOut"];
export type WorldMember = components["schemas"]["WorldMemberOut"];
export type WorldInvite = components["schemas"]["WorldInviteOut"];
export type WorldInvitePreview = components["schemas"]["WorldInvitePreviewOut"];
export type FoundryUserSnapshot = components["schemas"]["FoundryUserSnapshotOut"];
export type FoundryActorSummary = components["schemas"]["FoundryActorSummaryOut"];
export type FoundryActorDetail = components["schemas"]["FoundryActorDetailOut"];
export type FoundryMacro = components["schemas"]["FoundryMacroOut"];
export type FoundryChatMessage = components["schemas"]["FoundryChatMessageOut"];
export type ActorActionPayload = Omit<
  components["schemas"]["ActorActionIn"],
  "advantage" | "disadvantage"
> & {
  advantage?: boolean;
  disadvantage?: boolean;
};
export type ActorActionResult = components["schemas"]["ActorActionOut"];
export type WorldChatSendPayload = {
  content?: string;
  formula?: string;
  flavor?: string;
  actor_id?: string | null;
  whisper_mode?: "public" | "gm" | "blind" | "custom";
  whisper_user_ids?: string[];
};
export type WorldChatSendResult = components["schemas"]["WorldChatSendOut"];
export type MacroExecuteResult = components["schemas"]["MacroExecuteOut"];

export type LiveSocketStatus = "connecting" | "connected" | "reconnecting" | "offline";

export function extractApiError(error: unknown, fallback: string): string {
  if (error && typeof error === "object" && "detail" in error) {
    const detail = (error as { detail?: unknown }).detail;
    if (typeof detail === "string" && detail.trim()) {
      return detail;
    }
  }
  return fallback;
}

export function foundryAssetUrl(worldSlug: string, imgPath?: string | null): string | null {
  const clean = (imgPath ?? "").trim();
  if (!clean) return null;
  if (clean.startsWith("http://") || clean.startsWith("https://")) {
    return clean;
  }
  return `/api/v1/worlds/${encodeURIComponent(worldSlug)}/assets?path=${encodeURIComponent(clean)}`;
}

export const worldKeys = {
  all: () => ["worlds"] as const,
  detail: (slug: string) => ["worlds", slug] as const,
  members: (slug: string) => ["worlds", slug, "members"] as const,
  invites: (slug: string) => ["worlds", slug, "invites"] as const,
  foundryUsers: (slug: string) => ["worlds", slug, "foundry-users"] as const,
  actors: (slug: string) => ["worlds", slug, "actors"] as const,
  actor: (slug: string, actorId: string) => ["worlds", slug, "actors", actorId] as const,
  macros: (slug: string) => ["worlds", slug, "macros"] as const,
  chat: (slug: string) => ["worlds", slug, "chat"] as const,
  invitePreview: (token: string) => ["world-invites", token] as const,
};

export function useMyWorlds() {
  return useQuery<WorldSummary[]>({
    queryKey: worldKeys.all(),
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/worlds");
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to load Foundry worlds"));
      }
      return data;
    },
  });
}

export function useCreateWorld() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: components["schemas"]["WorldCreateIn"]) => {
      const { data, error, response } = await apiClient.POST("/api/v1/worlds", { body });
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to create Foundry world"));
      }
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: worldKeys.all() });
    },
  });
}

export function useWorldDetail(worldSlug: string) {
  return useQuery<WorldDetail>({
    queryKey: worldKeys.detail(worldSlug),
    enabled: Boolean(worldSlug),
    retry: false,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/worlds/{world_slug}", {
        params: { path: { world_slug: worldSlug } },
      });
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "World not found"));
      }
      return data;
    },
  });
}

export function useUpdateWorld(worldSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: components["schemas"]["WorldUpdateIn"]) => {
      const { data, error, response } = await apiClient.PATCH("/api/v1/worlds/{world_slug}", {
        params: { path: { world_slug: worldSlug } },
        body,
      });
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to update World settings"));
      }
      return data;
    },
    onSuccess: async (updated) => {
      queryClient.setQueryData(worldKeys.detail(worldSlug), updated);
      await queryClient.invalidateQueries({ queryKey: worldKeys.all() });
    },
  });
}

export function useRotateBridgeToken(worldSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error, response } = await apiClient.POST(
        "/api/v1/worlds/{world_slug}/bridge-token/rotate",
        { params: { path: { world_slug: worldSlug } } },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to rotate bridge token"));
      }
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: worldKeys.detail(worldSlug) });
    },
  });
}

export function useWorldMembers(worldSlug: string) {
  return useQuery<WorldMember[]>({
    queryKey: worldKeys.members(worldSlug),
    enabled: Boolean(worldSlug),
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET(
        "/api/v1/worlds/{world_slug}/members",
        { params: { path: { world_slug: worldSlug } } },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to load World members"));
      }
      return data;
    },
  });
}

export function useUpdateWorldMember(worldSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      memberId,
      body,
    }: {
      memberId: string;
      body: components["schemas"]["WorldMemberUpdateIn"];
    }) => {
      const { data, error, response } = await apiClient.PATCH(
        "/api/v1/worlds/{world_slug}/members/{member_id}",
        {
          params: { path: { world_slug: worldSlug, member_id: memberId } },
          body,
        },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to update member link"));
      }
      return data;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: worldKeys.members(worldSlug) }),
        queryClient.invalidateQueries({ queryKey: worldKeys.actors(worldSlug) }),
        queryClient.invalidateQueries({ queryKey: worldKeys.detail(worldSlug) }),
      ]);
    },
  });
}

export function useRemoveWorldMember(worldSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (memberId: string) => {
      const { data, error, response } = await apiClient.DELETE(
        "/api/v1/worlds/{world_slug}/members/{member_id}",
        { params: { path: { world_slug: worldSlug, member_id: memberId } } },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to remove member"));
      }
      return data;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: worldKeys.members(worldSlug) }),
        queryClient.invalidateQueries({ queryKey: worldKeys.detail(worldSlug) }),
      ]);
    },
  });
}

export function useWorldInvites(worldSlug: string, enabled = true) {
  return useQuery<WorldInvite[]>({
    queryKey: worldKeys.invites(worldSlug),
    enabled: Boolean(worldSlug) && enabled,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET(
        "/api/v1/worlds/{world_slug}/invites",
        { params: { path: { world_slug: worldSlug } } },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to load invites"));
      }
      return data;
    },
  });
}

export function useCreateWorldInvite(worldSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: components["schemas"]["WorldInviteCreateIn"]) => {
      const { data, error, response } = await apiClient.POST(
        "/api/v1/worlds/{world_slug}/invites",
        { params: { path: { world_slug: worldSlug } }, body },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to create invite link"));
      }
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: worldKeys.invites(worldSlug) });
    },
  });
}

export function useRevokeWorldInvite(worldSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (inviteId: string) => {
      const { data, error, response } = await apiClient.DELETE(
        "/api/v1/worlds/{world_slug}/invites/{invite_id}",
        { params: { path: { world_slug: worldSlug, invite_id: inviteId } } },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to revoke invite"));
      }
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: worldKeys.invites(worldSlug) });
    },
  });
}

export function usePreviewWorldInvite(token: string) {
  return useQuery<WorldInvitePreview>({
    queryKey: worldKeys.invitePreview(token),
    enabled: Boolean(token),
    retry: false,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/world-invites/{token}", {
        params: { path: { token } },
      });
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Invite link not found"));
      }
      return data;
    },
  });
}

export function useRedeemWorldInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (token: string) => {
      const { data, error, response } = await apiClient.POST(
        "/api/v1/world-invites/{token}/redeem",
        { params: { path: { token } } },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to join Foundry world"));
      }
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: worldKeys.all() });
    },
  });
}

export function useFoundryUsers(worldSlug: string, enabled = true) {
  return useQuery<FoundryUserSnapshot[]>({
    queryKey: worldKeys.foundryUsers(worldSlug),
    enabled: Boolean(worldSlug) && enabled,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET(
        "/api/v1/worlds/{world_slug}/foundry-users",
        { params: { path: { world_slug: worldSlug } } },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to load Foundry users"));
      }
      return data;
    },
  });
}

export function useWorldActors(worldSlug: string) {
  return useQuery<FoundryActorSummary[]>({
    queryKey: worldKeys.actors(worldSlug),
    enabled: Boolean(worldSlug),
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET(
        "/api/v1/worlds/{world_slug}/actors",
        { params: { path: { world_slug: worldSlug } } },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to load Foundry actors"));
      }
      return data;
    },
  });
}

export function useWorldActor(worldSlug: string, foundryActorId: string) {
  return useQuery<FoundryActorDetail>({
    queryKey: worldKeys.actor(worldSlug, foundryActorId),
    enabled: Boolean(worldSlug && foundryActorId),
    retry: false,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET(
        "/api/v1/worlds/{world_slug}/actors/{foundry_actor_id}",
        {
          params: {
            path: { world_slug: worldSlug, foundry_actor_id: foundryActorId },
          },
        },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Character not found"));
      }
      return data;
    },
  });
}

export function useActorAction(worldSlug: string, foundryActorId: string) {
  const queryClient = useQueryClient();
  return useMutation<ActorActionResult, Error, ActorActionPayload>({
    mutationFn: async (body) => {
      const { data, error, response } = await apiClient.POST(
        "/api/v1/worlds/{world_slug}/actors/{foundry_actor_id}/actions",
        {
          params: {
            path: { world_slug: worldSlug, foundry_actor_id: foundryActorId },
          },
          body: {
            ...body,
            advantage: body.advantage ?? false,
            disadvantage: body.disadvantage ?? false,
          },
        },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Foundry action failed"));
      }
      return data;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: worldKeys.actor(worldSlug, foundryActorId) }),
        queryClient.invalidateQueries({ queryKey: worldKeys.actors(worldSlug) }),
      ]);
    },
  });
}

export function useWorldChat(worldSlug: string) {
  return useQuery<FoundryChatMessage[]>({
    queryKey: worldKeys.chat(worldSlug),
    enabled: Boolean(worldSlug),
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET(
        "/api/v1/worlds/{world_slug}/chat",
        { params: { path: { world_slug: worldSlug } } },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to load Foundry chat"));
      }
      return data;
    },
  });
}

export function useWorldMacros(worldSlug: string) {
  return useQuery<FoundryMacro[]>({
    queryKey: worldKeys.macros(worldSlug),
    enabled: Boolean(worldSlug),
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET(
        "/api/v1/worlds/{world_slug}/macros",
        { params: { path: { world_slug: worldSlug } } },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to load Foundry macros"));
      }
      return data;
    },
  });
}

export function useSendWorldChat(worldSlug: string) {
  const queryClient = useQueryClient();
  return useMutation<WorldChatSendResult, Error, WorldChatSendPayload>({
    mutationFn: async (body) => {
      const { data, error, response } = await apiClient.POST(
        "/api/v1/worlds/{world_slug}/chat",
        {
          params: { path: { world_slug: worldSlug } },
          body: {
            content: body.content ?? "",
            formula: body.formula ?? "",
            flavor: body.flavor ?? "",
            actor_id: body.actor_id ?? null,
            whisper_mode: body.whisper_mode ?? "public",
            whisper_user_ids: body.whisper_user_ids ?? [],
          },
        },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to send Foundry chat message"));
      }
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: worldKeys.chat(worldSlug) });
    },
  });
}

export function useExecuteWorldMacro(worldSlug: string) {
  const queryClient = useQueryClient();
  return useMutation<MacroExecuteResult, Error, { macroId: string; actorId?: string | null }>({
    mutationFn: async ({ macroId, actorId }) => {
      const { data, error, response } = await apiClient.POST(
        "/api/v1/worlds/{world_slug}/macros/{foundry_macro_id}/execute",
        {
          params: { path: { world_slug: worldSlug, foundry_macro_id: macroId } },
          body: { actor_id: actorId ?? null },
        },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to execute Foundry macro"));
      }
      return data;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: worldKeys.chat(worldSlug) }),
        queryClient.invalidateQueries({ queryKey: worldKeys.actors(worldSlug) }),
      ]);
    },
  });
}

const BACKOFF_MS = [1500, 3000, 6000, 12000];

export function useWorldLiveSocket(worldSlug: string, enabled = true) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<LiveSocketStatus>(enabled ? "connecting" : "offline");
  const attemptRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!enabled || !worldSlug || typeof WebSocket === "undefined") {
      setStatus("offline");
      return;
    }

    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const ws = new WebSocket(buildWebSocketUrl(`/ws/worlds/${encodeURIComponent(worldSlug)}/live/`));
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        attemptRef.current = 0;
      };

      ws.onmessage = (event) => {
        if (disposed) return;
        try {
          const parsed = JSON.parse(String(event.data)) as {
            type?: string;
            is_online?: boolean;
            data?: unknown;
          };
          if (parsed.type === "connection.ready") {
            setStatus("connected");
            return;
          }
          if (parsed.type === "world.status" && typeof parsed.is_online === "boolean") {
            queryClient.setQueryData<WorldDetail>(worldKeys.detail(worldSlug), (prev) =>
              prev ? { ...prev, is_online: parsed.is_online! } : prev,
            );
            void queryClient.invalidateQueries({ queryKey: worldKeys.all() });
            return;
          }
          if (parsed.type === "sync.updated") {
            void Promise.all([
              queryClient.invalidateQueries({ queryKey: worldKeys.detail(worldSlug) }),
              queryClient.invalidateQueries({ queryKey: worldKeys.actors(worldSlug) }),
              queryClient.invalidateQueries({ queryKey: worldKeys.foundryUsers(worldSlug) }),
              queryClient.invalidateQueries({ queryKey: worldKeys.members(worldSlug) }),
            ]);
            return;
          }
          if (parsed.type === "actor.updated" && parsed.data) {
            const incoming = parsed.data as FoundryActorSummary;
            queryClient.setQueryData<FoundryActorSummary[]>(
              worldKeys.actors(worldSlug),
              (prev) => {
                const list = prev ?? [];
                const exists = list.some((a) => a.foundry_actor_id === incoming.foundry_actor_id);
                return exists
                  ? list.map((a) =>
                      a.foundry_actor_id === incoming.foundry_actor_id ? incoming : a,
                    )
                  : [...list, incoming];
              },
            );
            void queryClient.invalidateQueries({
              queryKey: worldKeys.actor(worldSlug, incoming.foundry_actor_id),
            });
            return;
          }
          if (parsed.type === "actor.deleted") {
            void queryClient.invalidateQueries({ queryKey: worldKeys.actors(worldSlug) });
            return;
          }
          if (parsed.type === "chat.message" && parsed.data) {
            const incoming = parsed.data as FoundryChatMessage;
            queryClient.setQueryData<FoundryChatMessage[]>(
              worldKeys.chat(worldSlug),
              (prev) => {
                const list = prev ?? [];
                const exists = list.some(
                  (m) => m.foundry_message_id === incoming.foundry_message_id,
                );
                return exists
                  ? list.map((m) =>
                      m.foundry_message_id === incoming.foundry_message_id ? incoming : m,
                    )
                  : [...list, incoming];
              },
            );
            return;
          }
          if (parsed.type === "chat.deleted") {
            void queryClient.invalidateQueries({ queryKey: worldKeys.chat(worldSlug) });
            return;
          }
          if (parsed.type === "macros.updated") {
            void queryClient.invalidateQueries({ queryKey: worldKeys.macros(worldSlug) });
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = (ev) => {
        if (disposed) return;
        wsRef.current = null;
        if (ev.code === 4401 || ev.code === 4403) {
          setStatus("offline");
          return;
        }
        setStatus("reconnecting");
        const delay = BACKOFF_MS[Math.min(attemptRef.current, BACKOFF_MS.length - 1)];
        attemptRef.current += 1;
        timerRef.current = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close(1000, "Unmounted");
        wsRef.current = null;
      }
    };
  }, [worldSlug, enabled, queryClient]);

  return { status };
}
