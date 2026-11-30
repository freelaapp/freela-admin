"use client";

import { useQuery } from "@tanstack/react-query";
import { getMapEnabled } from "@/modules/admin/infrastructure/map-api";

export const MAP_STATUS_QUERY_KEY = ["admin", "map", "status"] as const;

/**
 * O mapa está ligado na API (`MAP_ADMIN_ENABLED`)? Desligado ou sem resposta = falso: o menu
 * esconde o item e a página mostra o aviso. `enabled=false` não consulta (quem não tem Vagas).
 */
export function useMapEnabled(enabled: boolean = true): { enabled: boolean; isLoading: boolean } {
  const query = useQuery({
    queryKey: MAP_STATUS_QUERY_KEY,
    queryFn: ({ signal }) => getMapEnabled(signal),
    enabled,
    staleTime: 60_000,
    retry: 0,
  });
  return { enabled: query.data === true, isLoading: enabled && query.isPending };
}
