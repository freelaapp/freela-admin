"use client";

import { useQuery } from "@tanstack/react-query";
import { getAdminContractors } from "@/modules/admin/infrastructure/admin-api";

/**
 * As empresas de Empresas como opções de filtro (`{ id, name }`, `id` = a empresa, não o dono), para o
 * "Só com {empresa}" da exportação por freelancer (A5) e o filtro "Empresa" dos convites (A1).
 * Mesma `queryKey` de `useAdminContractors` (a lista de Empresas), para o cache ser um só. Só busca
 * quando `enabled` (o diálogo aberto).
 */
export function useContractorOptions(enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "contractors"],
    queryFn: getAdminContractors,
    enabled,
    staleTime: 30_000,
    retry: false,
    select: (items) =>
      items
        .map((c) => ({ id: c.id, name: c.companyName || c.contactName || "Empresa sem nome" }))
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
  });
}
