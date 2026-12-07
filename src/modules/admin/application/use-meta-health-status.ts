"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchMetaHealth } from "@/modules/admin/infrastructure/notification-events-api";

/** Fora do prefixo de `NOTIFICATION_EVENTS_KEY`: mexer nos avisos não refaz esta consulta. */
export const META_HEALTH_STATUS_KEY = ["admin", "meta-health"] as const;

/** A faixa confere a cada 5 min e quando a janela volta ao foco (a API guarda 60 s). */
export const META_HEALTH_REFETCH_MS = 5 * 60 * 1000;

/**
 * Saúde do envio pela Meta para a faixa vermelha de todas as telas (rota leve `/meta-health`).
 * Sem `retry`: enquanto a API não tiver a rota (404) ou se der erro, a faixa só não aparece.
 */
export function useMetaHealthStatus() {
  return useQuery({
    queryKey: META_HEALTH_STATUS_KEY,
    queryFn: ({ signal }) => fetchMetaHealth(signal),
    staleTime: 60_000,
    refetchInterval: META_HEALTH_REFETCH_MS,
    refetchOnWindowFocus: true,
    retry: false,
  });
}
