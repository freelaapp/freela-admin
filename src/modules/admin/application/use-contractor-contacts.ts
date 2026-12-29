"use client";

/** Contato e cobrança só das empresas que estão na tela, em pedidos de até 100. */
import { useQueries, useQueryClient, type UseQueryResult } from "@tanstack/react-query";

import { CONTACTS_BATCH, getContractorContacts, type ContractorContact } from "../infrastructure/admin-lists-api";

// Sob "contractors": salvar uma empresa também recarrega o contato dela.
const KEY = ["admin", "contractors", "contacts"] as const;

export function useContractorContacts(ids: readonly (string | null | undefined)[]) {
  const client = useQueryClient();
  const wanted = [...new Set(ids.filter((id): id is string => !!id))].sort();
  const batches: string[][] = [];
  for (let i = 0; i < wanted.length; i += CONTACTS_BATCH) batches.push(wanted.slice(i, i + CONTACTS_BATCH));
  const results: UseQueryResult<ContractorContact[]>[] = useQueries({
    queries: batches.map((batch) => ({
      queryKey: [...KEY, batch],
      queryFn: () => getContractorContacts(batch),
      staleTime: 30_000,
      retry: false,
    })),
  });
  // Uma empresa nova na tela muda as partes: o que já tinha vindo segue valendo até a resposta.
  const before = client.getQueriesData<ContractorContact[]>({ queryKey: KEY }).flatMap(([, data]) => data ?? []);
  const byId = new Map([...before, ...results.flatMap((r) => r.data ?? [])].map((c) => [c.id, c]));
  return {
    contactOf: (id: string | null | undefined) => (id ? byId.get(id) : undefined),
    isLoading: results.some((r) => r.isLoading),
    isError: results.some((r) => r.isError),
    retry: () => results.forEach((r) => void (r.isError && r.refetch())),
  };
}
