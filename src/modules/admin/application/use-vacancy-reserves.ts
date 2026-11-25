"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminCancelReserveCall,
  adminOpenReserveCall,
  adminReinstateReserve,
  adminReplaceReserves,
  getVacancyReserves,
  type AdminReserveCallReason,
} from "../infrastructure/admin-api";

/**
 * Reservas da vaga aberta no modal. Erro (vaga de outro módulo, API anterior)
 * não tenta de novo: o painel some em vez de insistir.
 */
export function useVacancyReserves(vacancyId: string | null) {
  return useQuery({
    queryKey: ["admin", "vacancy-reserves", vacancyId],
    queryFn: () => getVacancyReserves(vacancyId as string),
    enabled: !!vacancyId,
    retry: false,
    staleTime: 15000,
  });
}

/**
 * Chamar a reserva e cancelar a chamada mexem no escolhido: recarrega as
 * reservas e a lista de candidatos da vaga.
 */
function useRefreshReserves(vacancyId: string | null) {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({
      queryKey: ["admin", "vacancy-reserves", vacancyId],
    });
    queryClient.invalidateQueries({
      queryKey: ["admin", "vacancy-candidacies", vacancyId],
    });
    // F2: o "Chamar" pode abrir um pedido de OK (422 RESERVE_APPROVAL_NEEDED);
    // sem isto o diálogo "Aprovar em nome da empresa" abriria com a lista velha (staleTime global de 5 min).
    queryClient.invalidateQueries({
      queryKey: ["admin", "reserve-approvals", vacancyId],
    });
  };
}

export function useOpenReserveCall(vacancyId: string | null) {
  const refresh = useRefreshReserves(vacancyId);
  return useMutation({
    mutationFn: (input: {
      reason: AdminReserveCallReason;
      note?: string;
      idempotencyKey: string;
    }) =>
      adminOpenReserveCall(
        vacancyId as string,
        { reason: input.reason, ...(input.note ? { note: input.note } : {}) },
        input.idempotencyKey,
      ),
    // F2: o 422 RESERVE_APPROVAL_NEEDED já abriu o pedido de OK na API; relê para ele aparecer.
    onSettled: refresh,
  });
}

/** O suporte escolhe as reservas no lugar da empresa (a pedido dela). */
export function useReplaceReserves(vacancyId: string | null) {
  const refresh = useRefreshReserves(vacancyId);
  return useMutation({
    mutationFn: (candidacyIds: string[]) =>
      adminReplaceReserves(vacancyId as string, candidacyIds),
    onSuccess: refresh,
  });
}

/** E7: recoloca como suplente quem recusou, deixou vencer ou saiu (pela linha da saída). */
export function useReinstateReserve(vacancyId: string | null) {
  const refresh = useRefreshReserves(vacancyId);
  return useMutation({
    mutationFn: (reserveId: string) =>
      adminReinstateReserve(vacancyId as string, reserveId),
    onSuccess: refresh,
  });
}

export function useCancelReserveCall(vacancyId: string | null) {
  const refresh = useRefreshReserves(vacancyId);
  return useMutation({
    mutationFn: (callId: string) =>
      adminCancelReserveCall(vacancyId as string, callId),
    onSuccess: refresh,
  });
}
