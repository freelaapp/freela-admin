"use client";

import { useCallback } from "react";
import { exportFreelancers, type ExportFreelancersParams } from "../infrastructure/admin-lists-api";

/** "garcom_bartender" → "Garcom Bartender" (mesma regra da tabela). */
export function formatCargo(value: string): string {
  return value
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * A planilha de freelancers, pela API: com os filtros, a busca e a ordem da tela, a base inteira e
 * o registro de quem baixou. No formato que o `ExportButton` salva.
 */
export function useExportProviders() {
  const download = useCallback(
    (filters: ExportFreelancersParams, signal: AbortSignal) => exportFreelancers(filters, signal),
    [],
  );
  return { download };
}
