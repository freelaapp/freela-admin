"use client";

import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { useServerTable, type ServerTable } from "@/modules/shared/application/use-server-table";
import { getFinanceSummary, toRangeParams, type FinancePeriodParams, type FinanceTransaction } from "../infrastructure/admin-api";
import {
  getTransactionsPage,
  getTransactionTotals,
  getVacancyTransactions,
  type TransactionFilters,
} from "../infrastructure/admin-lists-api";

/**
 * Resumo financeiro. O saldo é AO VIVO dos gateways, então revalidamos em
 * intervalo curto; `keepPreviousData` evita o flash do spinner ao trocar o período.
 */
export function useFinanceSummary(params: FinancePeriodParams) {
  return useQuery({
    queryKey: ["admin", "finance", "summary", params],
    queryFn: () => getFinanceSummary(params),
    placeholderData: keepPreviousData,
    staleTime: 15000,
    refetchInterval: 60000,
  });
}

type Filters = {
  type: string | undefined;
  kind: string | undefined;
  vacancyId: string | undefined;
};

export type TransactionType = FinanceTransaction["type"];

export const TRANSACTION_TYPES: readonly TransactionType[] = ["entrada", "saida", "estorno"];

/** Os "o que é" que a API filtra. Na aba Estornos só valem os três de estorno. */
export const TRANSACTION_KINDS = [
  "charge",
  "invoiced",
  "gorjeta",
  "invoice_payment",
  "subscription",
  "repasse",
  "bonus",
  "refund_admin_br",
  "refund_admin_casa",
  "refund_cancel",
] as const;
export const REFUND_KINDS = ["refund_admin_br", "refund_admin_casa", "refund_cancel"] as const;

/**
 * Os filtros que a lista e as somas mandam, num lugar só. Vaga escolhida: a história inteira dela,
 * sem o período (o estorno costuma vir semanas depois da cobrança).
 */
function transactionFilters(
  range: FinancePeriodParams,
  { type, kind, vacancyId, q }: Partial<Record<"type" | "kind" | "vacancyId" | "q", string>>,
): TransactionFilters {
  return {
    ...(vacancyId ? { vacancyId } : toRangeParams(range)),
    ...(type ? { type } : {}),
    ...(kind ? { kind } : {}),
    ...(q ? { q } : {}),
  };
}

/** Uma leitura só enquanto a tela está aberta: a lista e as somas não podem andar separadas. */
const MEMORY_MS = 5 * 60 * 1000;

/**
 * O extrato, uma página por vez, e as somas de tudo o que os filtros pegam. As duas chaves ficam
 * sob `["admin","finance"]`: as ações sobre dinheiro invalidam esse prefixo.
 */
export function useTransactionsList(range: { from: string; to: string }, fixedType?: TransactionType) {
  const table = useServerTable<FinanceTransaction, Filters>({
    key: ["admin", "finance", "transactions", fixedType ?? "all", range.from, range.to],
    fetchPage: ({ limit, cursor, sort, ...chosen }, signal) =>
      getTransactionsPage(
        { limit, sort, ...(cursor ? { cursor } : {}), ...transactionFilters(range, { ...chosen, type: fixedType ?? chosen.type }) },
        signal,
      ),
    rowId: (row) => row.id,
    filterKeys: fixedType ? ["kind", "vacancyId"] : ["type", "kind", "vacancyId"],
    filterValues: {
      type: TRANSACTION_TYPES,
      kind: fixedType === "estorno" ? REFUND_KINDS : TRANSACTION_KINDS,
      vacancyId: (value) => value.length <= 100,
    },
    defaultSort: "-createdAt",
    sortValues: ["-createdAt", "createdAt"],
    search: true,
    remember: false,
  });

  const filter = transactionFilters(range, {
    ...table.filters,
    type: fixedType ?? table.filters.type,
    q: table.search.applied?.term,
  });
  // Sem `keepPreviousData`: a soma do filtro anterior não pode aparecer sobre as linhas do novo.
  const totals = useQuery({
    queryKey: ["admin", "finance", "transaction-totals", filter],
    queryFn: ({ signal }) => getTransactionTotals(filter, signal),
    staleTime: MEMORY_MS,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const withTotals: ServerTable<FinanceTransaction> = {
    ...table,
    refresh: (mode) => {
      void totals.refetch();
      return table.refresh(mode);
    },
  };
  return { table: withTotals, totals };
}

/** As movimentações de uma vaga, para o detalhe. */
export function useVacancyTransactions(vacancyId: string | null) {
  return useQuery({
    queryKey: ["admin", "finance", "vacancy-timeline", vacancyId],
    queryFn: ({ signal }) => getVacancyTransactions(vacancyId!, signal),
    enabled: !!vacancyId,
    staleTime: 15000,
  });
}
