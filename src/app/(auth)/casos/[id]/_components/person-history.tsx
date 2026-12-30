"use client";

import { useEffect, useRef } from "react";

import { historyLine } from "@/modules/admin/application/occurrences-presentation";
import { useOccurrence } from "@/modules/admin/application/use-occurrences";
import type { CaseSignal } from "@/modules/admin/infrastructure/cases-api";
import { useAuth } from "@/modules/auth/application/use-auth";

/**
 * As faltas, desistências e suspensões da pessoa nos últimos 90 dias, a mesma linha de Ocorrências.
 * A conta é da pessoa, e não da falta: qualquer ocorrência do caso serve. Com erro, nada aparece.
 */
export function PersonHistory({ signals }: { signals: CaseSignal[] }) {
  const allowed = useAuth().hasPermission("FREELANCERS");
  const occurrence = signals.find((s) => s.source === "OCCURRENCE");
  const infractionId = occurrence?.sourceId ?? null;
  const { data, isLoading, refetch } = useOccurrence(infractionId, allowed);

  // Decidir ou desfazer muda a conta. A releitura do caso, de minuto em minuto, não.
  const state = occurrence?.state;
  const counted = useRef(state);
  useEffect(() => {
    if (counted.current === state) return;
    counted.current = state;
    // `refetch` não respeita o "desligado" da consulta: sem código, não há o que pedir.
    if (allowed && infractionId) void refetch();
  }, [state, allowed, infractionId, refetch]);

  if (isLoading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando o histórico desta pessoa"
        className="h-11 animate-pulse rounded bg-[#e5e5e5] motion-reduce:animate-none"
      />
    );
  }
  if (!data?.history) return null;
  return (
    <div className="space-y-1">
      <h3 className="font-semibold">Histórico desta pessoa</h3>
      <p>{historyLine(data.history)}</p>
    </div>
  );
}
