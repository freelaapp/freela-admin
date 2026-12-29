"use client";

import { useQuery } from "@tanstack/react-query";

import { apiErrorOf } from "../infrastructure/api-error";
import { getPendingCounts } from "../infrastructure/pending-counts-api";

export const PENDING_COUNTS_KEY = ["admin", "cases", "pending-counts"] as const;

/**
 * Os números do menu: a cada 60 s, parado com a aba escondida e relido ao voltar. API antiga (404):
 * para de perguntar. Uma chave só, então o menu inteiro faz um pedido.
 */
export function usePendingCounts(enabled: boolean) {
  return useQuery({
    queryKey: PENDING_COUNTS_KEY,
    queryFn: getPendingCounts,
    enabled,
    retry: 0,
    retryOnMount: false,
    staleTime: 30_000,
    refetchInterval: (query) => (apiErrorOf(query.state.error).status === 404 ? false : 60_000),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: (query) => apiErrorOf(query.state.error).status !== 404,
  });
}
