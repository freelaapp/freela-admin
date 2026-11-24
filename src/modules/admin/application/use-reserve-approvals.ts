"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  approveReserveRequest,
  listReserveApprovals,
  reserveApprovalOptions,
  type ApproveOnBehalfBody,
} from "../infrastructure/reserve-approvals-api";

const KEY = ["admin", "reserve-approvals"] as const;

/** Os pedidos de OK da vaga e quem da empresa pode autorizar (abre com o diálogo). */
export function useReserveApprovals(vacancyId: string | null) {
  return useQuery({
    queryKey: [...KEY, vacancyId],
    queryFn: () => listReserveApprovals(vacancyId as string),
    enabled: !!vacancyId,
    retry: false,
  });
}

/** As opções do "Escolher outra opção": só lê quando o suporte abre a lista. */
export function useReserveApprovalOptions(
  vacancyId: string,
  requestId: string | null,
  enabled: boolean,
) {
  return useQuery({
    queryKey: [...KEY, vacancyId, "options", requestId],
    queryFn: () => reserveApprovalOptions(vacancyId, requestId as string),
    enabled: enabled && !!requestId,
    retry: false,
  });
}

/** Aprovar muda a fila (o caso fecha), as reservas da vaga e a lista de candidatos. */
export function useApproveReserveRequest(vacancyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { requestId: string; body: ApproveOnBehalfBody }) =>
      approveReserveRequest(vacancyId, input.requestId, input.body),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: KEY });
      queryClient.invalidateQueries({ queryKey: ["admin", "support-cases"] });
      queryClient.invalidateQueries({
        queryKey: ["admin", "vacancy-reserves", vacancyId],
      });
      queryClient.invalidateQueries({
        queryKey: ["admin", "vacancy-candidacies", vacancyId],
      });
    },
  });
}
