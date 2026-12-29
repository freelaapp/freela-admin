"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useServerTable } from "@/modules/shared/application/use-server-table";
import {
  getFeedbackCounters,
  getFeedbackDetail,
  getFeedbacksPage,
  type FeedbackRow,
} from "../infrastructure/admin-lists-api";

type Filters = { rating: string | undefined; role: string | undefined };

export const FEEDBACK_RATING_FILTER = ["5", "4", "3", "2", "1"] as const;
export const FEEDBACK_ROLE_FILTER = ["CONTRACTOR", "PROVIDER"] as const;

const COUNTERS_KEY = ["admin", "feedbacks", "counters"];
const MEMORY_MS = 5 * 60 * 1000;

/** Avaliações de Bares e Restaurantes, uma página por vez, direto do banco. */
export function useFeedbacksPage() {
  return useServerTable<FeedbackRow, Filters>({
    key: ["admin", "feedbacks", "list"],
    fetchPage: getFeedbacksPage,
    rowId: (row) => row.id,
    filterKeys: ["rating", "role"],
    filterValues: { rating: FEEDBACK_RATING_FILTER, role: FEEDBACK_ROLE_FILTER },
    defaultSort: "-createdAt",
    sortValues: ["createdAt", "-createdAt"],
    search: true,
  });
}

/**
 * Contagens e médias. Sem `role` e `q` é a base inteira (as médias do topo); com eles, os botões
 * de nota. A nota escolhida nunca vai: senão os outros botões zerariam.
 */
export function useFeedbackCounters({ role, q }: { role?: string; q?: string } = {}) {
  const params = { ...(role ? { role } : {}), ...(q ? { q } : {}) };
  return useQuery({
    queryKey: [...COUNTERS_KEY, params],
    queryFn: ({ signal }) => getFeedbackCounters(params, signal),
    staleTime: MEMORY_MS,
  });
}

export function useRefreshFeedbackCounters() {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: COUNTERS_KEY });
}

/** O contato, só quando alguém abre um dos lados. Não fica guardado depois de fechar. */
export function useFeedbackDetail(id: string | null) {
  return useQuery({
    queryKey: ["admin", "feedbacks", "detail", id],
    queryFn: ({ signal }) => getFeedbackDetail(id!, signal),
    enabled: !!id,
    gcTime: 0,
    retry: false,
  });
}
