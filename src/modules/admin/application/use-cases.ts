"use client";

import { useEffect } from "react";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type Query,
} from "@tanstack/react-query";

import { apiErrorOf } from "../infrastructure/api-error";
import {
  getCaseCounts,
  listCases,
  type CaseFilters,
  type CaseGroup,
} from "../infrastructure/cases-api";
import { isCasesUnavailable } from "./cases-presentation";

export const CASE_COUNTS_KEY = ["admin", "cases", "counts"] as const;
export const CASE_LIST_KEY = ["admin", "cases", "list"] as const;

/**
 * Só o contador repete: a cada 60 s, parado com a aba escondida e relido ao voltar. Com a Central
 * desligada (404), para de vez.
 */
const COUNTS_RHYTHM = {
  retry: 0,
  retryOnMount: false,
  staleTime: 30_000,
  refetchInterval: (query: Query<Awaited<ReturnType<typeof getCaseCounts>>>) =>
    isCasesUnavailable(query.state.error) ? false : (60_000 as const),
  refetchIntervalInBackground: false,
  refetchOnWindowFocus: (query: Query<Awaited<ReturnType<typeof getCaseCounts>>>) =>
    !isCasesUnavailable(query.state.error),
};

/** O número do menu e do atalho do topo: uma chave só, um pedido. */
export function useCaseCounts(enabled: boolean) {
  return useQuery({
    ...COUNTS_RHYTHM,
    queryKey: CASE_COUNTS_KEY,
    queryFn: ({ signal }) => getCaseCounts({}, signal),
    enabled,
  });
}

/** Os números da lista, com os "casos novos" desde a leitura que está na tela. */
export function useCaseListCounts(since: string | null, group: CaseGroup | null, enabled: boolean) {
  return useQuery({
    ...COUNTS_RHYTHM,
    queryKey: [...CASE_COUNTS_KEY, { group, since }],
    queryFn: ({ signal }) => getCaseCounts({ since, group }, signal),
    enabled,
    placeholderData: keepPreviousData,
  });
}

/**
 * A lista. **Não recarrega sozinha**: só com "Atualizar", "Mostrar" ou filtro novo. `gcTime: 0` faz
 * o filtro a que se volta ser lido de novo, em vez de mostrar a leitura velha.
 */
export function useCaseList(filters: CaseFilters, q: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: [...CASE_LIST_KEY, q ? { q } : filters],
    queryFn: ({ pageParam, signal }) => listCases({ filters, q, cursor: pageParam }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.nextCursor ?? undefined,
    enabled,
    retry: 0,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    placeholderData: keepPreviousData,
  });

  // Cursor recusado: relê do começo, sem erro na tela.
  const badCursor = apiErrorOf(query.error).code === "INVALID_CURSOR";
  useEffect(() => {
    if (badCursor) void queryClient.resetQueries({ queryKey: CASE_LIST_KEY });
  }, [badCursor, queryClient]);

  return query;
}
