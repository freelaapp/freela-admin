"use client";

/** O seletor de empresa: busca na API, em um ou nos dois produtos, e o nome a partir do código. */
import { keepPreviousData, useQueries, type UseQueryResult } from "@tanstack/react-query";

import {
  getContractorOptions,
  type ContractorOption,
  type ContractorOptions,
  type ContractorProduct,
} from "../infrastructure/admin-lists-api";
import { apiErrorOf } from "../infrastructure/api-error";

export type ContractorSource = "br" | "both";
export interface PickedContractor extends ContractorOption {
  products: ContractorProduct[];
}

/** Quantas opções a lista mostra. */
const PAGE = 20;
/** Teto de `ids` por pedido da API. */
const IDS_BATCH = 50;
const KEY = ["admin", "contractor-options"] as const;

export const contractorName = (c: ContractorOption) => c.name || "Empresa sem nome";
export const contractorLabel = (c: ContractorOption) =>
  `${contractorName(c)}${c.city ? ` · ${c.city}${c.uf ? `/${c.uf}` : ""}` : ""}`;

const productsOf = (source: ContractorSource): ContractorProduct[] => (source === "both" ? ["br", "casa"] : ["br"]);

/** A mesma conta nos dois produtos vira uma opção só. */
function merge(lists: { product: ContractorProduct; rows: ContractorOption[] }[]): PickedContractor[] {
  const byAccount = new Map<string, PickedContractor>();
  for (const { product, rows } of lists) {
    for (const row of rows) {
      const known = byAccount.get(row.userId);
      if (known) known.products.push(product);
      else byAccount.set(row.userId, { ...row, products: [product] });
    }
  }
  const all = [...byAccount.values()];
  return lists.length > 1 ? all.sort((a, b) => contractorName(a).localeCompare(contractorName(b), "pt-BR")) : all;
}

/** As opções para o texto digitado. `enabled` = lista aberta. */
export function useContractorSearch(q: string, source: ContractorSource, enabled: boolean) {
  const products = productsOf(source);
  const results: UseQueryResult<ContractorOptions>[] = useQueries({
    queries: products.map((product) => ({
      queryKey: [...KEY, product, "search", q],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getContractorOptions(product, { ...(q ? { q } : {}), limit: PAGE }, signal),
      enabled,
      staleTime: 30_000,
      retry: false,
      placeholderData: keepPreviousData,
    })),
  });
  const failed = results.map((r, i) => (r.isError ? products[i] : null)).filter((p) => p !== null);
  return {
    options: merge(results.flatMap((r, i) => (r.data ? [{ product: products[i], rows: r.data.data }] : []))),
    hasMore: results.some((r) => r.data?.hasMore),
    /** Ninguém respondeu ainda, ou as linhas na tela são do texto anterior. */
    isSearching: results.some((r) => r.isFetching),
    /** Produtos que falharam. */
    failed,
    error: failed.length === products.length ? apiErrorOf(results[0].error) : null,
    retry: () => results.forEach((r) => void (r.isError && r.refetch())),
  };
}

/**
 * Nome para mostrar a partir do código (`contractors.id` ou `users.id`), em pedidos de 50.
 */
export function useContractorNames(ids: readonly string[], source: ContractorSource = "br") {
  const wanted = [...new Set(ids.filter(Boolean))].sort();
  const batches: string[][] = [];
  for (let i = 0; i < wanted.length; i += IDS_BATCH) batches.push(wanted.slice(i, i + IDS_BATCH));
  const requests = productsOf(source).flatMap((product) => batches.map((batch) => ({ product, batch })));
  const results: UseQueryResult<ContractorOptions>[] = useQueries({
    queries: requests.map(({ product, batch }) => ({
      queryKey: [...KEY, product, "ids", batch],
      queryFn: ({ signal }: { signal: AbortSignal }) => getContractorOptions(product, { ids: batch }, signal),
      staleTime: 5 * 60_000,
      retry: false,
    })),
  });
  const byId = new Map<string, ContractorOption>();
  for (const result of results) {
    for (const row of result.data?.data ?? []) {
      // Os produtos vêm na ordem: vale o do Bares.
      if (!byId.has(row.userId)) byId.set(row.userId, row);
      if (!byId.has(row.id)) byId.set(row.id, row);
    }
  }
  const optionOf = (id: string) => byId.get(id) ?? null;
  return {
    optionOf,
    nameOf: (id: string) => {
      const found = optionOf(id);
      return found ? contractorName(found) : null;
    },
    /** Nome · cidade/UF, ou a frase que explica por que não há nome. Nunca o código cru. */
    labelOf: (id: string) => {
      const found = optionOf(id);
      if (found) return contractorLabel(found);
      if (results.some((r) => r.isPending)) return "Carregando empresa…";
      const errors = results.filter((r) => r.isError);
      // Sem a área de empresas não é falha: tentar de novo não resolve.
      if (errors.length > 0 && errors.every((r) => apiErrorOf(r.error).status === 403)) {
        return "Seu acesso não mostra o nome da empresa";
      }
      if (errors.length > 0) return "Não conseguimos buscar o nome da empresa";
      return "Empresa não encontrada (pode ter sido excluída)";
    },
    isLoading: results.some((r) => r.isPending),
    failed: results.some((r) => r.isError),
  };
}
