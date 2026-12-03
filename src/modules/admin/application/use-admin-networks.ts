"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  checkCnpj,
  createNetworkUnits,
  getNetworkDetail,
  listNetworks,
  searchOwnerCandidates,
  setNetworkOwner,
} from "../infrastructure/networks-api";
import { grantFeeWaiverBatch, revokeFeeWaiverBatch } from "../infrastructure/subscriptions-api";

const networkListKey = ["admin", "networks", "list"] as const;
const networkKey = (organizationId: string) => ["admin", "networks", organizationId] as const;

/** Redes cadastradas (lista da tela Redes): busca por nome e paginação no servidor. */
export function useNetworkList(params: { search: string; page: number; pageSize?: number }) {
  const search = params.search.trim();
  return useQuery({
    queryKey: ["admin", "networks", "list", search, params.page, params.pageSize ?? 20],
    queryFn: () => listNetworks({ search, page: params.page, pageSize: params.pageSize }),
    placeholderData: (previous) => previous,
    staleTime: 15_000,
  });
}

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
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: networkKey(data.organizationId) });
      qc.invalidateQueries({ queryKey: networkListKey });
    },
  });
}

/** Funções soltas (sem cache): o assistente chama uma loja/bloco por vez e cuida do próprio estado. */
export const networkSetupCalls = { checkCnpj, createNetworkUnits };

/** Dar/encerrar a semana sem taxa. Recarrega a rede e as Assinaturas (selo e taxa). */
export function useFeeWaiverBatch(organizationId: string | null) {
  const qc = useQueryClient();
  const invalidate = () => {
    if (organizationId) qc.invalidateQueries({ queryKey: networkKey(organizationId) });
    qc.invalidateQueries({ queryKey: networkListKey });
    qc.invalidateQueries({ queryKey: ["admin", "subscriptions"] });
  };
  const grant = useMutation({ mutationFn: grantFeeWaiverBatch, onSuccess: invalidate });
  const revoke = useMutation({ mutationFn: revokeFeeWaiverBatch, onSuccess: invalidate });
  return { grant, revoke };
}
