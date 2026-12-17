"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getAxiosErrorMessage } from "./use-admin-cancel-vacancy";
import { defaultPhonesResultText, inviteErrorText } from "./vip-health-presentation";
import {
  addDefaultPhones,
  callNearest,
  getVipGroupHealth,
  getVipOverview,
  previewCallNearest,
  readVipGroup,
  resendVipInvite,
  saveVipGroupConfig,
  startResendAll,
  stopResendAll,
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

  /** Reenvia o convite a uma pessoa (quem chama abre a confirmação antes). */
  const resend = useMutation({
    mutationFn: (providerGlobalId: string) => resendVipInvite(contractorUserId, providerGlobalId),
    onSuccess: () => toast.success("Convite reenviado."),
    onError: (e) => toast.error(inviteErrorText(vipErrorCode(e), getAxiosErrorMessage(e, "Não foi possível reenviar o convite."))),
    onSettled: () => invalidate(),
  });

  /** Liga o reenvio a todos. Quem chama mostra o resultado; o erro 409 traz a mensagem pronta da API. */
  const resendAll = useMutation({
    mutationFn: () => startResendAll(contractorUserId),
    onError: (e) => toast.error(getAxiosErrorMessage(e, "Não foi possível reenviar os convites.")),
    onSettled: () => invalidate(),
  });

  const stopAll = useMutation({
    mutationFn: () => stopResendAll(contractorUserId),
    onSuccess: () => toast.success("Reenvio parado."),
    onError: (e) => toast.error(getAxiosErrorMessage(e, "Não foi possível parar o reenvio.")),
    onSettled: () => invalidate(),
  });

  /** Coloca no grupo os números padrão que faltam (quem chama abre a confirmação antes). */
  const addPhones = useMutation({
    mutationFn: () => addDefaultPhones(contractorUserId),
    onSuccess: (r) => {
      invalidate();
      const text = defaultPhonesResultText(r);
      if (r.error || r.notAdded.length > 0) toast.warning(text, { duration: 12_000 });
      else toast.success(text);
    },
    onError: (e) => {
      const code = vipErrorCode(e);
      toast.error(
        code === "ZAPI_DISCONNECTED"
          ? "O WhatsApp do Freela está desconectado. Reconecte no painel da Z-API e tente de novo."
          : code === "VIP_GROUP_READ_FAILED"
            ? "Não consegui ler o grupo agora, então nada foi feito. Tente de novo em alguns minutos."
            : getAxiosErrorMessage(e, "Não foi possível colocar os números no grupo."),
      );
    },
  });

  return { saveConfig, readGroup, call, resend, resendAll, stopAll, addPhones };
}
