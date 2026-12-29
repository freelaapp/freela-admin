"use client";

/**
 * Filas de caso em páginas (contrato das listas, 2.8 e 5.7): a rota de hoje com `paged`/`cursor`.
 * A tela continua desenhando os próprios cartões; isto junta as páginas sem repetir, guarda o total
 * da primeira e cuida do "Carregar mais". API antiga (sem `page`) = uma página só.
 */
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";

import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import type { QueuePageEnvelope } from "../domain/server-list";

export function useQueuePages<Row, Page extends QueuePageEnvelope>(options: {
  queryKey: readonly unknown[];
  fetchPage: (cursor: string | undefined) => Promise<Page>;
  rowsOf: (page: Page) => Row[];
  rowId: (row: Row) => string;
  enabled?: boolean;
  staleTime?: number;
  retry?: number;
  /**
   * Releitura sozinha, por página aberta: a consulta em páginas refaz todas elas, uma requisição
   * cada. Com N páginas o intervalo vira N vezes este, e a média continua um pedido por intervalo.
   */
  refetchInterval?: number;
}) {
  const { queryKey, fetchPage, rowsOf, rowId, refetchInterval, ...rest } = options;
  const client = useQueryClient();
  const query = useInfiniteQuery({
    queryKey,
    queryFn: async ({ pageParam }) => ({ body: await fetchPage(pageParam), at: Date.now() }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.body.page?.nextCursor ?? undefined,
    refetchInterval:
      refetchInterval && ((q) => refetchInterval * Math.max(1, q.state.data?.pages.length ?? 1)),
    ...rest,
  });

  const rows = useMemo(() => {
    const seen = new Map<string, Row>();
    for (const loaded of query.data?.pages ?? []) {
      for (const row of rowsOf(loaded.body)) if (!seen.has(rowId(row))) seen.set(rowId(row), row);
    }
    return [...seen.values()];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as funções mudam a cada render
  }, [query.data]);

  // Depois de "Carregar mais", o foco vai para a primeira linha nova (`data-row-id`).
  const listRef = useRef<HTMLDivElement>(null);
  // De que linha partiu e de que lista era: trocar de aba ou filtro cancela o foco.
  const pending = useRef<{ from: number; list: string } | null>(null);
  const listKey = JSON.stringify(queryKey);
  useEffect(() => {
    const wait = pending.current;
    if (!wait) return;
    if (wait.list !== listKey) pending.current = null;
    else if (rows.length > wait.from) {
      pending.current = null;
      listRef.current?.querySelectorAll<HTMLElement>("[data-row-id]")[wait.from]?.focus({ preventScroll: true });
    }
  }, [rows.length, listKey]);

  const first = query.data?.pages[0];

  return {
    listRef,
    rows,
    /** A primeira página inteira: os dados que valem para a fila toda (modo, totais). */
    first: first?.body,
    total: first?.body.total ?? null,
    countedAt: first?.at ?? null,
    /** `false` = API antiga: veio tudo de uma vez, com o teto dela. */
    paged: !!first?.body.page,
    hasMore: query.hasNextPage,
    loadMore: () => {
      if (query.isFetchingNextPage) return;
      pending.current = { from: rows.length, list: listKey };
      // Cursor que deixou de valer: repetir daria o mesmo erro; volta ao começo.
      if (query.isFetchNextPageError && apiErrorOf(query.error).code === "INVALID_CURSOR") {
        void client.resetQueries({ queryKey });
      } else void query.fetchNextPage();
    },
    isLoading: query.isLoading,
    isLoadingMore: query.isFetchingNextPage,
    isFetching: query.isFetching,
    /** Falhou a primeira leitura ou a releitura (o "Carregar mais" é `moreFailed`). */
    isError: query.isError && !query.isFetchNextPageError,
    moreFailed: query.isFetchNextPageError,
    error: query.error,
    refetch: () => void query.refetch(),
  };
}
