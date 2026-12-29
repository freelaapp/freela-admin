"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getAdminContractors,
  updateAdminContractor,
  type UpdateAdminContractorPayload,
} from "../infrastructure/admin-api";
import { useServerTable } from "@/modules/shared/application/use-server-table";
import {
  getAdminContractor,
  getContractorCounters,
  getContractorsPage,
  type ContractorRow,
} from "../infrastructure/admin-lists-api";

/** `enabled = false` não consulta (ex.: Relatórios só pede no relatório que usa a lista). */
export function useAdminContractors(enabled: boolean = true) {
  return useQuery({
    queryKey: ["admin", "contractors"],
    queryFn: getAdminContractors,
    staleTime: 30000,
    enabled,
  });
}

type ContractorFilters = { uf: string | undefined; termsPending: string | undefined };

// Sob "contractors", como o detalhe: salvar, cobrança, endereço e vaga nova relêem tudo.
const LIST_KEY = ["admin", "contractors", "list"] as const;
const COUNTERS_KEY = ["admin", "contractors", "counters"] as const;

export const CONTRACTOR_SORTS = ["createdAt", "-createdAt", "name", "-name"] as const;

/** Empresas, uma página por vez, direto do banco. */
export function useContractorsPage() {
  return useServerTable<ContractorRow, ContractorFilters>({
    key: LIST_KEY,
    fetchPage: getContractorsPage,
    rowId: (row) => row.id,
    filterKeys: ["uf", "termsPending"],
    filterValues: { uf: (value) => /^[A-Z]{2}$/.test(value), termsPending: ["true"] },
    defaultSort: "-createdAt",
    sortValues: CONTRACTOR_SORTS,
    search: true,
  });
}

/** Total, quem não aceitou os termos e empresas por estado: sempre da base inteira. */
export function useContractorCounters() {
  return useQuery({
    queryKey: COUNTERS_KEY,
    queryFn: ({ signal }) => getContractorCounters(signal),
    staleTime: 5 * 60 * 1000,
  });
}

export function useRefreshContractorCounters() {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: COUNTERS_KEY });
}

/** Uma empresa inteira, para ver ou editar. Sem memória: o formulário abre com o que está no banco. */
export function useAdminContractor(id: string) {
  return useQuery({
    queryKey: ["admin", "contractors", "detail", id],
    queryFn: () => getAdminContractor(id),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export function useAdminUpdateContractor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: UpdateAdminContractorPayload;
    }) => updateAdminContractor(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "contractors"] });
      // "Endereços a conferir": salvar o endereço pode tirar a empresa da lista.
      qc.invalidateQueries({ queryKey: ["admin", "location-issues"] });
    },
  });
}
