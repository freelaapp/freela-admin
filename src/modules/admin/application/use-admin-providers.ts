"use client";

import {
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
} from "@tanstack/react-query";
import { toast } from "sonner";
import {
  getAdminProviders,
  getProvidersFilterOptions,
  getProvidersCompleteness,
  adminSetFreelancerBanned,
  clearProviderLowPriority,
  type GetAdminProvidersParams,
} from "../infrastructure/admin-api";
import { getAxiosErrorMessage } from "./use-admin-cancel-vacancy";
import { useServerTable } from "@/modules/shared/application/use-server-table";
import { getFreelancersPage, type FreelancerRow } from "../infrastructure/admin-lists-api";

export function useAdminProviders(params: GetAdminProvidersParams) {
  return useQuery({
    queryKey: ["admin", "providers", params],
    queryFn: () => getAdminProviders(params),
    staleTime: 30000,
    placeholderData: keepPreviousData,
  });
}

type FreelancerFilters = {
  uf: string | undefined;
  city: string | undefined;
  service: string | undefined;
  status: string | undefined;
  orientation: string | undefined;
  priority: string | undefined;
};

/** Os valores que a API aceita; fora disso ela responde 400. */
const FREELANCER_STATUS = ["active", "inactive", "banned", "deletion_requested", "profile_inactive", "suspended"];
const FREE_TEXT = (value: string) => value.length <= 100;

/**
 * Freelancers, uma página por vez, direto do banco. A chave fica sob `["admin", "providers"]`:
 * banir, editar, restaurar prioridade e orientação já relêem a lista por ela.
 */
export function useFreelancersPage(enabled: boolean) {
  return useServerTable<FreelancerRow, FreelancerFilters>({
    key: ["admin", "providers", "list"],
    fetchPage: getFreelancersPage,
    rowId: (row) => row.id,
    filterKeys: ["uf", "city", "service", "status", "orientation", "priority"],
    filterValues: {
      uf: FREE_TEXT,
      city: FREE_TEXT,
      service: FREE_TEXT,
      status: FREELANCER_STATUS,
      orientation: ["PENDING", "APPROVED", "REJECTED"],
      priority: ["low", "normal"],
    },
    defaultSort: "-createdAt",
    sortValues: ["createdAt", "-createdAt"],
    search: true,
    enabled,
  });
}

export function useProvidersCompleteness() {
  return useQuery({
    queryKey: ["admin", "providers", "completeness"],
    queryFn: getProvidersCompleteness,
    // Varre 184k linhas: 5 min de cache evita repetir a cada troca de página.
    staleTime: 5 * 60 * 1000,
  });
}

export function useProvidersFilterOptions() {
  return useQuery({
    queryKey: ["admin", "providers", "filter-options"],
    queryFn: getProvidersFilterOptions,
    staleTime: 5 * 60 * 1000,
  });
}

/** Banir (definitivo) / desbanir um freelancer — bloqueia/libera o login. */
export function useAdminBanFreelancer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      banned,
      reason,
      note,
    }: {
      userId: string;
      banned: boolean;
      /** D5, fatia C3: o motivo da lista fixa e a nota interna. */
      reason?: string;
      note?: string;
    }) => adminSetFreelancerBanned(userId, banned, reason ? { reason, note } : undefined),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "providers"] });
      qc.invalidateQueries({ queryKey: ["admin", "freelancer-access-events"] });
    },
  });
}

/** Restaura a prioridade normal de um freelancer na lista de baixa prioridade. */
export function useClearLowPriority() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId }: { userId: string }) => clearProviderLowPriority(userId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "providers"] });
      toast.success("Prioridade normal restaurada.");
    },
    onError: (err) => {
      toast.error(getAxiosErrorMessage(err, "Não foi possível restaurar a prioridade."));
    },
  });
}
