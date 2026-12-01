"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getAddressReviewEnabled,
  getLocationIssues,
  pinContractorLocation,
  type PinContractorLocationBody,
} from "@/modules/admin/infrastructure/address-review-api";

export const ADDRESS_REVIEW_STATUS_QUERY_KEY = ["admin", "location-issues", "status"] as const;
export const LOCATION_ISSUES_PAGE_SIZE = 30;

/**
 * "Endereços a conferir" está ligado na API (`ADMIN_ADDRESS_FIX_ENABLED`)? Desligado, 404 da API
 * anterior ou sem resposta = falso: o menu esconde o item e a página mostra só o aviso.
 * `enabled = false` não consulta (quem não tem a área Empresas).
 */
export function useAddressReviewEnabled(enabled: boolean = true): {
  enabled: boolean;
  isLoading: boolean;
} {
  const query = useQuery({
    queryKey: ADDRESS_REVIEW_STATUS_QUERY_KEY,
    queryFn: ({ signal }) => getAddressReviewEnabled(signal),
    enabled,
    staleTime: 60_000,
    retry: 0,
  });
  return { enabled: query.data === true, isLoading: enabled && query.isPending };
}

export function useLocationIssues(page: number, enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "location-issues", "list", page],
    queryFn: ({ signal }) => getLocationIssues({ page, pageSize: LOCATION_ISSUES_PAGE_SIZE }, signal),
    enabled,
    staleTime: 30_000,
    retry: 0,
    placeholderData: keepPreviousData,
  });
}

export function usePinContractorLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ contractorId, body }: { contractorId: string; body: PinContractorLocationBody }) =>
      pinContractorLocation(contractorId, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "location-issues", "list"] });
      qc.invalidateQueries({ queryKey: ["admin", "contractors"] });
    },
  });
}
