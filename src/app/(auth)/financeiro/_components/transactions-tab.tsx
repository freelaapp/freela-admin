"use client";

/**
 * Abas Transações e Estornos do Financeiro. A lista vem em páginas e as somas numa rota própria,
 * sobre tudo o que os filtros pegam. O gancho mora aqui: só lê com a aba aberta.
 */
import { useState } from "react";
import { X } from "lucide-react";

import { type Column } from "@/components/shared/data-table";
import { ServerDataTable, type ServerFilter } from "@/components/shared/server-data-table";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatInstantDate, formatVacancyTime } from "@/lib/date.utils";
import { REPASSE_STATUS_BADGES } from "@/modules/admin/application/repasse-status-presentation";
import {
  REFUND_KINDS,
  TRANSACTION_KINDS,
  useTransactionsList,
  useVacancyTransactions,
  type TransactionType,
} from "@/modules/admin/application/use-admin-finance";
import type { FinanceTransaction } from "@/modules/admin/infrastructure/admin-api";
import { formatCount, type ListNoun } from "@/modules/shared/domain/server-list-texts";

const INVOICED_LABEL = "Faturado (não é entrada de caixa)";

function formatCurrency(cents: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}

function formatInstant(iso: string) {
  return `${formatInstantDate(iso)} ${formatVacancyTime(iso)}`;
}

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
    entrada: { label: "Entrada", cls: "bg-green-500/10 text-green-800" },
    saida: { label: "Saída", cls: "bg-red-500/10 text-red-700" },
    estorno: { label: "Estorno", cls: "bg-[#eca826]/10 text-[#8a5300]" },
  } as const;
  const { label, cls } = map[type];
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${cls}`}>
      {label}
    </span>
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

const NOUN: ListNoun = { one: "transação", many: "transações", gender: "f", the: "as transações" };
const REFUND_NOUN: ListNoun = { one: "estorno", many: "estornos", gender: "m", the: "os estornos" };

const TYPE_FILTER: ServerFilter = {
  kind: "chips",
  key: "type",
  label: "Tipo",
  allLabel: "Todas",
  options: [
    { value: "entrada", label: "Entradas" },
    { value: "saida", label: "Saídas" },
    { value: "estorno", label: "Estornos" },
  ],
};

const kindFilter = (kinds: readonly string[]): ServerFilter => ({
  kind: "select",
  key: "kind",
  label: "O que é",
  allLabel: "Tudo",
  options: kinds.map((value) => ({ value, label: KIND_LABELS[value] })),
});

const VACANCY_FILTER: ServerFilter = {
  kind: "custom",
  keys: ["vacancyId"],
  label: "Vaga",
  describe: (filters) => filters.vacancyId?.slice(0, 8) ?? null,
  render: ({ filters, setFilters }) => (
    <button
      type="button"
      aria-label={`Tirar o filtro da vaga ${filters.vacancyId.slice(0, 8)}`}
      onClick={() => setFilters({ vacancyId: undefined })}
      className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-[#eca826]/10 px-3 text-xs font-medium text-[#8a5300] hover:bg-[#eca826]/20 md:min-h-9"
    >
      <X aria-hidden className="h-3.5 w-3.5" /> Vaga {filters.vacancyId.slice(0, 8)}
    </button>
  ),
};

/** Botão dentro da linha: 44 px no celular. */
const ROW_BUTTON = "min-h-11 cursor-pointer md:min-h-0";

const columnsFor = (
  openVacancy: (tx: FinanceTransaction) => void,
  filterVacancy: (vacancyId: string) => void,
): Column<FinanceTransaction>[] => [
  {
    header: "Data",
    sortKey: "createdAt",
    sortLabels: { asc: "Mais antigas primeiro", desc: "Mais novas primeiro" },
    className: "whitespace-nowrap",
    accessor: (t) => formatInstant(t.createdAt),
  },
  { header: "Tipo", accessor: (t) => <TypeBadge type={t.type} /> },
  // O rótulo da API vem primeiro: no faturado ele diz que não é caixa.
  { header: "Descrição", mobile: "title", accessor: (t) => t.label ?? KIND_LABELS[t.kind] ?? t.kind },
  {
    header: "Por onde passou",
    mobile: "more",
    className: "hidden lg:table-cell",
    accessor: (t) => providerLabel(t.provider),
  },
  {
    // Uma coluna só, com o verbo dizendo a direção: duas colunas ("quem pagou"
    // e "quem recebeu") ficariam vazias metade do tempo cada uma, e a tabela
    // já é larga.
    header: "Quem",
    accessor: (t) => {
      if (!t.party) return <span className="text-[#737373]">—</span>;
      return (
        <div className="leading-tight">
          <span className="text-sm text-[#1d1d1b]">{t.party}</span>
          <span className="block text-[10px] uppercase tracking-wide text-[#737373]">{PARTY_ROLE[t.type]}</span>
        </div>
      );
    },
  },
  {
    header: "Vaga",
    accessor: (t) =>
      t.vacancyId ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openVacancy(t)}
            title="Abrir os detalhes da vaga"
            className={`text-left text-xs font-medium text-[#1d1d1b] underline decoration-dotted hover:text-[#8a5300] ${ROW_BUTTON}`}
          >
            {t.vacancy?.serviceType ?? t.vacancyId.slice(0, 8)}
          </button>
          <button
            type="button"
            onClick={() => filterVacancy(t.vacancyId!)}
            title="Filtrar o fluxo desta vaga"
            className={`font-mono text-[10px] text-[#737373] hover:text-[#8a5300] ${ROW_BUTTON}`}
          >
            #{t.vacancyId.slice(0, 8)}
          </button>
        </div>
      ) : (
        <span className="text-[#737373]">—</span>
      ),
  },
  {
    header: "Custo / Nosso",
    headerTitle:
      "Custo = repasse ao freelancer. Nosso = taxa de serviço (com o desconto do plano) + taxa Pix, antes da taxa do gateway. Fonte: os valores gravados na vaga.",
    mobile: "more",
    className: "hidden xl:table-cell",
    accessor: (t) => {
      const v = t.vacancy;
      if (!v || (v.freelancerAmountInCents == null && v.platformRevenueInCents == null)) {
        return <span className="text-[#737373]">—</span>;
      }
      return (
        <span className="whitespace-nowrap text-xs tabular-nums">
          <span className="text-[#525252]">
            {v.freelancerAmountInCents != null ? formatCurrency(v.freelancerAmountInCents) : "—"}
          </span>
          <span className="text-[#737373]"> / </span>
          <span className="font-medium text-green-700">
            {v.platformRevenueInCents != null ? formatCurrency(v.platformRevenueInCents) : "—"}
          </span>
        </span>
      );
    },
  },
  {
    header: "Valor",
    accessor: (t) => {
      const color = t.type === "entrada" ? "text-green-700" : t.type === "saida" ? "text-red-700" : "text-[#8a5300]";
      return (
        <span className={`whitespace-nowrap font-medium ${color}`}>
          {t.type === "entrada" ? "+" : "−"} {formatCurrency(t.amountInCents)}
        </span>
      );
    },
  },
  {
    header: "Situação",
    accessor: (t) => {
      const s = TX_STATUS[t.status] ?? { label: t.status, cls: "bg-[#f7f7f7] text-[#525252]" };
      return (
        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${s.cls}`}>
          {s.label}
        </span>
      );
    },
  },
];

/** A rota antiga parava em 1.000 linhas: acima disso, a soma nova dá mais que a de antes. */
const OLD_LIMIT = 1000;
const NOTICE_KEY = "financeiro-soma-completa-entendi";

function noticeDismissed() {
  try {
    return window.localStorage.getItem(NOTICE_KEY) === "1";
  } catch {
    return false;
  }
}

/** As somas de tudo o que os filtros pegam. Sem resposta, nenhum número: nunca R$ 0,00. */
function TotalsSummary({
  totals,
  wholeVacancy,
}: {
  totals: ReturnType<typeof useTransactionsList>["totals"];
  wholeVacancy: boolean;
}) {
  const [dismissed, setDismissed] = useState(noticeDismissed);
  const dismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(NOTICE_KEY, "1");
    } catch {
      /* sem armazenamento: o aviso volta na próxima vez */
    }
  };
  const t = totals.data;

  return (
    <div className="space-y-2 text-xs text-[#525252]">
      {wholeVacancy && <p>Mostrando a vaga inteira, sem o período.</p>}
      {totals.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
          <p>Não conseguimos somar agora. As linhas abaixo estão certas.</p>
          <Button type="button" variant="outline" onClick={() => void totals.refetch()} className="h-11 md:h-9">
            Tentar de novo
          </Button>
        </div>
      ) : !t ? (
        <p role="status">Somando…</p>
      ) : (
        <>
          <div
            className="flex flex-wrap items-center gap-x-6 gap-y-1"
            title="Somas contadas no banco sobre tudo o que o período e os filtros pegam, não só as linhas abertas."
          >
            <span>
              {formatCount(t.count)} {t.count === 1 ? "transação" : "transações"}
            </span>
            <span className="font-medium text-green-700">Entradas liquidadas {formatCurrency(t.settledIn)}</span>
            <span className="font-medium text-red-700">Saídas liquidadas {formatCurrency(t.settledOut)}</span>
            <span className="font-medium text-[#8a5300]">Estornos {formatCurrency(t.refunds)}</span>
            {t.invoiced.count > 0 && (
              <span
                className="font-medium"
                title="Linhas concluídas sem caixa. Vagas no faturado são venda: o dinheiro entra quando a fatura é paga (linha 'Fatura … paga'). Repasses pagos por fora (não saíram da Woovi) também contam aqui e não entram nas Saídas liquidadas."
              >
                Faturado (não é caixa) {formatCurrency(t.invoiced.amountInCents)}
              </span>
            )}
            {t.invoiceCredit.count > 0 && (
              <span
                className="font-medium"
                title="Estorno de vaga faturada: vira crédito na próxima fatura, não sai dinheiro."
              >
                Crédito em fatura (não é caixa) {formatCurrency(t.invoiceCredit.amountInCents)}
              </span>
            )}
            {t.paidPlans.count > 0 && (
              <span
                className="font-medium"
                title="Pix de upgrade ou mensalidade de plano, já pago na Woovi. Fica fora das Entradas, como na Visão Geral. Detalhes na aba Planos de assinatura."
              >
                {formatCount(t.paidPlans.count)} plano{t.paidPlans.count > 1 ? "s" : ""} pago
                {t.paidPlans.count > 1 ? "s" : ""} ({formatCurrency(t.paidPlans.amountInCents)}), fora das Entradas como na
                Visão Geral
              </span>
            )}
            {t.paidPlansNotActivated.count > 0 && (
              <span
                className="font-medium text-red-700"
                title="O Pix foi pago depois de a cobrança vencer ou ser cancelada: o dinheiro entrou, mas o plano NÃO foi ativado. Ativar o plano no admin ou devolver o Pix."
              >
                {formatCount(t.paidPlansNotActivated.count)} Pix de plano pago sem o plano ativado (
                {formatCurrency(t.paidPlansNotActivated.amountInCents)}): ativar à mão ou devolver
              </span>
            )}
            {t.unsettledCount > 0 && (
              <span>
                {formatCount(t.unsettledCount)} não liquidada{t.unsettledCount > 1 ? "s" : ""} (pendente, aguardando a
                fatura, em verificação, expirada ou falha) fora da soma
              </span>
            )}
          </div>
          {t.count > OLD_LIMIT && !dismissed && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#e5e5e5] p-3 text-[#8a5300]">
              <p>
                Esta soma agora inclui todas as transações do período. Antes parava nas 1.000 primeiras, por isso o
                número pode ser maior.
              </p>
              <Button type="button" variant="outline" onClick={dismiss} className="h-11 md:h-9">
                Entendi
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function TransactionsTab({
  range,
  fixedType,
}: {
  range: { from: string; to: string };
  /** Quando definido, trava o filtro de tipo (aba Estornos). */
  fixedType?: TransactionType;
}) {
  const { table, totals } = useTransactionsList(range, fixedType);
  /** Transação cuja vaga está aberta no card de detalhes. */
  const [detalhe, setDetalhe] = useState<FinanceTransaction | null>(null);
  const vacancyId = table.filters.vacancyId;
  const filterVacancy = (id: string) => table.setFilter("vacancyId", id);
  const noun = fixedType === "estorno" ? REFUND_NOUN : NOUN;

  const filters: ServerFilter[] = [
    ...(fixedType ? [] : [TYPE_FILTER]),
    kindFilter(fixedType === "estorno" ? REFUND_KINDS : TRANSACTION_KINDS),
    ...(vacancyId ? [VACANCY_FILTER] : []),
  ];

  return (
    <>
      <ServerDataTable
        table={table}
        columns={columnsFor(setDetalhe, filterVacancy)}
        noun={noun}
        caption={fixedType === "estorno" ? "Estornos, pela data" : "Transações, pela data"}
        search={{
          placeholder: "Nome, código da vaga ou referência",
          hint: "O código da vaga é procurado pelo começo. Para gorjeta, bônus e outros, use “O que é”.",
        }}
        filters={filters}
        empty={{
          title: fixedType === "estorno" ? "Nenhum estorno neste período." : "Nenhuma transação neste período.",
          text: "Mude o período no topo da página.",
        }}
        // Lista que não carregou: sem somas, que diriam "as linhas abaixo" sem linha nenhuma.
        summary={table.error === "first" ? undefined : <TotalsSummary totals={totals} wholeVacancy={!!vacancyId} />}
      />
      <TransacaoVagaDialog
        tx={detalhe}
        onClose={() => setDetalhe(null)}
        onFiltrarVaga={(id) => {
          filterVacancy(id);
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
   * de período, da mais ANTIGA para a mais nova (extrato se lê na ordem em que
   * o dinheiro andou).
   *
   * Reaproveitar a lista da tela era o caminho curto e estaria errado: com o
   * filtro em "Entradas", o extrato esconderia justamente o repasse e o
   * estorno, que é a queixa que originou esta tela.
   */
  const timeline = useVacancyTransactions(tx?.vacancyId ?? null);
  const linhaDoTempo = timeline.data ?? [];
  const carregandoLinha = timeline.isLoading;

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
              <Linha rotulo="Por onde passou" valor={providerLabel(tx.provider)} />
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

        {timeline.isError && (
          <div role="alert" className="rounded-lg border border-[#e5e5e5] p-3 text-xs text-red-700">
            <p>Não conseguimos carregar as movimentações desta vaga.</p>
            <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => void timeline.refetch()}>
              Tentar de novo
            </Button>
          </div>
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
