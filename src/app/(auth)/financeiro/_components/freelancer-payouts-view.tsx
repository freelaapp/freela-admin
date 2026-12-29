"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  HandCoins,
  Hourglass,
  Info,
} from "lucide-react";
import { DataTable, type Column } from "@/components/shared/data-table";
import { ServerDataTable, type ServerFilter } from "@/components/shared/server-data-table";
import { KpiCard } from "@/components/shared/kpi-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatInstantDate } from "@/lib/date.utils";
import { cn } from "@/lib/utils";
import {
  chipCountLine,
  chipCountSource,
  deadlineDistance,
  heldCardsOf,
  heldSituationText,
  HELD_SITUATION_CHIPS,
  paidByFreelaCardOf,
  releaseAvailability,
  TONE_CLASS,
  type CardText,
} from "@/modules/admin/application/held-repasses-presentation";
import { dayLabel, formatBrl, instantWithWeekday } from "@/modules/admin/application/invoice-presentation";
import {
  PAID_EXTERNALLY_BADGE,
  repasseRowBadge,
  repasseStatusBadge,
} from "@/modules/admin/application/repasse-status-presentation";
import { REPASSE_STATUS_FILTER, useAdminRepasses } from "@/modules/admin/application/use-admin-repasses";
import { useBillingSummary } from "@/modules/admin/application/use-admin-billing";
import { useHeldRepasses } from "@/modules/admin/application/use-held-repasses";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import type { RepasseRow } from "@/modules/admin/infrastructure/admin-lists-api";
import type { ListNoun } from "@/modules/shared/domain/server-list-texts";
import {
  advancedBreakdownOf,
  heldSummaryCardOf,
  type HeldRepasseItem,
  type HeldSituationFilter,
} from "@/modules/admin/infrastructure/held-repasses-api";
import { FailedWithdrawalsPanel } from "./failed-withdrawals-panel";
import {
  MarkPaidExternallyButton,
  MarkPaidExternallyDialog,
  type PaidExternallyTarget,
} from "./mark-paid-externally-dialog";
import { ReleasePayoutDialog } from "./release-payout-dialog";
import { RetryRepasseDialog, type RetryRepasseTarget } from "./retry-repasse-dialog";

/** O retido como alvo do "Marcar como pago por fora". */
export function heldPaidExternallyTarget(row: HeldRepasseItem): PaidExternallyTarget {
  return {
    repasseId: row.repasseId,
    vacancyId: row.vacancyId,
    amountInCents: row.amountInCents,
    freelancerName: row.freelancer.name,
    service: [row.vacancyTitle ?? "Serviço", row.serviceDate ? dayLabel(row.serviceDate) : null, row.company.name]
      .filter(Boolean)
      .join(" · "),
    companyName: row.company.name,
    kind: "held",
    invoice: row.invoice ? { number: row.invoice.number, dueDate: row.invoice.dueDate } : null,
    deadlineAt: row.effectiveDeadlineAt,
  };
}

/** A lista é pequena (dezenas): uma página grande deixa a busca valer para todos. */
const PAGE_SIZE = 200;

type View = "held" | "all";

const CARD_ICON: Record<string, { icon: React.ElementType; color: string }> = {
  held: { icon: Hourglass, color: "text-[#0369a1]" },
  due48h: { icon: CalendarClock, color: "text-[#b91c1c]" },
  paidByFreela: { icon: HandCoins, color: "text-[#b45309]" },
};

/**
 * Aba "Pagamentos aos freelancers" do Financeiro (ADR-017; UX 2026-10-15 §6).
 * Em empresa faturada, o freelancer recebe quando a empresa paga a fatura; até
 * lá o pagamento fica retido, e a Freela paga no teto se a empresa não pagar.
 *
 * - "Aguardando fatura": os cards e a lista dos retidos (API #603), do teto mais
 *   próximo para o mais longe, com o "Pagar agora".
 * - "Todos os repasses": a lista em páginas, com busca e filtro no banco (`?ver=todos`).
 *
 * Antes do deploy da API a rota dos retidos dá 404: a aba abre direto em "Todos
 * os repasses", e o aviso calmo só aparece se a pessoa escolher "Aguardando fatura".
 */
export function FreelancerPayoutsView() {
  const router = useRouter();
  const pathname = usePathname();
  const ver = useSearchParams().get("ver");
  // `null` = a pessoa ainda não escolheu: abre nos retidos, ou na lista de sempre com a rota fora do ar.
  const chosenView: View | null = ver === "todos" ? "all" : ver === "aguardando" ? "held" : null;
  // O endereço inteiro é trocado: a busca e o filtro da lista ficam só com ela.
  const choose = (next: View) =>
    router.replace(`${pathname}?aba=pagamentos-aos-freelancers&ver=${next === "all" ? "todos" : "aguardando"}`, {
      scroll: false,
    });
  const [situation, setSituation] = useState<HeldSituationFilter>("all");
  const [page, setPage] = useState(1);
  const held = useHeldRepasses({ situation, page, pageSize: PAGE_SIZE });
  const summary = useBillingSummary();
  const unavailable = apiErrorOf(held.error).status === 404;
  const view: View = chosenView ?? (unavailable ? "all" : "held");
  const totals = held.data?.totals ?? null;

  const views: Array<{ key: View; label: string; count: number | null }> = [
    { key: "held", label: "Aguardando fatura", count: totals?.all.count ?? null },
    { key: "all", label: "Todos os repasses", count: null },
  ];

  return (
    <div className="space-y-6">
      <FailedWithdrawalsPanel />
      {!unavailable && <PayoutCards held={held} summary={summary} />}

      <div role="group" aria-label="Pagamentos aos freelancers" className="flex flex-wrap gap-1.5">
        {views.map(({ key, label, count }) => (
          <button
            key={key}
            type="button"
            aria-pressed={view === key}
            aria-label={count !== null ? `${label}, ${count}` : label}
            onClick={() => choose(key)}
            className={cn(
              "inline-flex min-h-9 items-center rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
              view === key ? "bg-[#1d1d1b] text-white" : "bg-[#f7f7f7] text-[#525252] hover:text-[#1d1d1b]",
            )}
          >
            {label}
            {count !== null && (
              <span
                aria-hidden="true"
                className={cn(
                  "ml-1.5 rounded-full px-1.5 text-[11px]",
                  view === key ? "bg-white/20" : "bg-white text-[#1d1d1b]",
                )}
              >
                {count}
              </span>
            )}
          </button>
        ))}
      </div>

      {view === "held" ? (
        unavailable ? (
          <UnavailableNotice />
        ) : (
          <HeldList
            held={held}
            situation={situation}
            onSituation={(next) => {
              setSituation(next);
              setPage(1);
            }}
            page={page}
            onPage={setPage}
          />
        )
      ) : (
        <AllRepassesList />
      )}
    </div>
  );
}

function UnavailableNotice() {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] p-4 text-sm">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#737373]" aria-hidden="true" />
      <div className="space-y-1">
        <p className="font-semibold text-[#1d1d1b]">
          Os pagamentos aguardando fatura ainda não estão disponíveis neste ambiente.
        </p>
        <p className="text-[#525252]">
          Quando a API com a regra &quot;o freelancer recebe quando a fatura é paga&quot; estiver no ar,
          eles aparecem aqui. A lista de todos os repasses continua em &quot;Todos os repasses&quot;.
        </p>
      </div>
    </div>
  );
}

// ─── Cards ───────────────────────────────────────────────────────────────────

function PayoutCards({
  held,
  summary,
}: {
  held: ReturnType<typeof useHeldRepasses>;
  summary: ReturnType<typeof useBillingSummary>;
}) {
  if (held.isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Carregando">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-28 w-full" />
        ))}
      </div>
    );
  }
  const cards: CardText[] = [];
  const totals = held.data?.totals;
  // A ajuda do card dos retidos é a da API (com a regra do teto), quando vem.
  const apiHeldHelp = heldSummaryCardOf(summary.data?.cards.held)?.help ?? null;
  // "Agora" da conta das 48 h = quando a lista foi lida (a API usa o mesmo instante).
  if (totals) cards.push(...heldCardsOf(totals, new Date(held.dataUpdatedAt || Date.now()), apiHeldHelp));
  const advanced = summary.data?.cards.advanced;
  const breakdown = advancedBreakdownOf(advanced?.breakdown);
  if (advanced && breakdown) cards.push(paidByFreelaCardOf(breakdown, advanced.source));
  // Campos novos ausentes (API de antes): os cards não aparecem.
  if (cards.length === 0) return null;
  return (
    <section aria-label="Indicadores dos pagamentos aos freelancers" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map((card) => (
        <div key={card.key} data-testid={`kpi-${card.key}`}>
          <KpiCard
            className="h-full"
            title={card.title}
            value={formatBrl(card.valueInCents)}
            icon={CARD_ICON[card.key]?.icon ?? Hourglass}
            iconColor={CARD_ICON[card.key]?.color}
            meta={card.meta}
            help={card.help}
            details={{ calc: card.calc, source: card.source }}
          />
        </div>
      ))}
    </section>
  );
}

// ─── Lista "Aguardando fatura" ───────────────────────────────────────────────

type HeldRow = HeldRepasseItem & { id: string; busca: string };

const VALUE_HELP = "O que o freelancer recebe (o valor retido). Fonte: o repasse retido da vaga.";
const EXPECTED_HELP =
  "Previsto = vencimento da fatura emitida; sem fatura, o vencimento previsto do período do serviço.";
// A regra do teto não é escrita aqui: a conta de cada linha vem da API ("Ver a conta").
const DEADLINE_HELP =
  "Garantido até = o teto: se a empresa não pagar a fatura até lá, a Freela paga. A conta de cada teto está em \"Ver a conta\", na linha.";

function HeldList({
  held,
  situation,
  onSituation,
  page,
  onPage,
}: {
  held: ReturnType<typeof useHeldRepasses>;
  situation: HeldSituationFilter;
  onSituation: (s: HeldSituationFilter) => void;
  page: number;
  onPage: (p: number) => void;
}) {
  const [releasing, setReleasing] = useState<HeldRepasseItem | null>(null);
  const [marking, setMarking] = useState<PaidExternallyTarget | null>(null);
  // Cada abertura remonta o diálogo: motivo limpo, sem erro antigo.
  const [opening, setOpening] = useState(0);
  const now = new Date();
  const totals = held.data?.totals ?? null;
  const rows: HeldRow[] = useMemo(
    () =>
      (held.data?.items ?? []).map((item) => ({
        ...item,
        id: item.repasseId,
        busca: [
          item.freelancer.name,
          item.company.name,
          item.invoice?.number,
          item.vacancyTitle,
          item.vacancyId,
        ]
          .filter(Boolean)
          .join(" "),
      })),
    [held.data],
  );

  if (held.isLoading) {
    return (
      <div className="space-y-2 rounded-xl border border-[#e5e5e5] p-4" aria-busy="true" aria-label="Carregando">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }
  if (held.isError && !held.data) {
    return (
      <div role="alert" className="rounded-xl border border-[#e5e5e5] p-4 text-sm text-[#1d1d1b]">
        <p>Não conseguimos carregar os pagamentos aos freelancers.</p>
        <Button variant="outline" size="sm" onClick={() => held.refetch()} className="mt-3">
          Tentar de novo
        </Button>
      </div>
    );
  }

  const chipLabel = HELD_SITUATION_CHIPS.find((c) => c.filter === situation)?.label ?? "Todas";
  const emptyTotal = situation === "all" && !held.isPlaceholderData && (held.data?.total ?? 0) === 0;
  const pageSum = rows.reduce((acc, row) => acc + row.amountInCents, 0);
  const total = held.data?.total ?? rows.length;
  const totalPages = Math.max(1, Math.ceil(total / (held.data?.pageSize ?? PAGE_SIZE)));

  const columns: Column<HeldRow>[] = [
    {
      header: "Freelancer",
      mobile: "title",
      accessor: (row) => (
        <div className="min-w-0">
          <p className="text-[#1d1d1b]">{row.freelancer.name ?? "Sem nome"}</p>
          {row.freelancer.hasPixKey === false && (
            <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-[#b91c1c]">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              sem chave Pix
            </p>
          )}
        </div>
      ),
    },
    {
      header: "Serviço",
      accessor: (row) => (
        <div className="min-w-0 text-sm">
          <p className="text-[#1d1d1b]">
            {[row.vacancyTitle ?? "Serviço", row.serviceDate ? dayLabel(row.serviceDate) : null]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="text-xs text-[#737373]">{row.company.name ?? "Empresa sem nome"}</p>
          <p className="font-mono text-[10px] text-[#a3a3a3]">{`vaga #${row.vacancyId.slice(0, 8)}`}</p>
        </div>
      ),
    },
    {
      header: "Valor",
      headerTitle: VALUE_HELP,
      accessor: (row) => (
        <span className="whitespace-nowrap font-medium tabular-nums" title={VALUE_HELP}>
          {formatBrl(row.amountInCents)}
        </span>
      ),
    },
    {
      header: "Fatura",
      accessor: (row) => {
        const s = heldSituationText(row, now);
        return (
          <div className="min-w-0 text-sm">
            {row.invoice && (
              <Link
                href={`/financeiro/faturas/${encodeURIComponent(row.invoice.id)}`}
                className="font-medium text-[#1d1d1b] underline-offset-2 hover:text-[#eca826] hover:underline"
              >
                {row.invoice.number}
              </Link>
            )}
            <p className={cn("text-xs", TONE_CLASS[s.tone])}>{s.label}</p>
          </div>
        );
      },
    },
    {
      header: "Previsto",
      headerTitle: EXPECTED_HELP,
      accessor: (row) => <span className="whitespace-nowrap">{dayLabel(row.expectedDate)}</span>,
    },
    {
      header: "Garantido até",
      headerTitle: DEADLINE_HELP,
      ariaSort: "ascending",
      accessor: (row) => {
        const distance = deadlineDistance(row.effectiveDeadlineAt, now);
        return (
          <div className="min-w-0 text-sm">
            <p className="whitespace-nowrap text-[#1d1d1b]">{instantWithWeekday(row.effectiveDeadlineAt)}</p>
            <p className={cn("text-xs font-medium", TONE_CLASS[distance.tone])}>{distance.label}</p>
            {row.calc && (
              <details className="mt-0.5 text-xs text-[#525252]">
                <summary className="cursor-pointer select-none text-[#737373] hover:text-[#1d1d1b]">
                  Ver a conta
                </summary>
                <p className="mt-1">{`Conta: ${row.calc}`}</p>
                {row.source && <p className="mt-0.5">{`Fonte: ${row.source}`}</p>}
              </details>
            )}
          </div>
        );
      },
    },
    {
      header: "",
      mobile: "actions",
      accessor: (row) => {
        const availability = releaseAvailability(row);
        // Liberado (fatura, teto ou outro admin): o Pix já está saindo — sem "pago por fora".
        const canMark = !row.releaseAuthorized && row.situation !== "releasing";
        return (
          <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:items-start">
            {availability.enabled ? (
              <Button
                size="sm"
                aria-label={`Pagar agora ${formatBrl(row.amountInCents)} para ${row.freelancer.name ?? "o freelancer"}`}
                onClick={() => {
                  setOpening((n) => n + 1);
                  setReleasing(row);
                }}
                className="min-h-11 bg-[#eca826] text-white hover:bg-[#d4951e]"
              >
                Pagar agora
              </Button>
            ) : (
              <p className="max-w-[16rem] text-xs text-[#737373]">{availability.reason}</p>
            )}
            {canMark && (
              <MarkPaidExternallyButton
                amountInCents={row.amountInCents}
                name={row.freelancer.name}
                onClick={() => {
                  setOpening((n) => n + 1);
                  setMarking(heldPaidExternallyTarget(row));
                }}
              />
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Situação da fatura" className="flex flex-wrap gap-1.5">
        {HELD_SITUATION_CHIPS.map(({ filter, label, totalsKey }) => {
          const active = situation === filter;
          const part = totals ? totals[totalsKey] : null;
          return (
            <button
              key={filter}
              type="button"
              aria-pressed={active}
              aria-label={part ? `${label}, ${part.count}` : label}
              title={part ? chipCountSource(label, part) : undefined}
              onClick={() => onSituation(filter)}
              className={cn(
                "inline-flex min-h-9 items-center rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                active ? "bg-[#1d1d1b] text-white" : "bg-[#f7f7f7] text-[#525252] hover:text-[#1d1d1b]",
              )}
            >
              {label}
              {part && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "ml-1.5 rounded-full px-1.5 text-[11px]",
                    active ? "bg-white/20" : "bg-white text-[#1d1d1b]",
                  )}
                >
                  {part.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {totals && (
        // A conta e a fonte das contagens também no celular (o `title` dos chips só aparece no hover).
        <details className="-mt-2 text-xs text-[#525252]">
          <summary className="cursor-pointer select-none font-medium text-[#737373] hover:text-[#1d1d1b]">
            Ver a conta das contagens
          </summary>
          <ul className="mt-1 space-y-0.5">
            {HELD_SITUATION_CHIPS.map(({ filter, label, totalsKey }) => (
              <li key={filter}>{`${label}: ${chipCountLine(totals[totalsKey])}`}</li>
            ))}
          </ul>
          <p className="mt-1">{`Conta: ${totals.calc}`}</p>
          <p className="mt-0.5">{`Fonte: ${totals.source}`}</p>
        </details>
      )}

      {emptyTotal ? (
        <div className="rounded-xl border border-dashed border-[#e5e5e5] p-6 text-center text-sm text-[#525252]">
          Nenhum pagamento aguardando fatura agora. Com a regra &quot;o freelancer recebe quando a fatura é
          paga&quot; ligada, o pagamento do serviço de empresa faturada fica aqui do fim do serviço até a
          fatura ser paga (ou até o teto, quando a Freela paga).
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          caption={`Pagamentos aguardando fatura, do teto mais próximo · ${chipLabel}`}
          isFetching={held.isFetching}
          searchPlaceholder="Buscar nesta lista: freelancer, empresa, fatura ou vaga"
          searchKey="busca"
          emptyMessage={
            <div className="space-y-2">
              <p>Nenhum pagamento com este filtro.</p>
              {situation !== "all" && (
                <Button variant="outline" size="sm" onClick={() => onSituation("all")}>
                  Limpar filtro
                </Button>
              )}
            </div>
          }
          footer={
            rows.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#737373]">
                <span
                  title={`Soma dos valores das ${rows.length} linhas desta página. O total de todos os retidos está no card "Retido aguardando fatura".`}
                >
                  {`Mostrando ${rows.length} de ${total} · ${formatBrl(pageSum)} nesta página`}
                </span>
                {totalPages > 1 && (
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label="Página anterior"
                      disabled={page <= 1 || held.isFetching}
                      onClick={() => onPage(Math.max(1, page - 1))}
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label="Próxima página"
                      disabled={!held.data?.hasMore || held.isFetching}
                      onClick={() => onPage(page + 1)}
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </div>
            ) : undefined
          }
        />
      )}

      {releasing && (
        <ReleasePayoutDialog key={opening} item={releasing} onClose={() => setReleasing(null)} />
      )}
      {marking && (
        <MarkPaidExternallyDialog key={`mark-${opening}`} target={marking} onClose={() => setMarking(null)} />
      )}
    </div>
  );
}

// ─── "Todos os repasses" (lista de sempre) ───────────────────────────────────

/** Data `dd/mm` de Brasília de um instante. */
const ddmmBrt = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

/** O que o `title` do selo "Pago por fora" mostra: quando, quem, quanto, motivo e comprovante. */
function paidExternallyTitle(row: RepasseRow): string {
  const p = row.paidExternally;
  if (!p) return row.status;
  return [
    `Pago por fora em ${ddmmBrt(p.at)}${p.adminName ? ` por ${p.adminName}` : ""}`,
    formatBrl(p.amountPaidInCents),
    p.reason,
    p.proof,
  ]
    .filter(Boolean)
    .join(" · ");
}

const NOUN: ListNoun = { one: "repasse", many: "repasses", gender: "m", the: "os repasses" };

const REPASSE_FILTERS: readonly ServerFilter[] = [
  {
    kind: "chips",
    key: "status",
    label: "Situação",
    allLabel: "Todas",
    options: REPASSE_STATUS_FILTER.map((value) => ({
      value,
      label: value === "PAID_EXTERNALLY" ? PAID_EXTERNALLY_BADGE.label : repasseStatusBadge(value).label,
    })),
    hint: "“Concluído” inclui os pagos por fora.",
  },
];

/**
 * Todos os repasses, uma página por vez, com o status traduzido (inclusive "Aguardando a fatura",
 * "Em verificação" e "Pago por fora"). No "Falhou", "Tentar pagar de novo" e "Marcar como pago por
 * fora". Lê ao abrir, no "Atualizar" e depois de uma ação (`useAdminRepasses`). Os diálogos moram
 * aqui, fora da tabela: trocar a largura ou o filtro não apaga o que foi digitado.
 */
function AllRepassesList() {
  const table = useAdminRepasses();
  const [marking, setMarking] = useState<PaidExternallyTarget | null>(null);
  const [retrying, setRetrying] = useState<RetryRepasseTarget | null>(null);
  const [opening, setOpening] = useState(0);

  const columns: Column<RepasseRow>[] = [
    {
      header: "Freelancer",
      mobile: "title",
      accessor: (row) =>
        row.freelancerName ? (
          <span className="text-[#1d1d1b]">{row.freelancerName}</span>
        ) : (
          <span className="font-mono text-xs">{row.providerGlobalId.slice(0, 12)}</span>
        ),
    },
    {
      header: "Vaga",
      accessor: (row) => (
        <div className="min-w-0 text-sm">
          {row.vacancyTitle && <p className="text-[#1d1d1b]">{row.vacancyTitle}</p>}
          <p className="font-mono text-[10px] text-[#a3a3a3]">{`#${row.vacancyId.slice(0, 8)}`}</p>
        </div>
      ),
    },
    {
      header: "Valor",
      accessor: (row) => <span className="whitespace-nowrap">{formatBrl(row.amountInCents)}</span>,
    },
    {
      header: "Data",
      ariaSort: "descending",
      accessor: (row) => formatInstantDate(row.createdAt),
    },
    {
      header: "Situação",
      accessor: (row) => {
        const badge = repasseRowBadge(row);
        return (
          <span
            title={paidExternallyTitle(row)}
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${badge.cls}`}
          >
            {badge.label}
          </span>
        );
      },
    },
    {
      header: "",
      mobile: "actions",
      accessor: (row) =>
        // Só o Pix da Freela que falhou, com freelancer e valor (o retido fica em
        // "Aguardando fatura"). Sem o nome da API nova, nada de ação só com um id.
        // R$ 0,00 só entra quando faltava a chave Pix: o valor é devido e sai da conta da API.
        row.status === "FAILED" &&
        !row.paidExternally &&
        row.freelancerName &&
        (row.amountInCents > 0 || row.missingPixKey) ? (
          <div className="flex flex-col gap-1 sm:items-end">
            <Button
              variant="outline"
              className="h-auto min-h-11 w-full whitespace-normal sm:w-auto"
              aria-label={`Tentar pagar de novo ${
                row.amountInCents > 0 ? formatBrl(row.amountInCents) : "o valor da vaga"
              } para ${row.freelancerName}`}
              onClick={() =>
                setRetrying({
                  vacancyId: row.vacancyId,
                  amountInCents: row.amountInCents,
                  freelancerName: row.freelancerName ?? "o freelancer",
                  service: row.vacancyTitle ?? "Serviço",
                  failureReason: row.failureReason,
                })
              }
            >
              Tentar pagar de novo
            </Button>
            {row.amountInCents > 0 && (
              <MarkPaidExternallyButton
                amountInCents={row.amountInCents}
                name={row.freelancerName}
                onClick={() => {
                  setOpening((n) => n + 1);
                  setMarking({
                    repasseId: row.id,
                    vacancyId: row.vacancyId,
                    amountInCents: row.amountInCents,
                    freelancerName: row.freelancerName,
                    service: row.vacancyTitle ?? "Serviço",
                    companyName: null,
                    kind: "failed",
                    failureReason: row.failureReason,
                  });
                }}
              />
            )}
          </div>
        ) : null,
    },
  ];

  return (
    <>
      <ServerDataTable
        table={table}
        columns={columns}
        noun={NOUN}
        caption="Todos os repasses, do mais novo para o mais antigo"
        search={{ placeholder: "Freelancer, vaga ou código", hint: "O código é procurado pelo começo." }}
        filters={REPASSE_FILTERS}
        empty={{ title: "Nenhum repasse ainda.", text: "Quando houver um pagamento a freelancer, aparece aqui." }}
      />
      {marking && (
        <MarkPaidExternallyDialog key={`mark-${opening}`} target={marking} onClose={() => setMarking(null)} />
      )}
      {retrying && (
        <RetryRepasseDialog key={retrying.vacancyId} target={retrying} onClose={() => setRetrying(null)} />
      )}
    </>
  );
}
