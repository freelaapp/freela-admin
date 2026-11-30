"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  adjustSettlement,
  getCancellationPreview,
  markSettlementPaidExternally,
  retrySettlementPayout,
} from "../infrastructure/cancellation-settlement-api";

/**
 * Prévia do cancelamento pela regra do contrato. `data === null` = chave desligada na API (404): o
 * diálogo de cancelar fica o de hoje. Sempre busca de novo ao abrir (a faixa muda com o relógio).
 */
export function useCancellationPreview(vacancyId: string | null | undefined) {
  return useQuery({
    queryKey: ["admin", "cancellation-preview", vacancyId],
    queryFn: () => getCancellationPreview(vacancyId as string),
    enabled: !!vacancyId,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
}

/** Ações do acerto: depois de cada uma, a lista de vagas é lida de novo (o painel mostra o estado novo). */
export function useSettlementActions() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "vacancies"] });
  const retry = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => retrySettlementPayout(id, reason),
    onSuccess: refresh,
  });
  const paidExternally = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      markSettlementPaidExternally(id, reason),
    onSuccess: refresh,
  });
  const adjust = useMutation({
    mutationFn: ({
      id,
      ...body
    }: {
      id: string;
      reason: string;
      freelancerDeltaInCents: number;
      requestId: string;
    }) => adjustSettlement(id, body),
    onSuccess: refresh,
  });
  return { retry, paidExternally, adjust };
}
