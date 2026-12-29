"use client";

import { useServerTable } from "@/modules/shared/application/use-server-table";
import { getRepassesPage, type RepasseRow } from "../infrastructure/admin-lists-api";

type Filters = { status: string | undefined };

/** `PAID_EXTERNALLY` é o recorte dos "pagos por fora"; eles também vêm em `COMPLETED`. */
export const REPASSE_STATUS_FILTER = [
  "COMPLETED",
  "PENDING",
  "PROCESSING",
  "FAILED",
  "AWAITING_INVOICE",
  "CREDIT_UNKNOWN",
  "PAID_EXTERNALLY",
] as const;

/**
 * Todos os repasses, uma página por vez. A chave fica sob `["admin","repasses"]`: as ações sobre
 * dinheiro (`use-held-repasses`) invalidam esse prefixo, e as páginas abertas são relidas sem
 * borrar a tela. Sem recarga periódica: lê ao abrir e no "Atualizar".
 */
export function useAdminRepasses() {
  return useServerTable<RepasseRow, Filters>({
    key: ["admin", "repasses"],
    fetchPage: getRepassesPage,
    rowId: (row) => row.id,
    filterKeys: ["status"],
    filterValues: { status: REPASSE_STATUS_FILTER },
    sortValues: [],
    search: true,
    remember: false,
  });
}
