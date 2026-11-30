"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import {
  adminCancelVacancy,
  adminFinalizeVacancy,
  type RefundType,
} from "../infrastructure/admin-api";

function invalidateVacancies(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["admin", "vacancies"] });
  qc.invalidateQueries({ queryKey: ["admin", "vacancy-candidacies"] });
}

export function useAdminCancelVacancy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      vacancyId,
      reason,
      refundType,
      overrideReason,
    }: {
      vacancyId: string;
      reason: string;
      refundType?: RefundType | "RULE";
      overrideReason?: string;
    }) => adminCancelVacancy(vacancyId, reason, refundType, overrideReason),
    onSuccess: () => invalidateVacancies(qc),
  });
}

/** Finaliza a vaga (job concluído + repasse ao freelancer) — "deu tudo certo, pode pagar". */
export function useFinalizeVacancy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ vacancyId }: { vacancyId: string }) => adminFinalizeVacancy(vacancyId),
    onSuccess: () => invalidateVacancies(qc),
  });
}

export function getAxiosErrorMessage(err: unknown, fallback = "Erro ao cancelar vaga"): string {
  if (axios.isAxiosError(err)) {
    const apiMsg = err.response?.data?.error?.message ?? err.response?.data?.message;
    if (typeof apiMsg === "string") return apiMsg;
    if (Array.isArray(apiMsg) && apiMsg.length > 0) return String(apiMsg[0]);
  }
  return fallback;
}
