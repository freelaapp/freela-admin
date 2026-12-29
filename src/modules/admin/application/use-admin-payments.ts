"use client";

import { useServerTable } from "@/modules/shared/application/use-server-table";
import { getPaymentsPage, type PaymentRow } from "../infrastructure/admin-lists-api";

type Filters = {
  status: string | undefined;
  method: string | undefined;
  from: string | undefined;
  to: string | undefined;
};

export const PAYMENT_STATUS_FILTER = ["COMPLETED", "PENDING", "REFUNDED", "EXPIRED", "FAILED"] as const;
export const PAYMENT_METHOD_FILTER = ["PIX", "INVOICE", "WALLET", "CREDIT_CARD", "DEBIT_CARD", "BOLETO"] as const;

const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

/**
 * Pagamentos, uma página por vez, direto do banco. A chave fica sob `["admin","payments"]`: quem
 * invalida esse prefixo (mudança da forma de cobrança) relê as páginas abertas. Sem recarga
 * periódica: lê ao abrir a aba e no "Atualizar".
 */
export function useAdminPayments() {
  return useServerTable<PaymentRow, Filters>({
    key: ["admin", "payments"],
    fetchPage: getPaymentsPage,
    rowId: (row) => row.id,
    filterKeys: ["status", "method", "from", "to"],
    filterValues: { status: PAYMENT_STATUS_FILTER, method: PAYMENT_METHOD_FILTER, from: isDay, to: isDay },
    sortValues: [],
    search: true,
    remember: false,
  });
}
