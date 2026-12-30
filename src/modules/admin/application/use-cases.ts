"use client";

import { useEffect } from "react";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type Query,
  type QueryClient,
} from "@tanstack/react-query";

import { apiErrorOf } from "../infrastructure/api-error";
import {
  addCaseNote,
  assumeCase,
  getCase,
  getCaseCounts,
  listCases,
  registerCaseContact,
  type CaseContactBody,
  type CaseDetail,
  type CaseFilters,
  type CaseGroup,
  type CaseListItem,
  type CaseListPage,
  type CaseTopic,
} from "../infrastructure/cases-api";
import {
  belongsToList,
  caseProblemOf,
  caseRefetchMs,
  isCasesUnavailable,
  type CaseProblem,
} from "./cases-presentation";

export const CASE_COUNTS_KEY = ["admin", "cases", "counts"] as const;
export const CASE_LIST_KEY = ["admin", "cases", "list"] as const;
export const CASE_DETAIL_KEY = ["admin", "cases", "detail"] as const;

/**
 * Só o contador repete: a cada 60 s, parado com a aba escondida e relido ao voltar. Com a Central
 * desligada (404), para de vez.
 */
const COUNTS_RHYTHM = {
  retry: 0,
  retryOnMount: false,
  staleTime: 30_000,
  refetchInterval: (query: Query<Awaited<ReturnType<typeof getCaseCounts>>>) =>
    isCasesUnavailable(query.state.error) ? false : (60_000 as const),
  refetchIntervalInBackground: false,
  refetchOnWindowFocus: (query: Query<Awaited<ReturnType<typeof getCaseCounts>>>) =>
    !isCasesUnavailable(query.state.error),
};

/** O número do menu e do atalho do topo: uma chave só, um pedido. */
export function useCaseCounts(enabled: boolean) {
  return useQuery({
    ...COUNTS_RHYTHM,
    queryKey: CASE_COUNTS_KEY,
    queryFn: ({ signal }) => getCaseCounts({}, signal),
    enabled,
  });
}

/**
 * Os números da lista, com os "casos novos" desde a leitura que está na tela. Com `/casos` aberto
 * são duas leituras por minuto (esta e a do menu): a chave leva `since`, o assunto e a pergunta, que
 * o menu não tem. Aceito de propósito.
 */
export function useCaseListCounts(
  since: string | null,
  group: CaseGroup | null,
  enabled: boolean,
  topic?: CaseTopic | null,
) {
  return useQuery({
    ...COUNTS_RHYTHM,
    queryKey: [...CASE_COUNTS_KEY, { group, topic, since }],
    queryFn: ({ signal }) => getCaseCounts({ since, group, topic }, signal),
    enabled,
    placeholderData: keepPreviousData,
  });
}

/**
 * A lista. **Não recarrega sozinha**: só com "Atualizar", "Mostrar" ou filtro novo. `gcTime: 0` faz
 * o filtro a que se volta ser lido de novo, em vez de mostrar a leitura velha.
 */
export function useCaseList(filters: CaseFilters, q: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: [...CASE_LIST_KEY, q ? { q } : filters],
    queryFn: ({ pageParam, signal }) => listCases({ filters, q, cursor: pageParam }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.nextCursor ?? undefined,
    enabled,
    retry: 0,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    placeholderData: keepPreviousData,
  });

  // Cursor recusado: relê do começo, sem erro na tela.
  const badCursor = apiErrorOf(query.error).code === "INVALID_CURSOR";
  useEffect(() => {
    if (badCursor) void queryClient.resetQueries({ queryKey: CASE_LIST_KEY });
  }, [badCursor, queryClient]);

  return query;
}

/**
 * O caso aberto. Relê ao abrir, ao voltar para a aba (a pessoa decide na tela de hoje e volta) e de
 * minuto em minuto enquanto não fecha.
 */
export function useCase(id: string, enabled: boolean) {
  return useQuery({
    queryKey: [...CASE_DETAIL_KEY, id],
    queryFn: ({ signal }) => getCase(id, signal),
    enabled,
    retry: 0,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchIntervalInBackground: false,
    refetchInterval: (query) => caseRefetchMs(query.state.data, query.state.error),
  });
}

/** Troca (ou tira) só a linha deste caso nas páginas já carregadas: a lista não recarrega. */
function patchLists(queryClient: QueryClient, item: CaseListItem) {
  const lists = queryClient.getQueriesData<InfiniteData<CaseListPage>>({ queryKey: CASE_LIST_KEY });
  for (const [key, data] of lists) {
    const before = data?.pages.flatMap((p) => p.items).find((i) => i.id === item.id);
    if (!data || !before) continue;
    const scope = key[CASE_LIST_KEY.length] as CaseFilters | { q: string };
    // Na busca a situação não filtra: a linha fica.
    const stays = "q" in scope || belongsToList(item, scope, before);
    queryClient.setQueryData<InfiniteData<CaseListPage>>(key, {
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        meta: stays ? page.meta : { ...page.meta, total: Math.max(0, page.meta.total - 1) },
        items: stays
          ? page.items.map((i) => (i.id === item.id ? item : i))
          : page.items.filter((i) => i.id !== item.id),
      })),
    });
  }
}

/** A resposta de uma gravação vira o caso da tela e a linha das listas. */
export async function showSavedCase(queryClient: QueryClient, id: string, detail: CaseDetail) {
  const queryKey = [...CASE_DETAIL_KEY, id];
  // Uma releitura em andamento traria o caso de antes da gravação.
  await queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData(queryKey, detail);
  // A linha da lista não guarda telefone.
  const item: CaseListItem & { contacts?: unknown } = { ...detail.case };
  delete item.contacts;
  patchLists(queryClient, item);
}

/**
 * As telas Suspensões e Ocorrências guardam por alguns minutos o que já leram: depois de decidir, a
 * lista de lá é lida de novo. As mesmas chaves de `use-suspensions` e `use-occurrences`.
 */
export function refreshPenaltyScreens(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ["admin", "suspensions"] });
  void queryClient.invalidateQueries({ queryKey: ["admin", "occurrences"] });
}

/**
 * Pegar, contato e nota. Sem `useMutation` de propósito: ele segura o pedido sem internet e manda
 * depois, e contato é linha na história. Aqui: sem internet nada sai, e nada se repete sozinho.
 * Devolve `null` quando valeu, ou o problema a escrever.
 */
export function useCaseWrites(id: string) {
  const queryClient = useQueryClient();
  const queryKey = [...CASE_DETAIL_KEY, id];
  const reload = () => queryClient.invalidateQueries({ queryKey });

  const run = async (send: () => Promise<CaseDetail | null>): Promise<CaseProblem | null> => {
    if (!navigator.onLine) return caseProblemOf(null, false);
    let detail: CaseDetail | null;
    try {
      detail = await send();
    } catch (err) {
      const problem = caseProblemOf(err, true);
      if (problem.code === "CASE_ALREADY_ASSUMED" || problem.code === "CASE_NOT_FOUND") {
        void reload();
      }
      return problem;
    }
    if (detail) await showSavedCase(queryClient, id, detail);
    else void reload();
    void queryClient.invalidateQueries({ queryKey: CASE_COUNTS_KEY });
    return null;
  };

  return {
    reload: () => void reload(),
    assume: (takeOver: boolean) => run(() => assumeCase(id, takeOver)),
    contact: (body: CaseContactBody) => run(() => registerCaseContact(id, body)),
    note: (text: string) => run(() => addCaseNote(id, text)),
  };
}

/**
 * A linha deste caso na lista que já está carregada, com a vizinha (a seguinte; na última, a
 * anterior). `null` = o caso não está em nenhuma.
 */
export function useListedCase(
  id: string,
): { item: CaseListItem; next: CaseListItem | null } | null {
  const queryClient = useQueryClient();
  const lists = queryClient.getQueriesData<InfiniteData<CaseListPage>>({ queryKey: CASE_LIST_KEY });
  for (const [, data] of lists) {
    const items = data?.pages.flatMap((p) => p.items) ?? [];
    const at = items.findIndex((i) => i.id === id);
    if (at >= 0) return { item: items[at], next: items[at + 1] ?? items[at - 1] ?? null };
  }
  return null;
}
