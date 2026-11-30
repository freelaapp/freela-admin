"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  DashboardUnavailableError,
  getAdminDashboard,
  getDashboardIndicators,
  getDashboardVacancies,
  getVacancyStages,
  type AdminDashboardParams,
  type VacancyListParams,
  type VacancyStagesScope,
} from "../infrastructure/dashboard-api";

/** Rota ausente (API antiga) não melhora tentando de novo; o resto tenta 2 vezes. */
const retryUnlessUnavailable = (failures: number, error: unknown) =>
  !(error instanceof DashboardUnavailableError) && failures < 2;

/** Totais, indicadores do período e Top 10. Recarrega sozinho a cada 60 s. */
export function useAdminDashboard(params: AdminDashboardParams) {
  const period = params.period || undefined;
  const custom = period === "custom";
  const from = custom ? params.from || undefined : undefined;
  const to = custom ? params.to || undefined : undefined;
  return useQuery({
    queryKey: ["admin", "dashboard", { period, from, to }],
    queryFn: () => getAdminDashboard({ period, from, to }),
    // Personalizado incompleto não vale request: a API cairia no padrão.
    enabled: !custom || Boolean(from && to),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: retryUnlessUnavailable,
  });
}

/** Status das vagas (S1–S7): foto do momento, com seletor próprio. */
export function useVacancyStages(scope: VacancyStagesScope) {
  return useQuery({
    queryKey: ["admin", "dashboard", "vacancy-stages", scope],
    queryFn: () => getVacancyStages(scope),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: retryUnlessUnavailable,
  });
}

const periodKey = (params: AdminDashboardParams) => {
  const period = params.period || undefined;
  const custom = period === "custom";
  return {
    period,
    from: custom ? params.from || undefined : undefined,
    to: custom ? params.to || undefined : undefined,
    ready: !custom || Boolean(params.from && params.to),
  };
};

/** Ticket, contratação, conversão, recorrência e margem do período (pela data do serviço). */
export function useDashboardIndicators(params: AdminDashboardParams) {
  const { ready, ...key } = periodKey(params);
  return useQuery({
    queryKey: ["admin", "dashboard", "indicators", key],
    queryFn: () => getDashboardIndicators(key),
    enabled: ready,
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: retryUnlessUnavailable,
  });
}

/** Vagas atrás de um card; só busca com o diálogo aberto (`enabled`). */
export function useDashboardVacancies(params: VacancyListParams, enabled: boolean) {
  const { ready, ...key } = periodKey(params);
  const page = params.page ?? 1;
  return useQuery({
    queryKey: ["admin", "dashboard", "vacancies", params.group, page, key],
    queryFn: () => getDashboardVacancies({ ...key, group: params.group, page }),
    enabled: enabled && ready,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    retry: retryUnlessUnavailable,
  });
}
