import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { api } from "@/lib/api"
import type { AppConfig, Me } from "@/lib/types"

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => api.get<{ user: Me | null }>("/auth/me").then((d) => d.user),
    staleTime: 60_000,
  })
}

/** The signed-in user. Only call inside routes guarded by <RequireAuth>. */
export function useUser(): Me {
  const { data } = useMe()
  if (!data) throw new Error("useUser() called outside an authenticated route")
  return data
}

export function useConfig() {
  return useQuery({
    queryKey: ["config"],
    queryFn: () => api.get<AppConfig>("/config"),
    staleTime: Infinity,
  })
}

export function useLogout() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => api.post("/auth/logout"),
    onSuccess: () => {
      qc.clear()
      qc.setQueryData(["me"], null)
    },
  })
}

/** Store an updated user returned by the API and refresh config (links depend on the user). */
export function useSetMe() {
  const qc = useQueryClient()
  return (user: Me | null) => {
    qc.setQueryData(["me"], user)
    qc.invalidateQueries({ queryKey: ["config"] })
  }
}
