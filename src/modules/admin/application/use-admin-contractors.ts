"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getAdminContractors,
  updateAdminContractor,
  type UpdateAdminContractorPayload,
} from "../infrastructure/admin-api";

/** `enabled = false` não consulta (ex.: "Endereços a conferir" só pede ao abrir o "Editar"). */
export function useAdminContractors(enabled: boolean = true) {
  return useQuery({
    queryKey: ["admin", "contractors"],
    queryFn: getAdminContractors,
    staleTime: 30000,
    enabled,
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
