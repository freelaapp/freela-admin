"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiErrorOf } from "../infrastructure/api-error";
import {
  approveMonthlyGoalRequest,
  listMonthlyGoalRequests,
  refuseMonthlyGoalRequest,
  type MonthlyGoalRequestFilter,
} from "../infrastructure/monthly-goal-api";

export const MONTHLY_GOAL_KEY = ["admin", "monthly-goal"] as const;

/** 4xx não muda tentando de novo (403 sem REFERRALS, 404 API ainda sem a rota). */
function retryUnlessClientError(failureCount: number, error: unknown): boolean {
  const status = apiErrorOf(error).status;
  if (status !== null && status >= 400 && status < 500) return false;
  return failureCount < 2;
}

/** A fila "Bônus do mês". A contagem de agora vem em cada pedido, então a lista recarrega a cada minuto. */
export function useMonthlyGoalRequests(filter: MonthlyGoalRequestFilter, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: [...MONTHLY_GOAL_KEY, "requests", filter],
    // Sem permissão (ou ainda checando) não busca: evita um 403 inútil.
    enabled: opts.enabled ?? true,
    queryFn: () => listMonthlyGoalRequests(filter),
    placeholderData: keepPreviousData,
    staleTime: 15000,
    refetchInterval: (query) => (apiErrorOf(query.state.error).status === 404 ? false : 60000),
    retry: retryUnlessClientError,
  });
}

/** Aprovar = pagar. Depois, certo ou errado, a lista volta do servidor (a situação pode ter mudado). */
export function useApproveMonthlyGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => approveMonthlyGoalRequest(id),
    onSettled: () => qc.invalidateQueries({ queryKey: MONTHLY_GOAL_KEY }),
  });
}

export function useRefuseMonthlyGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; reason: string }) => refuseMonthlyGoalRequest(input.id, input.reason),
    onSettled: () => qc.invalidateQueries({ queryKey: MONTHLY_GOAL_KEY }),
  });
}
