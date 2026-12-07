"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getAxiosErrorMessage } from "./use-admin-cancel-vacancy";
import { inviteErrorText } from "./vip-health-presentation";
import {
  callNearest,
  getVipGroupHealth,
  getVipOverview,
  previewCallNearest,
  readVipGroup,
  saveVipGroupConfig,
  vipErrorCode,
  type VipGroupConfig,
} from "../infrastructure/vip-health-api";

/** Fica sob `["admin","vip-groups"]`: qualquer mutação das telas de hoje também invalida estas consultas. */
export const VIP_HEALTH_KEYS = {
  overview: ["admin", "vip-groups", "health", "overview"] as const,
  detail: (id: string) => ["admin", "vip-groups", "health", "detail", id] as const,
  preview: (id: string) => ["admin", "vip-groups", "health", "preview", id] as const,
};

/** Resumo de todos os grupos. `{ available: false }` = API ainda sem a rota nova (usar as telas de hoje). */
export function useVipOverview(enabled = true) {
  // A visão geral roda dezenas de consultas na API (servidor pequeno): sem releitura em foco/reconexão,
  // e no máximo uma a cada 60 s. As ações invalidam a chave e trazem o dado novo na hora.
  return useQuery({
    queryKey: VIP_HEALTH_KEYS.overview,
    queryFn: getVipOverview,
    enabled,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useVipHealthDetail(contractorUserId: string, enabled = true) {
  return useQuery({
    queryKey: VIP_HEALTH_KEYS.detail(contractorUserId),
    queryFn: () => getVipGroupHealth(contractorUserId),
    enabled: enabled && !!contractorUserId,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/** Prévia da leva (não manda nada). Sem refetch em foco: uma releitura em segundo plano mexeria na seleção. */
export function useVipCallPreview(contractorUserId: string, enabled: boolean) {
  return useQuery({
    queryKey: VIP_HEALTH_KEYS.preview(contractorUserId),
    queryFn: () => previewCallNearest(contractorUserId),
    enabled: enabled && !!contractorUserId,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: 60_000,
  });
}

export function useVipHealthMutations(contractorUserId: string) {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ["admin", "vip-groups"] });

  const saveConfig = useMutation({
    mutationFn: (input: Partial<VipGroupConfig>) => saveVipGroupConfig(contractorUserId, input),
    onSuccess: () => {
      invalidate();
      toast.success("Configuração do grupo salva.");
    },
    onError: (e) => toast.error(getAxiosErrorMessage(e, "Não foi possível salvar a configuração.")),
  });

  const readGroup = useMutation({
    mutationFn: () => readVipGroup(contractorUserId),
    onSuccess: () => {
      invalidate();
      toast.success("Grupo lido. Ninguém recebeu mensagem.");
    },
    onError: (e) =>
      toast.error(
        vipErrorCode(e) === "VIP_KEY_OFF"
          ? "A leitura do grupo ainda não está ligada no servidor."
          : getAxiosErrorMessage(e, "Não foi possível ler o grupo."),
      ),
  });

  /** Envia os convites. Quem chama decide o que mostrar no resultado (região `aria-live`). */
  const call = useMutation({
    mutationFn: (providerGlobalIds: string[]) => callNearest(contractorUserId, providerGlobalIds),
    onSuccess: () => invalidate(),
    onError: (e) => toast.error(inviteErrorText(vipErrorCode(e), getAxiosErrorMessage(e, "Não foi possível enviar os convites."))),
  });

  return { saveConfig, readGroup, call };
}
