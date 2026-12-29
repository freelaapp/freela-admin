"use client";

import { AlertTriangle } from "lucide-react";
import { type Column } from "@/components/shared/data-table";
import { ServerDataTable, type ServerFilter } from "@/components/shared/server-data-table";
import { formatInstantDate } from "@/lib/date.utils";
import { formatBrl } from "@/modules/admin/application/invoice-presentation";
import {
  PAYMENT_METHOD_FILTER,
  PAYMENT_STATUS_FILTER,
  useAdminPayments,
} from "@/modules/admin/application/use-admin-payments";
import type { PaymentRow } from "@/modules/admin/infrastructure/admin-lists-api";
import type { ListNoun } from "@/modules/shared/domain/server-list-texts";

const NOUN: ListNoun = { one: "pagamento", many: "pagamentos", gender: "m", the: "os pagamentos" };

/** Forma do pagamento, em português. "Fatura" = liquidado na fatura (não é caixa). */
const METHOD_LABEL: Record<(typeof PAYMENT_METHOD_FILTER)[number], string> = {
  PIX: "Pix",
  INVOICE: "Fatura",
  WALLET: "Carteira",
  CREDIT_CARD: "Cartão de crédito",
  DEBIT_CARD: "Cartão de débito",
  BOLETO: "Boleto",
};

const STATUS: Record<(typeof PAYMENT_STATUS_FILTER)[number], { label: string; cls: string }> = {
  COMPLETED: { label: "Pago", cls: "bg-green-50 text-green-700" },
  PENDING: { label: "Pendente", cls: "bg-amber-50 text-amber-800" },
  REFUNDED: { label: "Estornado", cls: "bg-amber-50 text-amber-800" },
  EXPIRED: { label: "Expirado", cls: "bg-[#f7f7f7] text-[#525252]" },
  FAILED: { label: "Falhou", cls: "bg-red-50 text-red-700" },
};

const methodLabel = (method: string | null) =>
  method ? (METHOD_LABEL[method as keyof typeof METHOD_LABEL] ?? method) : "—";

function statusOf(row: PaymentRow) {
  if (row.method === "INVOICE" && row.status === "COMPLETED") {
    return { label: "Faturado", cls: "bg-[#f7f7f7] text-[#525252]" };
  }
  return STATUS[row.status as keyof typeof STATUS] ?? { label: row.status, cls: "bg-[#f7f7f7] text-[#525252]" };
}

/** `null` = a API não separou serviço e taxa (vem 0 ou nulo). */
const serviceOf = (row: PaymentRow) => (row.serviceAmountInCents ? row.serviceAmountInCents : null);

const FILTERS: readonly ServerFilter[] = [
  {
    kind: "chips",
    key: "status",
    label: "Situação",
    allLabel: "Todas",
    options: PAYMENT_STATUS_FILTER.map((value) => ({
      value,
      // `COMPLETED` traz o Pix pago e o faturado; só o faturado, pela Forma.
      label: value === "COMPLETED" ? "Pago ou faturado" : STATUS[value].label,
    })),
  },
  {
    kind: "select",
    key: "method",
    label: "Forma de pagamento",
    allLabel: "Todas",
    options: PAYMENT_METHOD_FILTER.map((value) => ({ value, label: METHOD_LABEL[value] })),
  },
  { kind: "dates", fromKey: "from", toKey: "to", label: "Data do pagamento" },
];

const COLUMNS: Column<PaymentRow>[] = [
  { header: "Empresa", mobile: "title", accessor: (row) => row.companyName ?? "—" },
  { header: "Forma", accessor: (row) => methodLabel(row.method) },
  {
    header: "Valor cobrado",
    accessor: (row) => <span className="whitespace-nowrap font-semibold">{formatBrl(row.amountInCents)}</span>,
  },
  {
    header: "Valor do serviço",
    mobile: "more",
    className: "hidden lg:table-cell",
    accessor: (row) => {
      const service = serviceOf(row);
      return service === null ? "—" : formatBrl(service);
    },
  },
  {
    header: "Taxa",
    headerTitle: "Taxa = valor cobrado menos o valor do serviço. Fonte: o registro do pagamento.",
    mobile: "more",
    className: "hidden lg:table-cell",
    accessor: (row) => {
      const service = serviceOf(row);
      return service === null ? "—" : formatBrl(row.amountInCents - service);
    },
  },
  {
    header: "Data",
    headerTitle: "Data do pagamento. Mais novos primeiro.",
    ariaSort: "descending",
    accessor: (row) => formatInstantDate(row.createdAt),
  },
  {
    header: "Situação",
    accessor: (row) => {
      const status = statusOf(row);
      return (
        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${status.cls}`}>
          {row.status === "FAILED" && <AlertTriangle className="h-3 w-3" aria-hidden="true" />}
          {status.label}
        </span>
      );
    },
  },
  {
    header: "Tipo",
    mobile: "more",
    className: "hidden lg:table-cell",
    accessor: (row) => (row.method === "INVOICE" ? "Faturado (não é entrada de caixa)" : "Diária"),
  },
  {
    header: "Código",
    mobile: "more",
    className: "hidden lg:table-cell",
    accessor: (row) => <span className="font-mono text-xs">{row.correlationId.slice(0, 12)}</span>,
  },
];

/**
 * Aba Pagamentos. O gancho mora aqui (não na página): a lista só é lida com a aba aberta. Busca,
 * filtros e total vêm do banco.
 */
export function PaymentsTab() {
  const table = useAdminPayments();
  return (
    <ServerDataTable
      table={table}
      columns={COLUMNS}
      noun={NOUN}
      caption="Pagamentos, do mais novo para o mais antigo"
      search={{ placeholder: "Empresa ou código do pagamento ou da vaga", hint: "O código é procurado pelo começo." }}
      filters={FILTERS}
      empty={{ title: "Nenhum pagamento ainda.", text: "Quando uma empresa pagar uma vaga, aparece aqui." }}
    />
  );
}
