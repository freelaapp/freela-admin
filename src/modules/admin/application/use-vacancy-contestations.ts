"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  assumeContestation,
  closeContestation,
  listContestations,
  type ContestationFilter,
} from "../infrastructure/vacancy-contestations-api";
import { isFeatureDisabled } from "./decisoes-presentation";

const KEY = ["admin", "vacancy-contestations"] as const;

/** A lista de contestações. Chave desligada na API (404 `FEATURE_DISABLED`): não tenta de novo. */
export function useContestations(filter: ContestationFilter, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, filter],
    queryFn: () => listContestations(filter),
    enabled,
    staleTime: 15_000,
    retry: (count, error) => !isFeatureDisabled(error) && count < 2,
  });
}

export function useAssumeContestation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => assumeContestation(id),
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useCloseContestation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; note: string }) =>
      closeContestation(input.id, input.note),
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}
