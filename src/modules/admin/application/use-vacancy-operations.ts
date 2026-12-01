import { useQuery } from "@tanstack/react-query";

import { getVacancyOperations } from "../infrastructure/vacancy-ops-api";

/**
 * Detalhe operacional da vaga aberta no modal (lote da reunião de 30/11). Só busca quando a linha
 * da lista trouxe o bloco `ops` (a chave da API ligada): sem ele, nenhum pedido novo sai. Sem
 * repetir no erro (404 da chave desligada vira `null`), e relido a cada 60 s como o quadro.
 */
export function useVacancyOperations(vacancyId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "vacancy-operations", vacancyId],
    queryFn: ({ signal }) => getVacancyOperations(vacancyId as string, signal),
    enabled: !!vacancyId && enabled,
    retry: false,
    staleTime: 15_000,
    refetchInterval: 60_000,
  });
}
