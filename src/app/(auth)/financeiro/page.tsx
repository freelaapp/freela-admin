"use client";

import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { KpiCard } from "@/components/shared/kpi-card";
import { DataTable, type Column } from "@/components/shared/data-table";
import {
  DollarSign, TrendingDown, TrendingUp, RotateCcw,
  Loader2, Wallet, Landmark, PiggyBank, X, HelpCircle, FileClock, Receipt,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CountPill } from "@/components/shared/nav-count";
import { WhenQueryClient } from "@/components/shared/when-query-client";
import { usePendingCounts } from "@/modules/admin/application/use-pending-counts";
import { useAdminPayments } from "@/modules/admin/application/use-admin-payments";
import { useFinanceSummary, useFinanceTransactions } from "@/modules/admin/application/use-admin-finance";
import { REPASSE_STATUS_BADGES } from "@/modules/admin/application/repasse-status-presentation";
import type {
  PaymentItem, FinanceTransaction,
} from "@/modules/admin/infrastructure/admin-api";
import { formatInstantDate, formatVacancyTime } from "@/lib/date.utils";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";
import {
  BillingCompaniesView,
  type InvoiceCompanyFilter,
} from "./_components/billing-companies-view";
import { AsaasBalanceView } from "./_components/asaas-balance-view";
import { PlansView } from "./_components/plans-view";
import { FiscalDocumentsView } from "./_components/fiscal-documents-view";
import { FreelancerPayoutsView } from "./_components/freelancer-payouts-view";
import { InvoicesView } from "./_components/invoices-view";
import { BalanceBreakdownGrid, FlowBreakdownGrid } from "./_components/finance-overview-breakdown";

const tabs = [
  "Visão Geral",
  "Transações",
  "Pagamentos",
  "Pagamentos aos freelancers",
  "Empresas faturadas",
  "Faturas",
  "Notas fiscais",
  "Saldo Asaas",
  "Planos de assinatura",
  "Estornos & Cancelamentos",
] as const;
type Tab = typeof tabs[number];

// Tabs que operam sobre o dashboard financeiro novo (com filtro de data). A aba
// Faturas tem o próprio filtro (data de fechamento): o período da página, que
// abre em "Este mês", esconderia as vencidas fechadas no mês anterior.
const FINANCE_TABS: Tab[] = ["Visão Geral", "Transações", "Planos de assinatura", "Estornos & Cancelamentos"];

/**
 * `?aba=faturas` (volta do detalhe da fatura) → a aba Faturas; `?aba=empresas-faturadas`
 * → a lista das empresas; `?aba=pagamentos-aos-freelancers` → os pagamentos aos
 * freelancers (retidos aguardando a fatura e todos os repasses).
 */
const TAB_BY_QUERY: Record<string, Tab> = {
  faturas: "Faturas",
  "empresas-faturadas": "Empresas faturadas",
  "pagamentos-aos-freelancers": "Pagamentos aos freelancers",
  "notas-fiscais": "Notas fiscais",
  "saldo-asaas": "Saldo Asaas",
  planos: "Planos de assinatura",
  // Nome antigo da aba (links e favoritos de antes).
  repasses: "Pagamentos aos freelancers",
};

/** O número do menu "Financeiro" aberto nas duas abas, para a soma nunca ficar sem a conta. */
function FinanceTabCount({ tab, active }: { tab: Tab; active: boolean }) {
  const query = usePendingCounts(true);
  const finance = query.isError ? null : query.data?.finance;
  if (!finance) return null;
  if (tab === "Pagamentos aos freelancers") {
    const n = finance.withdrawals;
    const label = `${n} ${n === 1 ? "saque com falha" : "saques com falha"}. Fonte: Financeiro.`;
    return <CountPill count={n} label={label} active={active} className="ml-2 inline-block" />;
  }
  if (tab === "Notas fiscais") {
    const n = finance.refusedNotes;
    const label = `${n} ${n === 1 ? "nota recusada" : "notas recusadas"}, de qualquer data. Fonte: Financeiro.`;
    return <CountPill count={n} label={label} active={active} className="ml-2 inline-block" />;
  }
  return null;
}

const INVOICED_LABEL = "Faturado (não é entrada de caixa)";

function formatCurrency(cents: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}

function formatCurrencyNullable(cents: number | null) {
  return cents === null ? "Indisponível" : formatCurrency(cents);
}

function formatInstant(iso: string) {
  return `${formatInstantDate(iso)} ${formatVacancyTime(iso)}`;
}

const formatDate = formatInstantDate;

// ─── Período (filtro de data) ────────────────────────────────────────────────

/** Formata um Date nos limites locais como YYYY-MM-DD (dia de Brasília do usuário). */
function ymd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

type Range = { from: string; to: string };

const PRESETS: { label: string; compute: () => Range }[] = [
  {
    label: "7 dias",
    compute: () => {
      const to = new Date();
      const from = new Date();
      from.setDate(from.getDate() - 6);
      return { from: ymd(from), to: ymd(to) };
    },
  },
  {
    label: "30 dias",
    compute: () => {
      const to = new Date();
      const from = new Date();
      from.setDate(from.getDate() - 29);
      return { from: ymd(from), to: ymd(to) };
    },
  },
  {
    label: "Este mês",
    compute: () => {
      const now = new Date();
      return { from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to: ymd(now) };
    },
  },
  { label: "Tudo", compute: () => ({ from: "", to: "" }) },
];

function DateRangeBar({
  range,
  onChange,
}: {
  range: Range;
  onChange: (r: Range) => void;
}) {
  const activePreset = PRESETS.find((p) => {
    const r = p.compute();
    return r.from === range.from && r.to === range.to;
  })?.label;

  return (
    <div className="flex flex-col lg:flex-row lg:items-end gap-3 mb-5">
      <div className="flex items-end gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-[#737373]">De</span>
          <input
            type="date"
            value={range.from}
            max={range.to || undefined}
            onChange={(e) => onChange({ ...range, from: e.target.value })}
            className="h-9 px-3 rounded-lg bg-[#f7f7f7] border-none text-sm text-[#1d1d1b] focus:outline-none focus:ring-2 focus:ring-[#eca826]/30"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-[#737373]">Até</span>
          <input
            type="date"
            value={range.to}
            min={range.from || undefined}
            onChange={(e) => onChange({ ...range, to: e.target.value })}
            className="h-9 px-3 rounded-lg bg-[#f7f7f7] border-none text-sm text-[#1d1d1b] focus:outline-none focus:ring-2 focus:ring-[#eca826]/30"
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            onClick={() => onChange(p.compute())}
            className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activePreset === p.label
                ? "bg-[#1d1d1b] text-white"
                : "bg-[#f7f7f7] text-[#737373] hover:text-[#1d1d1b]"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Transações (fluxo unificado) ────────────────────────────────────────────

const KIND_LABELS: Record<string, string> = {
  charge: "Cobrança",
  repasse: "Repasse ao freelancer",
  // Aparece nos DOIS lados: entrada é o que o contratante pagou (valor + taxa),
  // saída é o valor cheio que foi para o freelancer. O tipo da linha desfaz a
  // ambiguidade, e por isso o rótulo é o mesmo.
  gorjeta: "Gorjeta",
  bonus: "Bônus de avaliação",
  refund_admin_br: "Estorno · admin (bar/restaurante)",
  refund_admin_casa: "Estorno · admin (em casa)",
  refund_cancel: "Estorno · cancelamento",
  invoiced: INVOICED_LABEL,
  invoice_payment: "Fatura paga",
  subscription: "Plano de assinatura",
};

function providerLabel(provider: string | null) {
  if (!provider) return "—";
  if (provider === "openpix") return "Woovi";
  if (provider === "asaas") return "Asaas";
  // O faturado não passa por gateway: a vaga é liquidada na fatura.
  if (provider === "internal") return "Faturado";
  return provider;
}

/** O papel de quem está do outro lado, por tipo de movimento. */
const PARTY_ROLE: Record<FinanceTransaction["type"], string> = {
  entrada: "pagou",
  saida: "recebeu",
  estorno: "devolvido a",
};

/** O mesmo papel, escrito como rótulo de campo no detalhe. */
const PARTY_LABEL: Record<FinanceTransaction["type"], string> = {
  entrada: "Pago por",
  saida: "Recebido por",
  estorno: "Devolvido a",
};

function TypeBadge({ type }: { type: FinanceTransaction["type"] }) {
  const map = {
    entrada: { label: "Entrada", cls: "bg-green-500/10 text-green-600" },
    saida: { label: "Saída", cls: "bg-red-500/10 text-red-600" },
    estorno: { label: "Estorno", cls: "bg-[#eca826]/10 text-[#eca826]" },
  } as const;
  const { label, cls } = map[type];
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${cls}`}>
      {label}
    </span>
  );
}

type TxRow = {
  id: string;
  data: string;
  descricao: string;
  gateway: string;
  busca: string;
  raw: FinanceTransaction;
};

function mapTxToRow(t: FinanceTransaction): TxRow {
  return {
    id: t.id,
    data: formatInstant(t.createdAt),
    // O rótulo da API vem primeiro: no faturado ele diz que não é caixa.
    descricao: t.label ?? KIND_LABELS[t.kind] ?? t.kind,
    gateway: providerLabel(t.provider),
    // O nome entra na busca: procurar o repasse de alguém pelo nome é o caminho
    // mais curto quando chega "não recebi" no suporte.
    busca: `${t.vacancyId ?? ""} ${t.reference ?? ""} ${KIND_LABELS[t.kind] ?? t.kind} ${
      t.party ?? ""
    }`.trim(),
    raw: t,
  };
}

const TX_TYPES: { label: string; value: FinanceTransaction["type"] | undefined }[] = [
  { label: "Todas", value: undefined },
  { label: "Entradas", value: "entrada" },
  { label: "Saídas", value: "saida" },
  { label: "Estornos", value: "estorno" },
];

function TransactionsView({
  range,
  fixedType,
  fixedVacancyId,
}: {
  range: Range;
  /** Quando definido, trava o filtro de tipo (ex.: aba Estornos). */
  fixedType?: FinanceTransaction["type"];
  fixedVacancyId?: string;
}) {
  const [type, setType] = useState<FinanceTransaction["type"] | undefined>(fixedType);
  const [vacancyId, setVacancyId] = useState(fixedVacancyId ?? "");
  /** Transação cuja vaga está aberta no card de detalhes. */
  const [detalhe, setDetalhe] = useState<FinanceTransaction | null>(null);

  const filtrandoPorVaga = Boolean(vacancyId.trim());

  /**
   * Filtrar por VAGA ignora o período.
   *
   * O estorno de uma vaga acontece semanas depois da cobrança. Com o recorte
   * "Este mês" ligado, a tela mostrava só o estorno e escondia a entrada que o
   * originou — parecia dinheiro saindo do nada. Quem pede uma vaga específica
   * quer a história inteira dela, não o pedaço que cabe no mês.
   */
  const { data, isLoading, isFetching, isError, refetch } = useFinanceTransactions({
    from: filtrandoPorVaga ? undefined : range.from,
    to: filtrandoPorVaga ? undefined : range.to,
    type: fixedType ?? type,
    vacancyId: vacancyId.trim() || undefined,
  });

  const rows = useMemo(() => (data?.items ?? []).map(mapTxToRow), [data]);

  // A lista traz TODAS as situações (inclusive cobrança pendente/expirada e
  // repasse falho — importante para operação), mas o rodapé soma só o que
  // LIQUIDOU, senão os totais estouram e contradizem a Visão Geral (que usa
  // COMPLETED/REFUNDED para entradas e COMPLETED/PAID para saídas). A fatura
  // paga entra como `PAID`. O faturado (`isCash === false`) não é caixa: fica
  // fora das somas e aparece à parte, como na Visão Geral.
  const totals = useMemo(() => {
    const settled = (it: FinanceTransaction) =>
      it.type === "entrada"
        ? it.status === "COMPLETED" ||
          it.status === "REFUNDED" ||
          (it.kind === "invoice_payment" && it.status === "PAID")
        : it.type === "saida"
          ? it.status === "COMPLETED" || it.status === "PAID"
          : true; // estornos são registros de estorno já decididos
    const t = {
      entrada: 0,
      saida: 0,
      estorno: 0,
      foraDaSoma: 0,
      faturado: 0,
      faturadoCount: 0,
      creditoFatura: 0,
      creditoFaturaCount: 0,
      planosPagos: 0,
      planosPagosCount: 0,
      planosSemAtivar: 0,
      planosSemAtivarCount: 0,
    };
    for (const it of data?.items ?? []) {
      // Plano pago por Pix: dinheiro que JÁ entrou na Woovi, mas fora de "Entradas" (a
      // Visão Geral também o deixa de fora). Não é "não liquidado": conta à parte.
      if (it.kind === "subscription" && it.type === "entrada") {
        if (it.status === "PAID") {
          t.planosPagos += it.amountInCents;
          t.planosPagosCount += 1;
          continue;
        }
        if (it.status === "PAID_NOT_ACTIVATED") {
          t.planosSemAtivar += it.amountInCents;
          t.planosSemAtivarCount += 1;
          continue;
        }
      }
      // `isCash` é opcional (API anterior): só o `false` explícito é faturado.
      if (it.isCash === false) {
        if (it.type === "estorno") {
          t.creditoFatura += it.amountInCents;
          t.creditoFaturaCount += 1;
        } else if (it.status === "COMPLETED") {
          t.faturado += it.amountInCents;
          t.faturadoCount += 1;
        }
        continue;
      }
      if (settled(it)) t[it.type] += it.amountInCents;
      else t.foraDaSoma += 1;
    }
    return t;
  }, [data]);

  const columns = [
    {
      header: "Data",
      accessor: "data" as const,
      className: "hidden md:table-cell whitespace-nowrap",
      sortable: true,
      sortAccessor: (r: TxRow) => r.raw.createdAt,
    },
    { header: "Tipo", accessor: (r: TxRow) => <TypeBadge type={r.raw.type} /> },
    { header: "Descrição", accessor: "descricao" as const },
    { header: "Gateway", accessor: "gateway" as const, className: "hidden lg:table-cell" },
    {
      // Uma coluna só, com o verbo dizendo a direção: duas colunas ("quem pagou"
      // e "quem recebeu") ficariam vazias metade do tempo cada uma, e a tabela
      // já é larga.
      header: "Quem",
      accessor: (r: TxRow) => {
        if (!r.raw.party) return <span className="text-[#a3a3a3]">—</span>;
        return (
          <div className="leading-tight">
            <span className="text-sm text-[#1d1d1b]">{r.raw.party}</span>
            <span className="block text-[10px] uppercase tracking-wide text-[#a3a3a3]">
              {PARTY_ROLE[r.raw.type]}
            </span>
          </div>
        );
      },
      className: "hidden lg:table-cell",
    },
    {
      header: "Vaga",
      accessor: (r: TxRow) =>
        r.raw.vacancyId ? (
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setDetalhe(r.raw)}
              title="Abrir os detalhes da vaga"
              className="text-left text-xs font-medium text-[#1d1d1b] underline decoration-dotted hover:text-[#eca826] cursor-pointer"
            >
              {r.raw.vacancy?.serviceType ?? r.raw.vacancyId.slice(0, 8)}
            </button>
            <button
              onClick={() => setVacancyId(r.raw.vacancyId!)}
              title="Filtrar o fluxo desta vaga"
              className="font-mono text-[10px] text-[#a3a3a3] hover:text-[#eca826] cursor-pointer"
            >
              #{r.raw.vacancyId.slice(0, 8)}
            </button>
          </div>
        ) : (
          <span className="text-[#a3a3a3]">—</span>
        ),
    },
    {
      header: "Custo / Nosso",
      accessor: (r: TxRow) => {
        const v = r.raw.vacancy;
        if (!v || (v.freelancerAmountInCents == null && v.platformRevenueInCents == null)) {
          return <span className="text-[#a3a3a3]">—</span>;
        }
        return (
          <span className="whitespace-nowrap text-xs tabular-nums">
            <span className="text-[#737373]">
              {v.freelancerAmountInCents != null ? formatCurrency(v.freelancerAmountInCents) : "—"}
            </span>
            <span className="text-[#d4d4d4]"> / </span>
            <span className="font-medium text-green-700">
              {v.platformRevenueInCents != null ? formatCurrency(v.platformRevenueInCents) : "—"}
            </span>
          </span>
        );
      },
      className: "hidden xl:table-cell",
    },
    {
      header: "Valor",
      accessor: (r: TxRow) => {
        const sign = r.raw.type === "entrada" ? "+" : "−";
        const color =
          r.raw.type === "entrada"
            ? "text-green-600"
            : r.raw.type === "saida"
              ? "text-red-600"
              : "text-[#eca826]";
        return (
          <span className={`font-medium whitespace-nowrap ${color}`}>
            {sign} {formatCurrency(r.raw.amountInCents)}
          </span>
        );
      },
      sortable: true,
      sortAccessor: (r: TxRow) => r.raw.amountInCents,
    },
    {
      header: "Status",
      accessor: (r: TxRow) => {
        const s = TX_STATUS[r.raw.status] ?? {
          label: r.raw.status,
          cls: "bg-[#f7f7f7] text-[#737373]",
        };
        return (
          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${s.cls}`}>
            {s.label}
          </span>
        );
      },
    },
  ];

  const filters = (
    <div className="flex flex-wrap items-center gap-1.5">
      {!fixedType &&
        TX_TYPES.map((t) => (
          <button
            key={t.label}
            onClick={() => setType(t.value)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              type === t.value
                ? "bg-[#eca826] text-white"
                : "bg-[#f7f7f7] text-[#737373] hover:text-[#1d1d1b]"
            }`}
          >
            {t.label}
          </button>
        ))}
      {vacancyId && !fixedVacancyId && (
        <button
          onClick={() => setVacancyId("")}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#eca826]/10 text-[#eca826] hover:bg-[#eca826]/20"
        >
          <X className="w-3.5 h-3.5" /> Vaga {vacancyId.slice(0, 8)}
        </button>
      )}
      {/* Dizer que o período foi ignorado, e não só ignorá-lo: a barra de datas
          continua na tela, e sem este aviso ela estaria mentindo. */}
      {filtrandoPorVaga && (
        <span className="text-xs text-[#737373]">
          mostrando a vaga inteira, fora do período selecionado
        </span>
      )}
    </div>
  );

  if (isLoading && !data) {
    return (
      <div className="flex items-center justify-center h-[40vh]">
        <Loader2 className="h-8 w-8 animate-spin text-[#eca826]" />
      </div>
    );
  }

  // Erro não vira lista vazia nem rodapé com R$ 0,00.
  if (isError && !data) {
    return <LoadError what="as transações" onRetry={() => refetch()} />;
  }

  const footer = (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-[#737373]">
      <span>{rows.length} transações{data?.truncated ? " (limitado a 1000)" : ""}</span>
      <span className="text-green-600 font-medium">Entradas liquidadas {formatCurrency(totals.entrada)}</span>
      <span className="text-red-600 font-medium">Saídas liquidadas {formatCurrency(totals.saida)}</span>
      <span className="text-[#eca826] font-medium">Estornos {formatCurrency(totals.estorno)}</span>
      {totals.faturadoCount > 0 && (
        <span
          className="text-[#525252] font-medium"
          title="Vagas aceitas por empresas no faturado: venda, não caixa. O dinheiro entra quando a fatura é paga (linha 'Fatura … paga')."
        >
          Faturado (não é caixa) {formatCurrency(totals.faturado)}
        </span>
      )}
      {totals.creditoFaturaCount > 0 && (
        <span
          className="text-[#525252] font-medium"
          title="Estorno de vaga faturada: vira crédito na próxima fatura, não sai dinheiro."
        >
          Crédito em fatura (não é caixa) {formatCurrency(totals.creditoFatura)}
        </span>
      )}
      {totals.planosPagosCount > 0 && (
        <span
          className="text-[#525252] font-medium"
          title="Pix de upgrade ou mensalidade de plano, já pago na Woovi. Fica fora das Entradas, como na Visão Geral. Detalhes na aba Planos de assinatura."
        >
          {totals.planosPagosCount} plano{totals.planosPagosCount > 1 ? "s" : ""} pago{totals.planosPagosCount > 1 ? "s" : ""} ({formatCurrency(totals.planosPagos)}), fora das Entradas como na Visão Geral
        </span>
      )}
      {totals.planosSemAtivarCount > 0 && (
        <span
          className="text-red-600 font-medium"
          title="O Pix foi pago depois de a cobrança vencer ou ser cancelada: o dinheiro entrou, mas o plano NÃO foi ativado. Ativar o plano no admin ou devolver o Pix."
        >
          {totals.planosSemAtivarCount} Pix de plano pago sem o plano ativado ({formatCurrency(totals.planosSemAtivar)}): ativar à mão ou devolver
        </span>
      )}
      {totals.foraDaSoma > 0 && (
        <span>
          {totals.foraDaSoma} não liquidada{totals.foraDaSoma > 1 ? "s" : ""} (pendente, aguardando a fatura, em verificação, expirada ou falha) fora da soma
        </span>
      )}
    </div>
  );

  return (
    <>
      <DataTable
        columns={columns}
        data={rows}
        searchPlaceholder="Buscar por vaga, nome, referência…"
        searchKey="busca"
        filters={filters}
        footer={footer}
        isFetching={isFetching}
        defaultSort={{ index: 0, direction: "desc" }}
      />
      <TransacaoVagaDialog
        tx={detalhe}
        onClose={() => setDetalhe(null)}
        onFiltrarVaga={(id) => {
          setVacancyId(id);
          setDetalhe(null);
        }}
      />
    </>
  );
}

/**
 * A vaga por trás de uma transação.
 *
 * Os dados vêm junto com a própria linha (a API resolve a vaga na mesma
 * consulta), então abrir o card não dispara requisição nenhuma — dá para
 * clicar em várias seguidas sem esperar.
 */
function TransacaoVagaDialog({
  tx,
  onClose,
  onFiltrarVaga,
}: {
  tx: FinanceTransaction | null;
  onClose: () => void;
  onFiltrarVaga: (vacancyId: string) => void;
}) {
  const v = tx?.vacancy ?? null;

  /**
   * TODAS as movimentações da vaga — consulta própria, SEM filtro de tipo nem
   * de período.
   *
   * Reaproveitar a lista da tela era o caminho curto e estaria errado: com o
   * filtro em "Entradas", o extrato esconderia justamente o repasse e o
   * estorno, que é a queixa que originou esta tela.
   */
  const { data: doVaga, isLoading: carregandoLinha } = useFinanceTransactions(
    { vacancyId: tx?.vacancyId ?? undefined },
    { enabled: Boolean(tx?.vacancyId) },
  );

  // Da mais ANTIGA para a mais nova, ao contrário da tabela: extrato se lê na
  // ordem em que o dinheiro andou.
  const linhaDoTempo = useMemo(
    () =>
      (doVaga?.items ?? [])
        .slice()
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
    [doVaga],
  );

  return (
    <Dialog open={Boolean(tx)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogClose onClick={onClose} />
        <DialogHeader>
          <DialogTitle>{v?.serviceType ?? "Vaga"}</DialogTitle>
          <DialogDescription>
            {v ? (
              <>
                {v.module === "home-services" ? "Freela em Casa" : "Bares e Restaurantes"}
                {v.date ? ` · ${formatInstantDate(v.date)}` : ""}
              </>
            ) : (
              "Esta transação não está ligada a uma vaga."
            )}
          </DialogDescription>
        </DialogHeader>

        {tx && (
          <div className="space-y-4 text-sm">
            <div className="rounded-lg border border-[#e5e5e5] p-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#737373]">
                Transação
              </p>
              <Linha rotulo="Movimento" valor={<TypeBadge type={tx.type} />} />
              <Linha rotulo="Valor" valor={formatCurrency(tx.amountInCents)} />
              <Linha rotulo="Gateway" valor={providerLabel(tx.provider)} />
              <Linha rotulo="Data" valor={formatInstantDate(tx.createdAt)} />
              {tx.party && <Linha rotulo={PARTY_LABEL[tx.type]} valor={tx.party} />}
            </div>

            {v && (
              <div className="rounded-lg border border-[#e5e5e5] p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#737373]">
                  Economia da vaga
                </p>
                <Linha rotulo="Contratante" valor={v.contractorName ?? "—"} />
                <Linha rotulo="Freelancer" valor={v.providerName ?? "—"} />
                <Linha
                  rotulo="Valor do serviço"
                  valor={v.baseAmountInCents != null ? formatCurrency(v.baseAmountInCents) : "—"}
                />
                <Linha
                  rotulo="Repasse ao freelancer"
                  valor={
                    v.freelancerAmountInCents != null
                      ? formatCurrency(v.freelancerAmountInCents)
                      : "—"
                  }
                />
                <Linha
                  rotulo="Nossa receita"
                  valor={
                    v.platformRevenueInCents != null ? (
                      <strong className="text-green-700">
                        {formatCurrency(v.platformRevenueInCents)}
                      </strong>
                    ) : (
                      "—"
                    )
                  }
                />
                {/* A receita é a taxa da vaga, ANTES da taxa do gateway — a
                    mesma conta do KPI de lucro no topo, que desconta o gateway
                    uma vez só, no total. */}
                <p className="mt-2 text-xs text-[#a3a3a3]">
                  Receita = taxa de serviço (já com o desconto do plano) + taxa Pix, antes da
                  taxa do gateway. Custo = repasse real ao freelancer.
                </p>
              </div>
            )}
          </div>
        )}

        {carregandoLinha && tx?.vacancyId && (
          <p className="text-xs text-[#737373]">Carregando as movimentações desta vaga…</p>
        )}

        {linhaDoTempo.length > 0 && (
          <div className="rounded-lg border border-[#e5e5e5] p-3">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#737373]">
              Movimentações desta vaga ({linhaDoTempo.length})
            </p>
            <ol>
              {linhaDoTempo.map((t, i) => {
                const cor =
                  t.type === "entrada"
                    ? "#16A34A"
                    : t.type === "saida"
                      ? "#DC2626"
                      : "#eca826";
                const sinal = t.type === "entrada" ? "+" : "−";
                const atual = t.id === tx?.id;
                const ultimo = i === linhaDoTempo.length - 1;
                return (
                  <li key={t.id} className="relative flex gap-3 pb-3 last:pb-0">
                    {!ultimo && (
                      <span className="absolute left-[5px] top-3.5 bottom-0 w-px bg-[#e5e5e5]" />
                    )}
                    <span
                      style={{ background: cor }}
                      className="relative z-10 mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`text-sm ${atual ? "font-semibold text-[#1d1d1b]" : "text-[#1d1d1b]"}`}
                        >
                          {KIND_LABELS[t.kind] ?? t.kind}
                          {/* Marca a linha que o usuário clicou: sem isso ele
                              perde o próprio lugar dentro do extrato. */}
                          {atual && (
                            <span className="ml-2 text-[10px] font-semibold uppercase tracking-wide text-[#eca826]">
                              esta
                            </span>
                          )}
                        </span>
                        <span
                          style={{ color: cor }}
                          className="whitespace-nowrap text-sm font-medium tabular-nums"
                        >
                          {sinal} {formatCurrency(t.amountInCents)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#737373]">
                        {formatInstant(t.createdAt)}
                        {" · "}
                        {(TX_STATUS[t.status]?.label ?? t.status)}
                        {t.provider ? ` · ${providerLabel(t.provider)}` : ""}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        <DialogFooter>
          {tx?.vacancyId && (
            <Button
              variant="outline"
              onClick={() => onFiltrarVaga(tx.vacancyId!)}
              className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]"
            >
              Ver o fluxo desta vaga
            </Button>
          )}
          <Button onClick={onClose}>Fechar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <span className="text-[#737373]">{rotulo}</span>
      <span className="text-right text-[#1d1d1b]">{valor}</span>
    </div>
  );
}

// Tradução dos status crus da API. Nos ESTORNOS o campo status carrega o TIPO
// de estorno (FULL/PARTIAL_50/NONE) — rotulado de acordo. Os status só de
// repasse (retido aguardando a fatura, crédito em verificação) vêm do módulo
// único dos status de repasse.
const TX_STATUS: Record<string, { label: string; cls: string }> = {
  AWAITING_INVOICE: REPASSE_STATUS_BADGES.AWAITING_INVOICE,
  CREDIT_UNKNOWN: REPASSE_STATUS_BADGES.CREDIT_UNKNOWN,
  COMPLETED: { label: "Concluído", cls: "bg-green-50 text-green-700" },
  PAID: { label: "Pago", cls: "bg-green-50 text-green-700" },
  PENDING: { label: "Pendente", cls: "bg-amber-50 text-amber-700" },
  PROCESSING: { label: "Processando", cls: "bg-amber-50 text-amber-700" },
  FAILED: { label: "Falhou", cls: "bg-red-50 text-red-700" },
  EXPIRED: { label: "Expirado", cls: "bg-[#f7f7f7] text-[#737373]" },
  CANCELLED: { label: "Cancelado", cls: "bg-[#f7f7f7] text-[#737373]" },
  REFUNDED: { label: "Estornado", cls: "bg-[#eca826]/10 text-[#b07708]" },
  FULL: { label: "Estorno integral", cls: "bg-[#eca826]/10 text-[#b07708]" },
  PARTIAL_50: { label: "Estorno 50%", cls: "bg-[#eca826]/10 text-[#b07708]" },
  NONE: { label: "Sem estorno", cls: "bg-[#f7f7f7] text-[#737373]" },
};

// ─── Legado: Pagamentos (endpoint antigo, sem filtro de data) ────────────────

const LEGACY_PAYMENT_STATUS: Record<string, string> = {
  COMPLETED: "Pago",
  PENDING: "Pendente",
  REFUNDED: "Estornado",
  EXPIRED: "Expirado",
  FAILED: "Falhou",
};

/** Meio do pagamento, em português. "Fatura" = liquidado na fatura (não é caixa). */
const PAYMENT_METHOD_LABEL: Record<string, string> = {
  PIX: "Pix",
  INVOICE: "Fatura",
  WALLET: "Carteira",
  CREDIT_CARD: "Cartão de crédito",
  DEBIT_CARD: "Cartão de débito",
  BOLETO: "Boleto",
};

function mapPaymentToRow(p: PaymentItem) {
  const hasBreakdown = (p.serviceAmountInCents ?? 0) > 0;
  // Faturado: a vaga foi liquidada na fatura, o dinheiro entra quando ela for paga.
  const invoiced = p.method === "INVOICE";
  return {
    id: p.id,
    freelancer: p.correlationId.slice(0, 12),
    empresa: p.companyName ?? "—",
    meio: p.method ? (PAYMENT_METHOD_LABEL[p.method] ?? p.method) : "—",
    busca: `${p.companyName ?? ""} ${p.correlationId} ${p.vacancyId ?? ""}`,
    valor: formatCurrency(p.value),
    valorServico: hasBreakdown ? formatCurrency(p.serviceAmountInCents) : "—",
    taxa: hasBreakdown ? formatCurrency(p.value - p.serviceAmountInCents) : "—",
    tipo: invoiced ? INVOICED_LABEL : "Diária",
    data: formatDate(p.createdAt),
    status:
      invoiced && p.status === "COMPLETED"
        ? "Faturado"
        : (LEGACY_PAYMENT_STATUS[p.status] ?? p.status),
    raw: p,
  };
}

/** Erro de leitura: nunca vira tabela vazia nem R$ 0,00. */
function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-[#e5e5e5] p-4 text-sm text-[#1d1d1b]">
      <p>{`Não conseguimos carregar ${what}.`}</p>
      <Button variant="outline" size="sm" onClick={onRetry} className="mt-3">
        Tentar de novo
      </Button>
    </div>
  );
}

/** "Atualizar" da aba Pagamentos (lida inteira, sem recarga periódica). */
function RefreshButton({ onClick, busy }: { onClick: () => void; busy: boolean }) {
  return (
    <Button variant="outline" size="sm" onClick={onClick} disabled={busy}>
      <RotateCcw className={`w-3.5 h-3.5 mr-1.5 ${busy ? "animate-spin" : ""}`} aria-hidden="true" />
      Atualizar
    </Button>
  );
}

/**
 * Aba Pagamentos. O hook mora aqui (não na página): a lista só é lida com a aba
 * aberta, de novo a cada vez que a aba abre e no "Atualizar" (`useAdminPayments`).
 */
function PaymentsTab() {
  const { data: payments, isLoading, isFetching, isError, refetch } = useAdminPayments();
  if (isLoading && !payments) {
    return (
      <div className="flex items-center justify-center h-[40vh]">
        <Loader2 className="h-8 w-8 animate-spin text-[#eca826]" />
      </div>
    );
  }
  if (isError && !payments) return <LoadError what="os pagamentos" onRetry={() => refetch()} />;

  const rows = (payments ?? []).map(mapPaymentToRow);
  type PaymentRow = (typeof rows)[number];
  const columns: Column<PaymentRow>[] = [
    { header: "Empresa", accessor: "empresa", mobile: "title" },
    { header: "Meio", accessor: "meio" },
    { header: "Valor", accessor: "valor" },
    { header: "Valor do serviço", accessor: "valorServico", className: "hidden lg:table-cell" },
    { header: "Taxa", accessor: "taxa", className: "hidden lg:table-cell" },
    { header: "Tipo", accessor: "tipo", className: "hidden lg:table-cell" },
    { header: "Data", accessor: "data", className: "hidden md:table-cell" },
    {
      header: "Status",
      accessor: (row) => (
        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
          row.status === "Pago"
            ? "bg-green-500/10 text-green-500"
            : row.status === "Faturado"
              ? "bg-[#f7f7f7] text-[#525252]"
              : "bg-[#eca826]/10 text-[#eca826]"
        }`}>
          {row.status}
        </span>
      ),
    },
    { header: "ID", accessor: "freelancer", className: "hidden lg:table-cell" },
  ];
  return (
    <DataTable
      columns={columns}
      data={rows}
      searchPlaceholder="Buscar por empresa, vaga ou ID…"
      searchKey="busca"
      filters={<RefreshButton onClick={() => refetch()} busy={isFetching} />}
      isFetching={isFetching}
    />
  );
}

// ─── Página ──────────────────────────────────────────────────────────────────


// ─── Guia de leitura (linguagem de negócio, para quem não vive no painel) ────

function FinanceGuideDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const items: { title: string; text: string }[] = [
    {
      title: "Quanto a Freela ganhou? → Lucro (pela data do serviço)",
      text: "É o que a Freela ganhou com os serviços feitos no período (o dia da vaga, não o dia em que a empresa contratou): a taxa das vagas e as mensalidades de plano pagas, menos o que a Freela pagou do bolso (vaga com cupom ou cortesia, serviço que não vai ser cobrado porque a fatura foi cancelada), a tarifa do Pix (R$ 0,85 por Pix) e os bônus pagos.",
    },
    {
      title: "Entradas NÃO é o que a Freela ganhou",
      text: "É todo o dinheiro que passou pela plataforma: inclui a fatia que pertence ao freelancer (repasse) e pagamentos que depois foram devolvidos. Serve para medir o volume de vendas, não o ganho.",
    },
    {
      title: "Líquido no período (caixa da Woovi)",
      text: "Quanto entrou na conta da Woovi menos quanto saiu dela no período. Pagamento com saldo da carteira e estorno que virou crédito na carteira não contam: o dinheiro não entrou nem saiu da Woovi nesse momento. Depósito e saque da carteira, mensalidade e gorjeta contam. Ainda sem as tarifas da própria Woovi: quem confirma de vez é o extrato da Woovi.",
    },
    {
      title: "Do cálculo antigo ao caixa da Woovi",
      text: "Mostra por que o Líquido mudou. Parte do cálculo antigo (entradas − saídas − estornos) e, linha por linha, desfaz o que não mexe na Woovi (crédito na carteira, cartão, fatura paga por fora) e põe o que mexe e o cálculo antigo não via (depósito e saque da carteira, mensalidade, gorjeta). Chega ao mesmo número do card Líquido.",
    },
    {
      title: "Sobra livre na Woovi",
      text: "Não é o saldo: é o que sobra dele. O saldo guarda dinheiro que não é da Freela: o crédito das empresas na carteira, os repasses que ainda vão para os freelancers e as vagas pagas que ficaram paradas (sem repasse nem estorno). Tirando isso, sobra o que a Freela pode usar (no máximo). Repasse com falha só conta como dívida se ainda é devido: valor zero, vaga que não existe mais, vaga já paga ao mesmo freelancer ou repasse repetido aparecem embaixo, em 'Fora da soma'.",
    },
    {
      title: "Estornos",
      text: "Devoluções a contratantes (vaga cancelada, falta do freelancer etc.), inclusive as feitas manualmente direto na Woovi. Cada estorno também está dentro das Entradas. O Líquido só desconta o que voltou por Pix para a empresa: o que virou crédito na carteira continua na Woovi.",
    },
    {
      title: "Saldos Woovi/Asaas (ao vivo)",
      text: "Quanto há AGORA nas contas da Woovi e da Asaas. Não fecham com Entradas − Saídas do período: cartão e boleto demoram a cair na conta e há movimentos feitos fora do painel.",
    },
    {
      title: "O período",
      text: "A tela abre em 'Este mês'. O filtro 'Tudo' soma desde o início, incluindo o piloto de maio/2026 — bom para histórico, ruim para acompanhar o mês. Entradas, Saídas, Estornos e Líquido contam no dia em que o dinheiro entrou ou saiu (o Pix da vaga conta no dia em que a cobrança foi gerada, quase sempre o mesmo dia do pagamento; depósito e saque da carteira, no dia da confirmação). Lucro e Faturado contam pelo dia do serviço (o dia da vaga, em Brasília); no Lucro, mensalidade, tarifa do Pix e bônus contam no dia do pagamento.",
    },
    {
      title: "Aba Transações",
      text: "Lista TODAS as movimentações, inclusive cobranças que expiraram sem pagamento e repasses que falharam (importante para operação). O rodapé soma só o que liquidou de verdade; o faturado aparece à parte.",
    },
    {
      title: "Retido aguardando fatura",
      text: "Em empresa faturada, o freelancer recebe quando a fatura é paga. Este é o dinheiro que está esperando. Se a empresa não pagar, a Freela paga no teto de cada pagamento (a data e a conta estão na lista da aba Pagamentos aos freelancers): o card 'A Freela paga em até 2 dias…' da aba Pagamentos aos freelancers mostra quanto vai sair nas próximas 48 horas.",
    },
    {
      title: "Faturado no período (pela data do serviço)",
      text: "Vagas do faturado cujo serviço foi no período (o dia da vaga, não o dia do aceite): é venda, não dinheiro em conta. O dinheiro entra quando a fatura é paga. A aba Empresas faturadas mostra cada empresa, o próximo fechamento e o que já foi aceito; a aba Faturas, as faturas fechadas.",
    },
  ];
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogClose onClick={onClose} />
        <DialogHeader>
          <DialogTitle>Como ler estes números</DialogTitle>
          <DialogDescription>
            Guia rápido dos cards do Financeiro. Em cada card, toque no nome de uma linha para ver o que ela é e de onde vem.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          {items.map((it) => (
            <div key={it.title} className="rounded-lg bg-[#f7f7f7] p-3">
              <p className="text-sm font-semibold text-[#1d1d1b]">{it.title}</p>
              <p className="mt-1 text-sm text-[#737373]">{it.text}</p>
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]">Fechar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function FinanceiroPage() {
  // Área controlada por permissão (FINANCE); sem ela, volta para o dashboard.
  const { isChecking: isAreaChecking, allowed: isAreaAllowed } = useAreaGuard("FINANCE");
  const [tab, setTab] = useState<Tab>("Visão Geral");
  // Lido no cliente (sem `useSearchParams`, que pediria um Suspense na página).
  useEffect(() => {
    const aba = new URLSearchParams(window.location.search).get("aba");
    const fromQuery = aba ? TAB_BY_QUERY[aba] : undefined;
    if (fromQuery) setTab(fromQuery);
  }, []);
  const [guideOpen, setGuideOpen] = useState(false);
  // Default "Este mês": o acumulado desde sempre (preset "Tudo") inclui o
  // piloto de maio/2026 e induzia leitura de "números altos demais".
  const [range, setRange] = useState<Range>(
    () => (PRESETS.find((p) => p.label === "Este mês") ?? PRESETS[PRESETS.length - 1]).compute(),
  );

  // "Ver faturas" da aba Empresas faturadas: a aba Faturas abre filtrada pela empresa.
  const [invoiceCompany, setInvoiceCompany] = useState<InvoiceCompanyFilter | null>(null);

  const {
    data: summary,
    isLoading: loadingSummary,
    isFetching: fetchingSummary,
    isError: summaryError,
    refetch: refetchSummary,
  } = useFinanceSummary({ from: range.from, to: range.to });
  // Com as linhas da API, o "A receber" vira um card aberto em linhas (sem o card fechado repetido).
  const receivableOpened = Boolean(summary?.breakdown?.receber);

  const usesDateRange = FINANCE_TABS.includes(tab);
  const periodLabel =
    range.from || range.to
      ? `Período: ${range.from ? formatVacancyDateLabel(range.from) : "início"} → ${range.to ? formatVacancyDateLabel(range.to) : "hoje"}`
      : "Período: todo o histórico";

  if (isAreaChecking || !isAreaAllowed) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Loader2 className="h-10 w-10 animate-spin text-[#eca826]" />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Financeiro"
        description="Saldo ao vivo, fluxo de caixa e transações por vaga"
        action={
          <Button
            variant="outline"
            onClick={() => setGuideOpen(true)}
            className="border-[#e5e5e5] text-[#1d1d1b] hover:bg-[#f7f7f7] font-medium"
          >
            <HelpCircle className="w-4 h-4 mr-2" />
            Como ler estes números
          </Button>
        }
      />
      <FinanceGuideDialog open={guideOpen} onClose={() => setGuideOpen(false)} />

      {/* Seções como botões com aria-pressed (não é um tablist completo, sem tabpanel/setas). */}
      <div role="group" aria-label="Seções do Financeiro" className="flex gap-1.5 mb-6 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
              tab === t ? "bg-[#eca826] text-white" : "bg-[#f7f7f7] text-[#737373] hover:text-[#1d1d1b]"
            }`}
          >
            {t}
            <WhenQueryClient>
              <FinanceTabCount tab={t} active={tab === t} />
            </WhenQueryClient>
          </button>
        ))}
      </div>

      {usesDateRange && <DateRangeBar range={range} onChange={setRange} />}

      {tab === "Visão Geral" && (
        <div className="space-y-6">
          {loadingSummary && !summary ? (
            <div className="flex items-center justify-center h-[40vh]">
              <Loader2 className="h-10 w-10 animate-spin text-[#eca826]" />
            </div>
          ) : summaryError && !summary ? (
            // Erro não vira R$ 0,00 nos cards.
            <LoadError what="o resumo financeiro" onRetry={() => refetchSummary()} />
          ) : (
            <>
              {/* Saldo AO VIVO dos gateways */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-sm font-semibold text-[#1d1d1b]">Saldo em conta</span>
                  <span className="inline-flex items-center gap-1 text-xs text-green-600">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" /> ao vivo
                  </span>
                </div>
                <div
                  className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${receivableOpened ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}
                >
                  <KpiCard
                    title="Saldo Woovi (OpenPix)"
                    value={formatCurrencyNullable(summary?.saldoWooviCents ?? null)}
                    icon={Wallet}
                    help="Dinheiro parado AGORA na conta do gateway de PIX (consulta ao vivo). Não é a soma dos cards abaixo: inclui liquidações em trânsito e movimentos feitos direto na Woovi."
                  />
                  <KpiCard
                    title="Saldo Asaas"
                    value={formatCurrencyNullable(summary?.saldoAsaasCents ?? null)}
                    icon={Landmark}
                    help="Dinheiro parado AGORA na conta do gateway de cartão/boleto (consulta ao vivo). Cartão e boleto demoram dias para liquidar, então oscila em relação às vendas."
                  />
                  <KpiCard
                    title="Saldo total"
                    value={formatCurrencyNullable(summary?.saldoTotalCents ?? null)}
                    icon={PiggyBank}
                    help="Woovi + Asaas somados. É quanto a plataforma tem em conta neste instante — não confundir com lucro."
                  />
                  {!receivableOpened && (
                    <KpiCard
                      title="A receber (faturado)"
                      value={formatCurrencyNullable(summary?.receivableCents ?? null)}
                      icon={FileClock}
                      iconColor="text-[#b45309]"
                      meta="faturas em aberto + ainda não faturado"
                      help="Quanto as empresas do faturado devem AGORA: faturas emitidas e não pagas, mais os serviços realizados que ainda vão para a próxima fatura. Não é dinheiro em conta. Detalhe na aba Faturas."
                      details={
                        summary?.calc?.receivable
                          ? {
                              calc: summary.calc.receivable,
                              source: "Faturas emitidas e não pagas e o livro do faturado ainda sem fatura.",
                            }
                          : undefined
                      }
                    />
                  )}
                </div>
                {summary?.breakdown && <BalanceBreakdownGrid breakdown={summary.breakdown} />}
              </div>

              {/* Fluxo no período */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-sm font-semibold text-[#1d1d1b]">Fluxo no período</span>
                  <span className="text-xs text-[#737373]">{periodLabel}</span>
                  {fetchingSummary && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#eca826]" />}
                </div>
                {summary?.breakdown ? (
                  <>
                    <p className="mb-3 text-xs text-[#737373]">
                      Cada card mostra as linhas que formam o número dele. Toque no nome de uma linha
                      para ver o que ela é e de onde vem.
                    </p>
                    <FlowBreakdownGrid
                      breakdown={summary.breakdown}
                      lucroLabel={summary.lucroLabel ?? "Lucro (taxa da plataforma)"}
                    />
                  </>
                ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <KpiCard
                    title="Entradas (bruto transacionado)"
                    value={formatCurrency(summary?.entradasCents ?? 0)}
                    icon={TrendingUp}
                    iconColor="text-green-600"
                    meta={`${summary?.entradasCount ?? 0} pagamentos · inclui repasse e estornados`}
                    help="Tudo que os contratantes PAGARAM no período. A maior parte não é nossa: inclui a fatia que vai para o freelancer (repasse) e pagamentos que depois foram devolvidos (estornos). Para saber quanto a empresa ganhou, olhe o card Lucro."
                    details={
                      summary?.calc?.entradas
                        ? {
                            calc: summary.calc.entradas,
                            source: "Pagamentos recebidos no período (o faturado fica de fora) e faturas pagas, pela data do pagamento.",
                          }
                        : undefined
                    }
                  />
                  <KpiCard
                    title="Saídas (repasses + bônus)"
                    value={formatCurrency(summary?.saidasCents ?? 0)}
                    icon={TrendingDown}
                    iconColor="text-red-600"
                    meta={`${summary?.saidasCount ?? 0} transações`}
                    help="Dinheiro que saiu para freelancers no período: repasses pagos + bônus. Não inclui estornos (card próprio). Pagamentos aguardando a fatura da empresa só entram quando saem."
                    details={{
                      calc:
                        summary?.calc?.saidas ??
                        `repasses + bônus pagos no período = ${formatCurrency(summary?.saidasCents ?? 0)} (${summary?.saidasCount ?? 0} transações)`,
                      source: "Repasses concluídos aos freelancers e bônus de avaliação pagos no período.",
                    }}
                  />
                  <KpiCard
                    title="Estornos"
                    value={formatCurrency(summary?.estornosCents ?? 0)}
                    icon={RotateCcw}
                    iconColor="text-[#eca826]"
                    meta={`${summary?.estornosCount ?? 0} pagamentos estornados (inclui manuais)`}
                    help="Pagamentos devolvidos aos contratantes no período (vaga cancelada, no-show etc.), inclusive estornos feitos manualmente direto na Woovi. Esses valores aparecem nas Entradas e são descontados aqui."
                    details={
                      summary?.calc?.estornos
                        ? {
                            calc: summary.calc.estornos,
                            source: "Pagamentos estornados no período; no faturado o estorno vira crédito na fatura.",
                          }
                        : undefined
                    }
                  />
                  <KpiCard
                    title="Líquido no período"
                    value={formatCurrency(
                      (summary?.entradasCents ?? 0) -
                        (summary?.saidasCents ?? 0) -
                        (summary?.estornosCents ?? 0),
                    )}
                    icon={PiggyBank}
                    iconColor={
                      (summary?.entradasCents ?? 0) -
                        (summary?.saidasCents ?? 0) -
                        (summary?.estornosCents ?? 0) >=
                      0
                        ? "text-green-600"
                        : "text-red-600"
                    }
                    meta="entradas − saídas − estornos"
                    help="O que sobrou no caixa das operações do período: entrou, menos o que foi para freelancers, menos o que foi devolvido. Ainda não desconta a tarifa do gateway (~R$ 0,85 por PIX) — esta já está abatida no Lucro."
                    details={{
                      calc:
                        summary?.calc?.liquido ??
                        `entradas ${formatCurrency(summary?.entradasCents ?? 0)} − saídas ${formatCurrency(summary?.saidasCents ?? 0)} − estornos ${formatCurrency(summary?.estornosCents ?? 0)} = ${formatCurrency(
                          (summary?.entradasCents ?? 0) -
                            (summary?.saidasCents ?? 0) -
                            (summary?.estornosCents ?? 0),
                        )}`,
                      source: "Os cards Entradas, Saídas e Estornos deste período.",
                    }}
                  />
                  <KpiCard
                    title="Faturado no período (não é caixa)"
                    value={
                      summary?.invoicedCents === undefined
                        ? "Indisponível"
                        : formatCurrency(summary.invoicedCents)
                    }
                    icon={Receipt}
                    iconColor="text-[#525252]"
                    meta={`${summary?.invoicedCount ?? 0} vagas aceitas no faturado · entra no caixa quando a fatura é paga`}
                    help="Vagas aceitas por empresas no faturado no período: é venda, não dinheiro em conta. Fica fora das Entradas; quando a fatura é paga, o valor pago entra nas Entradas. As empresas estão na aba Empresas faturadas."
                    details={
                      summary?.invoicedCents === undefined
                        ? undefined
                        : {
                            calc:
                              summary.calc?.invoiced ??
                              `soma de ${summary.invoicedCount ?? 0} vagas aceitas no faturado no período = ${formatCurrency(summary.invoicedCents)}`,
                            source: "Pagamentos faturados (INVOICE) concluídos no aceite, pela data de criação no período.",
                          }
                    }
                  />
                  <KpiCard
                    title={summary?.lucroLabel ?? "Lucro (taxa da plataforma)"}
                    value={formatCurrency(summary?.lucroCents ?? 0)}
                    icon={DollarSign}
                    iconColor={(summary?.lucroCents ?? 0) >= 0 ? "text-green-600" : "text-red-600"}
                    meta={`taxa − gateway (${formatCurrency(summary?.gatewayFeesCents ?? 0)}) − bônus`}
                    help="A RECEITA da plataforma no período: soma das nossas taxas de serviço nas vagas pagas, menos a tarifa do gateway e os bônus que pagamos. Se a pergunta é 'quanto a empresa ganhou?', o número é este."
                    details={
                      summary?.calc?.lucro
                        ? {
                            calc: summary.calc.lucro,
                            source: "Por competência: a taxa das vagas contratadas no período, faturadas inclusive (antes de a fatura ser paga).",
                          }
                        : undefined
                    }
                  />
                </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {tab === "Transações" && <TransactionsView range={range} />}

      {tab === "Pagamentos" && <PaymentsTab />}

      {tab === "Pagamentos aos freelancers" && <FreelancerPayoutsView />}

      {tab === "Empresas faturadas" && (
        <BillingCompaniesView
          onSeeInvoices={(company) => {
            setInvoiceCompany(company);
            setTab("Faturas");
          }}
        />
      )}

      {tab === "Faturas" && (
        <InvoicesView
          company={invoiceCompany}
          onClearCompany={() => setInvoiceCompany(null)}
          onSeeHeld={() => setTab("Pagamentos aos freelancers")}
        />
      )}

      {tab === "Notas fiscais" && <FiscalDocumentsView />}

      {tab === "Saldo Asaas" && <AsaasBalanceView />}

      {tab === "Planos de assinatura" && <PlansView range={range} />}

      {tab === "Estornos & Cancelamentos" && (
        <TransactionsView range={range} fixedType="estorno" />
      )}
    </div>
  );
}

/** Rótulo curto de um dia YYYY-MM-DD (dd/mm) para o cabeçalho do período. */
function formatVacancyDateLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split("-");
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}
