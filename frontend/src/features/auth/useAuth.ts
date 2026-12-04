import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchAllauthConfig,
  loginWithPassword,
  logoutSession,
  signupWithPassword,
} from "@/api/allauth";
import { apiClient } from "@/api/client";
import type { components } from "@/api/schema";

export type CurrentUser = components["schemas"]["UserMeOut"];

export const AUTH_QUERY_KEY = ["auth", "me"] as const;
export const ALLAUTH_CONFIG_KEY = ["auth", "config"] as const;

export function useCurrentUser() {
  return useQuery<CurrentUser | null>({
    queryKey: AUTH_QUERY_KEY,
    queryFn: async () => {
      const { data, response } = await apiClient.GET("/api/v1/me");
      if (response.status === 401 || response.status === 403) {
        return null;
      }
      if (!response.ok || !data) {
        throw new Error(`Failed to load current user (${response.status})`);
      }
      return data;
    },
    retry: false,
    staleTime: 30_000,
  });
}

export function useAllauthConfig() {
  return useQuery({
    queryKey: ALLAUTH_CONFIG_KEY,
    queryFn: fetchAllauthConfig,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useLoginMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: loginWithPassword,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
    },
  });
}

export function useSignupMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: signupWithPassword,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
    },
  });
}

export function useLogoutMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: logoutSession,
    onSuccess: async () => {
      queryClient.setQueryData(AUTH_QUERY_KEY, null);
      await queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
    },
  });
}
