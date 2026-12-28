"use client";

import { useQuery } from "@tanstack/react-query";
import { getAdminVacancyWindow } from "../infrastructure/admin-api";
import { janelaDoEscopo, type VacancyScope } from "./vacancy-list-scope";

/**
 * `pollMs` liga o refetch automático. Só o Modo Painel usa: ele fica aberto numa
 * TV o dia inteiro, sem ninguém para apertar F5, então precisa se atualizar
 * sozinho. A tabela normal continua sem polling (o padrão de antes).
 *
 * `escopo` diz quais vagas pedir (ver `vacancy-list-scope.ts`).
 */
export function useAdminVacancies(
  consultantId: string | undefined,
  pollMs: number | undefined,
  escopo: VacancyScope,
) {
  const consultor = consultantId ?? null;
  const query = useQuery({
    queryKey: ["admin", "vacancies", consultor, escopo],
    // A janela é calculada a cada pedido: a TV vira a meia-noite sem redesenhar a página.
    // O sinal cancela o pedido do recorte que ninguém mais olha (a busca que continuou a ser digitada).
    queryFn: ({ signal }) => getAdminVacancyWindow(janelaDoEscopo(escopo), consultantId, signal),
    staleTime: 30000,
    refetchInterval: pollMs ?? false,
    // A TV não tem foco de janela; sem isto o refetch pararia quando o
    // navegador considerasse a aba em segundo plano.
    refetchIntervalInBackground: Boolean(pollMs),
    // Trocar de período ou buscar não apaga a tela (nem o campo em que se digita). Entre
    // consultores, sim: as vagas de um não podem aparecer com o nome do outro.
    placeholderData: (anterior, queryAnterior) =>
      queryAnterior?.queryKey[2] === consultor ? anterior : undefined,
  });
  return {
    data: query.data?.items,
    /** Vagas que existem com o mesmo filtro, mas fora das datas pedidas. */
    foraDoPeriodo: query.data?.outside ?? 0,
    /** As vagas na tela ainda são as do recorte anterior. */
    trocandoRecorte: query.isPlaceholderData,
    isLoading: query.isLoading,
    isError: query.isError,
    isFetching: query.isFetching,
    refetch: query.refetch,
  };
}
