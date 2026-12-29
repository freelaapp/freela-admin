"use client";

import { Suspense, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { KpiCard } from "@/components/shared/kpi-card";
import {
  DollarSign, TrendingDown, TrendingUp, RotateCcw,
  Loader2, Wallet, Landmark, PiggyBank, HelpCircle, FileClock, Receipt,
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
import { useFinanceSummary } from "@/modules/admin/application/use-admin-finance";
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
import { PaymentsTab } from "./_components/payments-tab";
import { TransactionsTab } from "./_components/transactions-tab";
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
 * A aba aberta é a do endereço (`?aba=`): F5 e link abrem no mesmo lugar, e trocar de aba troca o
 * endereço inteiro (o filtro de uma lista não vaza para a outra). Sem `aba`: a Visão Geral.
 */
const SLUG_BY_TAB: Record<Tab, string> = {
  "Visão Geral": "visao-geral",
  "Transações": "transacoes",
  "Pagamentos": "pagamentos",
  "Pagamentos aos freelancers": "pagamentos-aos-freelancers",
  "Empresas faturadas": "empresas-faturadas",
  "Faturas": "faturas",
  "Notas fiscais": "notas-fiscais",
  "Saldo Asaas": "saldo-asaas",
  "Planos de assinatura": "planos",
  "Estornos & Cancelamentos": "estornos",
};
const TAB_BY_QUERY: Record<string, Tab> = {
  ...Object.fromEntries(tabs.map((tab) => [SLUG_BY_TAB[tab], tab])),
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

function formatCurrency(cents: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}

function formatCurrencyNullable(cents: number | null) {
  return cents === null ? "Indisponível" : formatCurrency(cents);
}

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
      text: "Lista TODAS as movimentações, inclusive cobranças que expiraram sem pagamento e repasses que falharam (importante para operação). As somas, acima da lista, contam tudo o que o período e os filtros pegam, só o que liquidou de verdade; o faturado aparece à parte.",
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

const PageSpinner = () => (
  <div className="flex items-center justify-center h-[60vh]">
    <Loader2 className="h-10 w-10 animate-spin text-[#eca826]" />
  </div>
);

export default function FinanceiroPage() {
  // A aba e os filtros ficam no endereço: `useSearchParams` pede um Suspense acima no App Router.
  return (
    <Suspense fallback={<PageSpinner />}>
      <FinanceiroScreen />
    </Suspense>
  );
}

function FinanceiroScreen() {
  // Área controlada por permissão (FINANCE); sem ela, volta para o dashboard.
  const { isChecking: isAreaChecking, allowed: isAreaAllowed } = useAreaGuard("FINANCE");
  const router = useRouter();
  const pathname = usePathname();
  const tab: Tab = TAB_BY_QUERY[useSearchParams().get("aba") ?? ""] ?? "Visão Geral";
  const setTab = (next: Tab) => router.replace(`${pathname}?aba=${SLUG_BY_TAB[next]}`, { scroll: false });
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

  if (isAreaChecking || !isAreaAllowed) return <PageSpinner />;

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

      {tab === "Transações" && <TransactionsTab range={range} />}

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
        <TransactionsTab range={range} fixedType="estorno" />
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
