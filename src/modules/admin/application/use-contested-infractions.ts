"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  listContestedInfractions,
  resolveInfraction,
  type InfractionDecision,
} from "../infrastructure/infractions-api";
import { PENDING_COUNTS_KEY } from "./use-pending-counts";

export const CONTESTED_KEY = ["admin", "infractions", "contested"] as const;

/**
 * Responder a contestação pela aba "Contestações". ⚠️ DESLIGADO: aceitar devolve pontos, pode tirar
 * suspensão e avisa o freelancer e a empresa, e o dono ainda não decidiu (contrato 02, seção 17).
 * Para ligar: `NEXT_PUBLIC_CONTEST_REPLY_ENABLED=true` no projeto do Admin e um novo build.
 */
export function isContestReplyEnabled(): boolean {
  return process.env.NEXT_PUBLIC_CONTEST_REPLY_ENABLED === "true";
}

export function useContestedInfractions(enabled: boolean) {
  return useQuery({
    queryKey: CONTESTED_KEY,
    queryFn: listContestedInfractions,
    enabled,
    retry: 1,
  });
}

export function useResolveInfraction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; decision: InfractionDecision; note: string }) =>
      resolveInfraction(input.id, { decision: input.decision, note: input.note }),
    // Só com resposta: sem ela, a lista fica como está e o texto escrito não se perde.
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: CONTESTED_KEY }),
        qc.invalidateQueries({ queryKey: ["admin", "occurrences"] }),
        qc.invalidateQueries({ queryKey: ["admin", "suspensions"] }),
        qc.invalidateQueries({ queryKey: PENDING_COUNTS_KEY }),
      ]),
  });
}
