"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  checkCnpj,
  createNetworkUnits,
  getNetworkDetail,
  searchOwnerCandidates,
  setNetworkOwner,
} from "../infrastructure/networks-api";
import { grantFeeWaiverBatch, revokeFeeWaiverBatch } from "../infrastructure/subscriptions-api";

const networkKey = (organizationId: string) => ["admin", "networks", organizationId] as const;

/** Busca do dono: só dispara com 2+ caracteres (a API responde 422 abaixo disso). */
export function useOwnerCandidates(search: string) {
  const term = search.trim();
  return useQuery({
    queryKey: ["admin", "networks", "owner-candidates", term],
    queryFn: () => searchOwnerCandidates(term),
    enabled: term.length >= 2,
    staleTime: 15_000,
  });
}

export function useNetworkDetail(organizationId: string | null) {
  return useQuery({
    queryKey: networkKey(organizationId ?? ""),
    queryFn: () => getNetworkDetail(organizationId!),
    enabled: !!organizationId,
  });
}

export function useSetNetworkOwner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: setNetworkOwner,
    onSuccess: (data) => qc.invalidateQueries({ queryKey: networkKey(data.organizationId) }),
  });
}

/** Funções soltas (sem cache): o assistente chama uma loja/bloco por vez e cuida do próprio estado. */
export const networkSetupCalls = { checkCnpj, createNetworkUnits };

/** Dar/encerrar a semana sem taxa. Recarrega a rede e as Assinaturas (selo e taxa). */
export function useFeeWaiverBatch(organizationId: string | null) {
  const qc = useQueryClient();
  const invalidate = () => {
    if (organizationId) qc.invalidateQueries({ queryKey: networkKey(organizationId) });
    qc.invalidateQueries({ queryKey: ["admin", "subscriptions"] });
  };
  const grant = useMutation({ mutationFn: grantFeeWaiverBatch, onSuccess: invalidate });
  const revoke = useMutation({ mutationFn: revokeFeeWaiverBatch, onSuccess: invalidate });
  return { grant, revoke };
}
