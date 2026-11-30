"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getAxiosErrorMessage } from "./use-admin-cancel-vacancy";
import {
  vipAddResultMessage,
  vipCreateResultMessage,
  vipDeleteResultMessage,
  vipDeleteWarning,
  vipRemoveResultMessage,
  vipSyncResultMessage,
} from "./vip-groups-presentation";
import {
  addVipGroupMember,
  addVipGroupStore,
  removeVipGroupStore,
  applyVipGroupDetails,
  createVipGroup,
  type CreateVipGroupInput,
  deleteVipGroup,
  ensureVipGroup,
  getVipDescriptionTemplate,
  getVipGroupDetail,
  getVipGroups,
  markVipMemberRemovedOnWhatsapp,
  removeVipGroupMember,
  saveVipDescriptionTemplate,
  searchVipGroupProviders,
  syncVipGroup,
} from "../infrastructure/vip-groups-api";

export const VIP_GROUP_KEYS = {
  all: ["admin", "vip-groups"] as const,
  list: (search: string) => ["admin", "vip-groups", "list", search] as const,
  detail: (contractorUserId: string) => ["admin", "vip-groups", "detail", contractorUserId] as const,
  descriptionTemplate: ["admin", "vip-groups", "description-template"] as const,
  providers: (search: string) => ["admin", "vip-groups", "providers", search] as const,
};

const fail = (fallback: string) => (e: unknown) => toast.error(getAxiosErrorMessage(e, fallback));

export function useVipGroups(search: string) {
  return useQuery({ queryKey: VIP_GROUP_KEYS.list(search), queryFn: () => getVipGroups(search), staleTime: 30_000 });
}

export function useVipGroupDetail(contractorUserId: string) {
  return useQuery({
    queryKey: VIP_GROUP_KEYS.detail(contractorUserId),
    queryFn: () => getVipGroupDetail(contractorUserId),
    enabled: !!contractorUserId,
  });
}

/** Busca de freelas (só `VIP_ADMIN`). Só dispara com 2+ caracteres. */
export function useVipProviderSearch(search: string, enabled: boolean) {
  const term = search.trim();
  return useQuery({
    queryKey: VIP_GROUP_KEYS.providers(term),
    queryFn: () => searchVipGroupProviders(term),
    enabled: enabled && term.length >= 2,
    staleTime: 30_000,
  });
}

/**
 * "Criar grupo VIP" da tela Grupos WhatsApp (spec 2026-09-24 §E): a loja é escolhida
 * no modal, por isso o id vem na chamada (e não no hook, como em `useVipGroupMutations`).
 * Os toasts ficam com o diálogo.
 */
export function useEnsureVipGroupFor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ contractorUserId, adminPhones }: { contractorUserId: string; adminPhones?: string[] }) =>
      ensureVipGroup(contractorUserId, adminPhones),
    onSuccess: () => qc.invalidateQueries({ queryKey: VIP_GROUP_KEYS.all }),
  });
}

/** Novo grupo VIP de 1+ lojas; toasts ficam com o diálogo (como `useEnsureVipGroupFor`). */
export function useCreateVipGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateVipGroupInput) => createVipGroup(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: VIP_GROUP_KEYS.all }),
  });
}

export function useVipGroupMutations(contractorUserId: string) {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: VIP_GROUP_KEYS.all });

  const ensure = useMutation({
    mutationFn: () => ensureVipGroup(contractorUserId),
    onSuccess: ({ group, details }) => {
      invalidate();
      const msg = vipCreateResultMessage(group, details);
      if (msg.ok) toast.success(msg.text);
      else toast.error(msg.text);
      msg.warnings.forEach((w) => toast.warning(w));
    },
    onError: fail("Não foi possível criar o grupo."),
  });
  const applyDetails = useMutation({
    mutationFn: (adminPhones: string[]) => applyVipGroupDetails(contractorUserId, adminPhones),
    onSuccess: (details) => {
      invalidate();
      if (details.warnings.length === 0) toast.success("Descrição e admins aplicados no grupo.");
      else details.warnings.forEach((w) => toast.warning(w));
    },
    onError: fail("Não foi possível aplicar a descrição e os admins."),
  });
  const deleteGroup = useMutation({
    mutationFn: (confirmName: string) => deleteVipGroup(contractorUserId, confirmName),
    onSuccess: (result) => {
      invalidate();
      toast.success(vipDeleteResultMessage(result));
      // O aviso do bot (não saiu / grupo segue no WhatsApp) fica na tela até a equipe fechar.
      const warning = vipDeleteWarning(result);
      if (warning) toast.warning(warning, { duration: Infinity, closeButton: true });
    },
    onError: fail("Não foi possível excluir o grupo."),
  });
  const addStore = useMutation({
    mutationFn: (storeContractorUserId: string) => addVipGroupStore(contractorUserId, storeContractorUserId),
    onSuccess: () => {
      invalidate();
      toast.success("Loja colocada no grupo. Quem está na lista passa a receber as vagas dela.");
    },
    onError: fail("Não foi possível colocar a loja no grupo."),
  });
  const removeStore = useMutation({
    mutationFn: (storeUserId: string) => removeVipGroupStore(contractorUserId, storeUserId),
    onSuccess: () => {
      invalidate();
      toast.success("Loja tirada do grupo. A lista deixa de receber as vagas dela primeiro.");
    },
    onError: fail("Não foi possível tirar a loja do grupo."),
  });
  const add = useMutation({
    mutationFn: (providerGlobalId: string) => addVipGroupMember(contractorUserId, providerGlobalId),
    onSuccess: (member) => {
      invalidate();
      toast.success(vipAddResultMessage(member));
    },
    onError: fail("Não foi possível adicionar o VIP."),
  });
  const remove = useMutation({
    mutationFn: (providerGlobalId: string) => removeVipGroupMember(contractorUserId, providerGlobalId),
    onSuccess: (member) => {
      invalidate();
      toast.success(vipRemoveResultMessage(member));
    },
    onError: fail("Não foi possível tirar da lista."),
  });
  const markRemoved = useMutation({
    mutationFn: (providerGlobalId: string) => markVipMemberRemovedOnWhatsapp(contractorUserId, providerGlobalId),
    onSuccess: () => {
      invalidate();
      toast.success("Pendência resolvida.");
    },
    onError: fail("Não foi possível marcar como feito."),
  });
  const sync = useMutation({
    mutationFn: () => syncVipGroup(contractorUserId),
    onSuccess: (result) => {
      invalidate();
      toast.success(vipSyncResultMessage(result));
    },
    onError: fail("Não foi possível adicionar os pendentes."),
  });

  return { ensure, applyDetails, deleteGroup, addStore, removeStore, add, remove, markRemoved, sync };
}

export function useVipDescriptionTemplate() {
  return useQuery({
    queryKey: VIP_GROUP_KEYS.descriptionTemplate,
    queryFn: getVipDescriptionTemplate,
    staleTime: 60_000,
  });
}

export function useSaveVipDescriptionTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (template: string) => saveVipDescriptionTemplate(template),
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: VIP_GROUP_KEYS.descriptionTemplate });
      toast.success(saved.isDefault ? "Voltou ao modelo padrão." : "Modelo da descrição salvo.");
    },
    onError: fail("Não foi possível salvar o modelo."),
  });
}
