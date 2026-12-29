"use client";

/** Contato e cobrança só das empresas que estão na tela, em pedidos de até 100. */
import { useQueries, type UseQueryResult } from "@tanstack/react-query";

import { CONTACTS_BATCH, getContractorContacts, type ContractorContact } from "../infrastructure/admin-lists-api";

export function useContractorContacts(ids: readonly (string | null | undefined)[]) {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))].sort();
  const batches: string[][] = [];
  for (let i = 0; i < wanted.length; i += CONTACTS_BATCH) batches.push(wanted.slice(i, i + CONTACTS_BATCH));
  const results: UseQueryResult<ContractorContact[]>[] = useQueries({
    queries: batches.map((batch) => ({
      // Sob "contractors": salvar uma empresa também recarrega o contato dela.
      queryKey: ["admin", "contractors", "contacts", batch],
      queryFn: () => getContractorContacts(batch),
      staleTime: 30_000,
      retry: false,
    })),
  });
  const byId = new Map(results.flatMap((r) => r.data ?? []).map((c) => [c.id, c]));
  return {
    contactOf: (id: string | null | undefined) => (id ? byId.get(id) : undefined),
    isLoading: results.some((r) => r.isLoading),
    isError: results.some((r) => r.isError),
  };
}
