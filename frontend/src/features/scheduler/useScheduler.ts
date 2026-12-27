import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/api/client";
import type { components } from "@/api/schema";
import { extractApiError } from "@/features/worlds/useWorlds";

export type WorldScheduleMonth = components["schemas"]["WorldScheduleMonthOut"];
export type ScheduleDay = components["schemas"]["ScheduleDayOut"];
export type ScheduledSession = components["schemas"]["ScheduledSessionOut"];
export type AvailableMember = components["schemas"]["AvailableMemberOut"];
export type CalendarFeedToken = components["schemas"]["CalendarFeedTokenOut"];

export const schedulerKeys = {
  month: (slug: string, year: number, month: number) =>
    ["worlds", slug, "schedule", year, month] as const,
  all: (slug: string) => ["worlds", slug, "schedule"] as const,
  feedToken: (slug: string) => ["worlds", slug, "schedule", "feed-token"] as const,
};

export function worldCalendarIcsUrl(worldSlug: string): string {
  return `/api/v1/worlds/${encodeURIComponent(worldSlug)}/calendar.ics`;
}

export function singleSessionIcsUrl(worldSlug: string, sessionId: string): string {
  return `/api/v1/worlds/${encodeURIComponent(worldSlug)}/sessions/${encodeURIComponent(sessionId)}.ics`;
}

export function useWorldSchedule(worldSlug: string, year: number, month: number) {
  return useQuery<WorldScheduleMonth>({
    queryKey: schedulerKeys.month(worldSlug, year, month),
    enabled: Boolean(worldSlug),
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET(
        "/api/v1/worlds/{world_slug}/schedule",
        {
          params: {
            path: { world_slug: worldSlug },
            query: { year, month },
          },
        },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to load World schedule"));
      }
      return data;
    },
  });
}

export function useSetAvailability(worldSlug: string, year: number, month: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { date: string; available: boolean; note?: string }) => {
      const { data, error, response } = await apiClient.PUT(
        "/api/v1/worlds/{world_slug}/schedule/availability",
        {
          params: { path: { world_slug: worldSlug } },
          body: {
            date: body.date,
            available: body.available,
            note: body.note ?? "",
          },
        },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to update availability"));
      }
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: schedulerKeys.month(worldSlug, year, month),
      });
    },
  });
}

export function useCreateScheduledSession(worldSlug: string, year: number, month: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: components["schemas"]["ScheduledSessionCreateIn"]) => {
      const { data, error, response } = await apiClient.POST(
        "/api/v1/worlds/{world_slug}/schedule/sessions",
        {
          params: { path: { world_slug: worldSlug } },
          body,
        },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to schedule session"));
      }
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: schedulerKeys.month(worldSlug, year, month),
      });
    },
  });
}

export function useDeleteScheduledSession(worldSlug: string, year: number, month: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (sessionId: string) => {
      const { data, error, response } = await apiClient.DELETE(
        "/api/v1/worlds/{world_slug}/schedule/sessions/{session_id}",
        {
          params: { path: { world_slug: worldSlug, session_id: sessionId } },
        },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to delete session"));
      }
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: schedulerKeys.month(worldSlug, year, month),
      });
    },
  });
}

export function useCalendarFeedToken(worldSlug: string) {
  return useMutation<CalendarFeedToken, Error, void>({
    mutationFn: async () => {
      const { data, error, response } = await apiClient.GET(
        "/api/v1/worlds/{world_slug}/schedule/feed-token",
        {
          params: { path: { world_slug: worldSlug } },
        },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiError(error, "Failed to generate calendar feed URL"));
      }
      return data;
    },
  });
}
