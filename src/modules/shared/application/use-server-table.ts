"use client";

/**
 * Uma lista do Admin ligada ao banco: páginas por cursor, filtros e ordem no endereço, busca no
 * servidor. Quem usa precisa de `<Suspense>` em volta (`useSearchParams`) e de UMA tabela ligada ao
 * endereço por página (as outras com `syncUrl: false`).
 */
import { keepPreviousData, useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import type { AdminListPage, AdminListTotal } from "../domain/server-list";
import type { ListFailureKind } from "../domain/server-list-texts";
import { onSearchHandOff, peekSearch, takeSearch } from "./search-handoff";

export type { ListFailureKind };

export interface UseServerTableOptions<Row, Filters extends Record<string, string | undefined>> {
  /** Prefixo da memória. O que vier de fora da tabela (período, módulo) entra aqui e no fetchPage. */
  key: readonly unknown[];
  fetchPage: (
    p: { cursor?: string; limit: number; q?: string; sort?: string } & Filters,
    signal: AbortSignal,
  ) => Promise<AdminListPage<Row>>;
  rowId: (row: Row) => string;
  filterKeys: readonly (keyof Filters & string)[];
  defaultSort?: string;
  search?: boolean;
  /**
   * Valores aceitos por filtro (lista, ou uma conferência para data e afins). Fora disso, o valor do
   * endereço é ignorado e entra em droppedFilters.
   */
  filterValues?: Partial<Record<keyof Filters & string, readonly string[] | ((value: string) => boolean)>>;
  /** Ordens aceitas. Mesmo cuidado. */
  sortValues?: readonly string[];
  /** De onde ler a busca inicial. Padrão "q"; Usuários usa "busca". */
  initialSearchParam?: string;
  /** Padrão { letters: 3, digits: 4 }. */
  minSearch?: { letters: number; digits: number };
  /** Padrão 50. */
  limit?: number;
  /** Padrão true. false = filtros só na memória da tela (lista dentro de diálogo). */
  syncUrl?: boolean;
  enabled?: boolean;
  /** Padrão true. false = não guarda as linhas: abrir a lista de novo lê o banco (listas de dinheiro). */
  remember?: boolean;
}

export interface ServerTable<Row> {
  rows: Row[];
  total: AdminListTotal | null;
  /** Hora em que a PRIMEIRA página chegou (não anda com "Carregar mais"). */
  countedAt: number;
  filters: Record<string, string>;
  setFilter(key: string, value: string | undefined): void;
  /** Vários de uma vez: um endereço, uma busca. */
  setFilters(patch: Record<string, string | undefined>): void;
  /** Limpa busca e filtros. Mantém a ordem, a não ser que a API tenha recusado o pedido (400). */
  clearFilters(): void;
  search: {
    value: string;
    onChange(value: string): void;
    tooShort: boolean;
    /** O tipo da busca que está valendo; null = sem busca. */
    applied: { term: string; kind: "letters" | "digits" } | null;
    min: { letters: number; digits: number };
  };
  /** Enter: não espera os 400 ms. */
  submitSearch(): void;
  sort: string | undefined;
  setSort(sort: string): void;
  loadMore(): void;
  hasMore: boolean;
  isLoading: boolean;
  isLoadingMore: boolean;
  isFetching: boolean;
  /** Mostrando linhas do filtro anterior. */
  isFiltering: boolean;
  /** Há busca válida ou filtro aplicado. */
  isActive: boolean;
  error: "first" | "more" | null;
  /** A releitura (Atualizar, depois de uma ação) falhou e as linhas são as de antes. */
  refreshFailed: boolean;
  failure: { kind: ListFailureKind; status?: number; code?: string } | null;
  retry(): void;
  /** "first" = volta à 1ª página. "keep" = relê o que está aberto (depois de uma ação). */
  refresh(mode?: "first" | "keep"): Promise<void>;
  /** O cursor deixou de valer e a lista voltou ao começo. */
  restarted: boolean;
  droppedFilters: string[];
  dismissDropped(): void;
}

const SEARCH_DELAY_MS = 400;
const SEARCH_MAX_LENGTH = 80;
const MEMORY_MS = 5 * 60 * 1000;
const SEGMENT = "server-table";

/**
 * A classificação da API (`parseAdminSearch`): só números depois de tirar a pontuação de telefone; o
 * resto é texto, e o mínimo dele conta letras E números (o começo de um código tem de buscar).
 */
export function classifySearch(raw: string, min: { letters: number; digits: number }) {
  const term = raw.trim();
  const digits = term.replace(/[\s()\-.+]/g, "");
  if (/^\d+$/.test(digits)) return digits.length >= min.digits ? { term, kind: "digits" as const } : null;
  const characters = term.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
  return characters >= min.letters ? { term, kind: "letters" as const } : null;
}

function failureKind(status: number | null): ListFailureKind {
  if (status === 403) return "forbidden";
  if (status === 404) return "missing";
  if (status === 429) return "busy";
  if (status !== null && status >= 400 && status < 500) return "invalid";
  return "network";
}

type Loaded<Row> = { page: AdminListPage<Row>; at: number };

const firstPageOnly = <Row,>(data: InfiniteData<Loaded<Row>, string | null> | undefined) =>
  data && { pages: data.pages.slice(0, 1), pageParams: data.pageParams.slice(0, 1) };

export function useServerTable<Row, Filters extends Record<string, string | undefined>>(
  options: UseServerTableOptions<Row, Filters>,
): ServerTable<Row> {
  const {
    key,
    fetchPage,
    rowId,
    filterKeys,
    defaultSort,
    filterValues,
    sortValues,
    initialSearchParam = "q",
    minSearch = { letters: 3, digits: 4 },
    limit = 50,
    syncUrl = true,
    enabled = true,
    remember = true,
  } = options;
  const searchable = !!options.search;

  const router = useRouter();
  const pathname = usePathname();
  const urlQuery = useSearchParams().toString();
  const client = useQueryClient();

  const readUrl = (query: string) => {
    const params = new URLSearchParams(query);
    const filters: Record<string, string> = {};
    const dropped: string[] = [];
    for (const name of filterKeys) {
      const value = params.get(name);
      if (!value) continue;
      const accepted = filterValues?.[name];
      const refused = typeof accepted === "function" ? !accepted(value) : !!accepted && !accepted.includes(value);
      if (refused) dropped.push(name);
      else filters[name] = value;
    }
    let sort = params.get("sort") ?? undefined;
    if (sort && sortValues && !sortValues.includes(sort)) {
      dropped.push("sort");
      sort = undefined;
    }
    const q = searchable ? params.get(initialSearchParam)?.slice(0, SEARCH_MAX_LENGTH) : undefined;
    return { filters, sort, q, dropped };
  };

  // Telefone, documento e e-mail não vêm no endereço: ver `search-handoff.ts`.
  const receivesSearch = searchable && syncUrl;
  const [initial] = useState(() => {
    const fromUrl = readUrl(syncUrl ? urlQuery : "");
    const handed = receivesSearch ? peekSearch(pathname)?.slice(0, SEARCH_MAX_LENGTH) : undefined;
    return { ...fromUrl, q: fromUrl.q ?? handed };
  });
  const [state, setState] = useState(() => ({
    filters: initial.filters,
    sort: initial.sort,
    input: initial.q ?? "",
    applied: initial.q ?? "",
  }));
  const [dropped, setDropped] = useState<string[]>(initial.dropped);
  const [restarted, setRestarted] = useState(false);

  // O endereço que a tela já pediu (o do Next chega depois): o que não for nosso veio de um link.
  const latestQuery = useRef(urlQuery);
  const pendingQueries = useRef<string[]>([]);

  const writeUrl = (change: (params: URLSearchParams) => void) => {
    if (!syncUrl) return;
    const params = new URLSearchParams(latestQuery.current);
    change(params);
    const next = params.toString();
    if (next === latestQuery.current) return;
    latestQuery.current = next;
    pendingQueries.current.push(next);
    router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
  };

  useEffect(() => {
    if (!syncUrl) return;
    const ours = pendingQueries.current.indexOf(urlQuery);
    if (ours >= 0) {
      pendingQueries.current.splice(0, ours + 1);
      return;
    }
    if (urlQuery === latestQuery.current) return;
    latestQuery.current = urlQuery;
    pendingQueries.current = [];
    const next = readUrl(urlQuery);
    setState((s) => ({
      filters: next.filters,
      sort: next.sort,
      input: next.q ?? s.input,
      applied: next.q ?? s.applied,
    }));
    if (next.dropped.length) setDropped(next.dropped);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só o endereço dispara a releitura
  }, [urlQuery, syncUrl]);

  useEffect(() => {
    if (!receivesSearch) return;
    // A que estava à espera já entrou no estado inicial.
    takeSearch(pathname);
    return onSearchHandOff(() => {
      const term = takeSearch(pathname)?.slice(0, SEARCH_MAX_LENGTH);
      // O link não traz filtro nem ordem: solta os daqui já, sem esperar o endereço mudar.
      if (term !== undefined) setState({ filters: {}, sort: undefined, input: term, applied: term });
    });
  }, [receivesSearch, pathname]);

  // Valor que não existe sai também do endereço (o aviso fica na tela).
  useEffect(() => {
    if (dropped.length === 0) return;
    writeUrl((params) => dropped.forEach((name) => params.delete(name)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dropped]);

  useEffect(() => {
    if (state.input === state.applied) return;
    const timer = setTimeout(() => setState((s) => ({ ...s, applied: s.input })), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [state.input, state.applied]);

  const { filters } = state;
  const applied = searchable ? classifySearch(state.applied, minSearch) : null;
  const q = applied?.term;
  const sort = state.sort ?? defaultSort;
  const queryKey = [...key, SEGMENT, { filters, q: q ?? null, sort: sort ?? null, limit }];
  const keyHash = JSON.stringify(queryKey);

  const query = useInfiniteQuery({
    queryKey,
    queryFn: async ({ pageParam, signal }): Promise<Loaded<Row>> => {
      const params = {
        ...filters,
        limit,
        ...(q ? { q } : {}),
        ...(sort ? { sort } : {}),
        ...(pageParam ? { cursor: pageParam } : {}),
      } as unknown as Parameters<typeof fetchPage>[0];
      return { page: await fetchPage(params, signal), at: Date.now() };
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.page.page.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    staleTime: MEMORY_MS,
    gcTime: remember ? MEMORY_MS : 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    enabled,
  });

  // Saiu de um filtro: a memória dele fica só com a 1ª página. Espera o novo chegar, porque até lá
  // são as linhas do anterior que estão na tela.
  const shownKey = useRef({ hash: keyHash, key: queryKey as readonly unknown[] });
  useEffect(() => {
    if (query.isPlaceholderData || shownKey.current.hash === keyHash) return;
    const previous = shownKey.current.key;
    shownKey.current = { hash: keyHash, key: queryKey };
    const updatedAt = client.getQueryState(previous)?.dataUpdatedAt;
    client.setQueryData<InfiniteData<Loaded<Row>, string | null>>(previous, firstPageOnly, { updatedAt });
  });

  const rows = useMemo(() => {
    const seen = new Set<string>();
    const all: Row[] = [];
    for (const loaded of query.data?.pages ?? []) {
      for (const row of loaded.page.data) {
        const id = rowId(row);
        if (seen.has(id)) continue;
        seen.add(id);
        all.push(row);
      }
    }
    return all;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rowId muda a cada render nas telas
  }, [query.data]);

  // O que estava aberto antes de "Atualizar" cortar para a 1ª página, para devolver se falhar.
  const beforeRefresh = useRef<{ hash: string; data: InfiniteData<Loaded<Row>, string | null>; at: number } | null>(null);
  // Falha já desfeita: o aviso vale enquanto as linhas devolvidas forem as da tela.
  const [restored, setRestored] = useState<{ hash: string; at: number } | null>(null);

  const reload = async (mode: "first" | "keep", restoreOnError: boolean) => {
    setRestored(null);
    if (mode === "first") {
      const held = client.getQueryState<InfiniteData<Loaded<Row>, string | null>>(queryKey);
      // Segundo toque com o primeiro em andamento: vale o que foi guardado antes dele.
      if (restoreOnError && beforeRefresh.current?.hash !== keyHash && held?.data) {
        beforeRefresh.current = { hash: keyHash, data: held.data, at: held.dataUpdatedAt };
      }
      client.setQueryData<InfiniteData<Loaded<Row>, string | null>>(queryKey, firstPageOnly);
    }
    // As outras combinações de filtro guardadas ficaram velhas.
    client.removeQueries({ queryKey: [...key, SEGMENT], type: "inactive" });
    await query.refetch();
    const state = client.getQueryState(queryKey);
    const before = beforeRefresh.current;
    if (before?.hash !== keyHash || state?.fetchStatus === "fetching") return;
    beforeRefresh.current = null;
    if (state?.status !== "error") return;
    client.setQueryData(queryKey, before.data, { updatedAt: before.at });
    setRestored({ hash: keyHash, at: before.at });
  };
  const refresh = (mode: "first" | "keep" = "first") => reload(mode, true);

  const apiError = query.error ? apiErrorOf(query.error) : null;
  const restartedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!query.isFetchNextPageError || apiError?.code !== "INVALID_CURSOR") return;
    if (restartedFor.current === keyHash) return;
    restartedFor.current = keyHash;
    setRestarted(true);
    void reload("first", false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.isFetchNextPageError, apiError?.code, keyHash]);

  const setFilters = useCallback(
    (patch: Record<string, string | undefined>) => {
      const apply = (current: Record<string, string>) => {
        const next = { ...current };
        for (const [name, value] of Object.entries(patch)) {
          if (value) next[name] = value;
          else delete next[name];
        }
        return next;
      };
      setRestarted(false);
      setState((s) => ({ ...s, filters: apply(s.filters) }));
      writeUrl((params) => {
        for (const [name, value] of Object.entries(patch)) {
          if (value) params.set(name, value);
          else params.delete(name);
        }
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [syncUrl, pathname, router],
  );

  return {
    rows,
    total: query.data?.pages[0]?.page.total ?? null,
    countedAt: query.data?.pages[0]?.at ?? 0,
    filters,
    setFilter: (name, value) => setFilters({ [name]: value }),
    setFilters,
    clearFilters: () => {
      // Pedido recusado: a ordem pode ser a culpada (link antigo), e sem tirá-la o erro se repete.
      const dropSort = !!apiError && failureKind(apiError.status) === "invalid";
      setRestarted(false);
      setState((s) => ({ ...s, filters: {}, input: "", applied: "", sort: dropSort ? undefined : s.sort }));
      writeUrl((params) =>
        [...filterKeys, initialSearchParam, ...(dropSort ? ["sort"] : [])].forEach((name) => params.delete(name)),
      );
    },
    search: {
      value: state.input,
      onChange: (value) => {
        setState((s) => ({ ...s, input: value.slice(0, SEARCH_MAX_LENGTH) }));
        writeUrl((params) => params.delete(initialSearchParam));
      },
      tooShort: state.input.trim() !== "" && !classifySearch(state.input, minSearch),
      applied,
      min: minSearch,
    },
    submitSearch: () => setState((s) => ({ ...s, applied: s.input })),
    sort,
    setSort: (value) => {
      setRestarted(false);
      setState((s) => ({ ...s, sort: value || undefined }));
      writeUrl((params) => {
        if (!value || value === defaultSort) params.delete("sort");
        else params.set("sort", value);
      });
    },
    loadMore: () => {
      if (!query.hasNextPage || query.isFetching || query.isPlaceholderData) return;
      void query.fetchNextPage();
    },
    hasMore: query.hasNextPage,
    isLoading: query.isPending,
    isLoadingMore: query.isFetchingNextPage,
    isFetching: query.isFetching,
    isFiltering: query.isPlaceholderData && query.isFetching,
    isActive: !!q || Object.keys(filters).length > 0,
    error: query.isError && !query.data ? "first" : query.isFetchNextPageError ? "more" : null,
    refreshFailed: query.isRefetchError || (restored?.hash === keyHash && restored.at === query.dataUpdatedAt),
    failure: apiError
      ? {
          kind: failureKind(apiError.status),
          status: apiError.status ?? undefined,
          code: apiError.code ?? undefined,
        }
      : null,
    retry: () => {
      void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch());
    },
    refresh,
    restarted,
    droppedFilters: dropped,
    dismissDropped: () => setDropped([]),
  };
}
