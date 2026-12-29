"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getAdminContractors,
  updateAdminContractor,
  type UpdateAdminContractorPayload,
} from "../infrastructure/admin-api";
import { getAdminContractor } from "../infrastructure/admin-lists-api";

/** `enabled = false` não consulta (ex.: Relatórios só pede no relatório que usa a lista). */
export function useAdminContractors(enabled: boolean = true) {
  return useQuery({
    queryKey: ["admin", "contractors"],
    queryFn: getAdminContractors,
    staleTime: 30000,
    enabled,
  });
}

/** Uma empresa inteira, para editar. Sem memória: o formulário abre com o que está no banco. */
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
