"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ClientReportError,
  getClientReport,
  getReportClients,
  type ClientReport,
  type ClientReportParams,
  type ReportClient,
} from "../infrastructure/client-report-api";

const retryable = (failures: number, error: unknown) =>
  !(error instanceof ClientReportError && !error.retry) && failures < 1;

/** Clientes avulsos (fora do Premium) para o filtro. */
export function useReportClients() {
  return useQuery<ReportClient[], Error>({
    queryKey: ["admin", "client-report", "clients"],
    queryFn: getReportClients,
    staleTime: 5 * 60_000,
    retry: retryable,
  });
}

/**
 * O relatório gerado. `request` só muda no botão "Gerar relatório" (`at` força uma conta nova com os
 * mesmos filtros); nada recarrega sozinho, para o documento não mudar enquanto a pessoa exporta.
 */
export function useClientReport(request: (ClientReportParams & { at: number }) | null) {
  return useQuery<ClientReport, Error>({
    queryKey: ["admin", "client-report", request],
    queryFn: () => getClientReport(request as ClientReportParams),
    enabled: request !== null,
    staleTime: Infinity,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: retryable,
  });
}
