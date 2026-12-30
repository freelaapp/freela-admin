"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Loader2, MoonStar, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";
import { useAuth } from "@/modules/auth/application/use-auth";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import {
  useAssumeSupportCase,
  useSupportCases,
} from "@/modules/admin/application/use-support-cases";
import { idFromSearch } from "@/modules/admin/application/cases-presentation";
import {
  assumedToast,
  countSupportCasesByDay,
  dayEmptyLabel,
  dayFilterLabel,
  filterSupportCasesByDay,
  groupSupportCases,
  isSupportQueueDisabled,
  lotGroupLabel,
  otherDaysNotice,
  SUPPORT_CASE_DAY_FILTERS,
  updatedAgoLabel,
  type SupportCaseDayFilter,
} from "@/modules/admin/application/support-queue-presentation";
import type {
  SupportCaseFilter,
  SupportCaseItem,
} from "@/modules/admin/infrastructure/support-cases-api";
import {
  SupportCaseCard,
  type SupportCaseDialog,
} from "./_components/support-case-card";
import { CaseMessagesDialog } from "./_components/case-messages-dialog";
import { RecordContactDialog } from "./_components/record-contact-dialog";
import { CloseCaseDialog } from "./_components/close-case-dialog";
import { CaseToolsDialog } from "./_components/case-tools-dialog";
import { ApproveOnBehalfDialog } from "./_components/approve-on-behalf-dialog";
import { NotArrivedDecisionDialog } from "./_components/not-arrived-decision-dialog";
import { PrestartKeepDialog } from "./_components/prestart-keep-dialog";
import { SupportRequestsLink } from "./solicitacoes/_components/support-requests-link";

const EMPTY: Record<SupportCaseFilter, string> = {
  open: "Nenhum caso aberto. O sistema está dando conta sozinho.",
  mine: "Nenhum caso com você.",
  closed_today: "Nenhum caso fechado hoje.",
};

/** A API devolve no máximo isto por aba (`LIMIT 200`, pela hora de início). */
const API_LIST_LIMIT = 200;

/** O relógio da notícia anda sozinho entre as atualizações da lista. */
function useNow(intervalMs: number): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** "Atualizado há 12 s": relógio próprio, para não redesenhar os cartões a cada 5 s. */
function UpdatedAgo({ updatedAt }: { updatedAt: number }) {
  const now = useNow(5_000);
  const label = updatedAgoLabel(updatedAt, now);
  if (!label) return null;
  return (
    <span className="text-xs text-[#737373]" data-testid="support-updated-ago">
      {label}
    </span>
  );
}

/**
 * Fila do suporte (fluxo de vagas v2, fatia C2; designer, lote 2 §5.3): as vagas que o sistema
 * não resolveu sozinho, a de início mais próximo em cima. Atualiza sozinha a cada 30 s e na volta
 * para a aba do navegador, com "Atualizado há X s" (noite 17→18/11, C3). Abertos e Comigo mostram
 * por padrão só os casos de hoje (Brasília), com contadores e o aviso dos casos de outros dias.
 * Com a chave da API desligada (404 `FEATURE_DISABLED`), avisa que a fila ainda não está ligada,
 * sem tela de erro.
 */
export default function FilaDoSuportePage() {
  const { isChecking, allowed } = useAreaGuard("JOBS");
  const { user } = useAuth();
  const [filter, setFilter] = useState<SupportCaseFilter>("open");
  const [dayFilter, setDayFilter] = useState<SupportCaseDayFilter>("today");
  const [dialog, setDialog] = useState<{
    kind: SupportCaseDialog;
    item: SupportCaseItem;
  } | null>(null);
  const cases = useSupportCases(filter, allowed);
  const assume = useAssumeSupportCase();
  const now = useNow(30_000);

  // `?caso=<id>` (Central de casos): abre em "Abertos" e em "Todos", e marca o cartão. Sem o
  // parâmetro, nada muda. Mexer em qualquer filtro desliga a marca.
  const [wanted, setWanted] = useState<string | null>(null);
  useEffect(() => {
    const id = idFromSearch(window.location.search, "caso");
    if (!id) return;
    setWanted(id);
    setDayFilter("all");
  }, []);
  // "Já saiu" só depois de uma leitura terminada; uma releitura em andamento não apaga o aviso.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (wanted && cases.data && !cases.isFetching) setSettled(true);
  }, [wanted, cases.data, cases.isFetching]);
  const focused = useRef(false);
  const focusWanted = (node: HTMLDivElement | null) => {
    if (!node || focused.current) return;
    focused.current = true;
    node.scrollIntoView?.({ block: "center" });
    node.focus({ preventScroll: true });
  };

  async function handleAssume(item: SupportCaseItem) {
    try {
      await assume.mutateAsync(item.id);
      // Item 4 (01/12): o "Não chegou" a conferir não é resgate de vaga (sem mensagem A).
      toast.success(assumedToast(item.reason));
    } catch (err) {
      toast.error(
        apiErrorOf(err).message ?? "Não foi possível assumir o caso.",
      );
    }
  }

  if (isChecking || !allowed) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#eca826]" />
      </div>
    );
  }

  const firstNewsMinutes = cases.data?.firstNewsMinutes ?? 30;
  const header = (
    <PageHeader
      title="Fila do suporte"
      description={`Vagas que o sistema não resolveu sozinho. A de início mais próximo fica em cima. A empresa nunca fica mais de ${firstNewsMinutes} min sem notícia.`}
      action={
        <div className="flex flex-wrap items-center justify-end gap-3">
          {/* Solicitações abertas pelos freelancers (cartão 410d1ab9): tela e chave próprias. */}
          <SupportRequestsLink enabled={allowed} />
          <UpdatedAgo updatedAt={cases.dataUpdatedAt} />
          <Button
            variant="outline"
            size="sm"
            onClick={() => cases.refetch()}
            disabled={cases.isFetching}
          >
            <RefreshCw
              className={`mr-1.5 h-3.5 w-3.5 ${cases.isFetching ? "animate-spin" : ""}`}
            />
            Atualizar
          </Button>
        </div>
      }
    />
  );

  if (cases.isError && isSupportQueueDisabled(cases.error)) {
    return (
      <div>
        {header}
        <p className="rounded-lg bg-[#f7f7f7] p-4 text-sm text-[#737373]">
          A fila do suporte ainda não está ligada.
        </p>
      </div>
    );
  }

  const data = cases.data;
  const counts = data?.counts;
  const tabs: Array<[SupportCaseFilter, string]> = [
    ["open", `Abertos${counts ? ` ${counts.open}` : ""}`],
    ["mine", `Comigo${counts ? ` ${counts.mine}` : ""}`],
    ["closed_today", `Fechados hoje${counts ? ` ${counts.closedToday}` : ""}`],
  ];
  const items = data?.items ?? [];
  // "Só o do dia" vale para os abertos e os meus; "Fechados hoje" já é de hoje.
  const byDay = filter !== "closed_today";
  const dayCounts = countSupportCasesByDay(items, now);
  const visible = byDay
    ? filterSupportCasesByDay(items, dayFilter, now)
    : items;
  const notice = byDay && dayFilter === "today" ? otherDaysNotice(dayCounts) : null;

  return (
    <div>
      {header}

      <div
        className="mb-4 inline-flex rounded-md border border-[#e5e5e5] bg-white p-0.5"
        role="tablist"
      >
        {tabs.map(([value, label]) => (
          <button
            key={value}
            role="tab"
            aria-selected={filter === value}
            onClick={() => {
              setWanted(null);
              setFilter(value);
            }}
            className={`rounded px-3 py-1 text-xs font-semibold transition-colors ${
              filter === value
                ? "bg-[#1d1d1b] text-white"
                : "text-[#737373] hover:text-[#1d1d1b]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {data && byDay && (
        <div
          className="mb-4 flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Dia das vagas"
          data-testid="support-day-filter"
        >
          {SUPPORT_CASE_DAY_FILTERS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={dayFilter === value}
              onClick={() => {
                setWanted(null);
                setDayFilter(value);
              }}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                dayFilter === value
                  ? "border-[#1d1d1b] bg-[#1d1d1b] text-white"
                  : value === "overdue" && dayCounts.overdue > 0
                    ? "border-[#eca826] bg-white text-[#8a5300] hover:text-[#1d1d1b]"
                    : "border-[#e5e5e5] bg-white text-[#737373] hover:text-[#1d1d1b]"
              }`}
            >
              {dayFilterLabel(value)} {dayCounts[value]}
            </button>
          ))}
        </div>
      )}

      {data && notice && (
        <p
          className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-[#eca826]/50 bg-[#fffaf0] p-3 text-sm text-[#1d1d1b]"
          aria-live="polite"
          data-testid="support-other-days"
        >
          <span>{notice}</span>
          {dayCounts.overdue > 0 && (
            <button
              type="button"
              className="font-semibold text-[#8a5300] hover:underline"
              onClick={() => setDayFilter("overdue")}
            >
              Ver atrasados
            </button>
          )}
          {dayCounts.upcoming > 0 && (
            <button
              type="button"
              className="font-semibold text-[#8a5300] hover:underline"
              onClick={() => setDayFilter("upcoming")}
            >
              Ver próximos dias
            </button>
          )}
        </p>
      )}

      {data && wanted && settled && !items.some((i) => i.id === wanted) && (
        <p
          role="status"
          className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-[#eca826]/50 bg-[#fffaf0] p-3 text-sm text-[#1d1d1b]"
        >
          <span>
            {items.length >= API_LIST_LIMIT
              ? "Este caso não está entre os que a lista mostra."
              : "Este caso já saiu da Fila."}
          </span>
          <button
            type="button"
            className="min-h-11 font-semibold text-[#8a5300] hover:underline lg:min-h-0"
            onClick={() => {
              setWanted(null);
              setDayFilter("today");
            }}
          >
            Ver a fila de hoje
          </button>
        </p>
      )}

      {data && items.length >= API_LIST_LIMIT && (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          A lista veio cortada em {API_LIST_LIMIT} casos: a API manda primeiro os de início mais
          antigo, então casos de hoje e dos próximos dias podem ter ficado de fora desta lista e
          dos contadores por dia. Feche os casos atrasados para eles aparecerem.
        </p>
      )}

      {data && !data.supportHours.open && (
        <p
          role="status"
          className="mb-4 flex items-start gap-2 rounded-lg border border-[#e5e5e5] bg-[#f7f7f7] p-3 text-sm text-[#1d1d1b]"
        >
          <MoonStar
            className="mt-0.5 h-4 w-4 shrink-0 text-[#737373]"
            aria-hidden="true"
          />
          <span>
            Fora do horário do suporte ({data.supportHours.label}). Os casos
            novos esperam a abertura
            {data.supportHours.nextOpeningLabel
              ? `: ${data.supportHours.nextOpeningLabel}`
              : ""}
            .
          </span>
        </p>
      )}

      {cases.isLoading && (
        <div
          className="grid grid-cols-1 gap-3"
          aria-label="Carregando a fila"
          aria-busy="true"
        >
          {[0, 1, 2].map((i) => (
            <Skeleton
              key={i}
              className="h-28 w-full"
              data-testid="support-case-skeleton"
            />
          ))}
        </div>
      )}

      {cases.isError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <p>
            Não foi possível carregar a fila. Confira a conexão e toque em
            Tentar de novo.
          </p>
          <Button
            size="sm"
            variant="outline"
            className="mt-3"
            onClick={() => cases.refetch()}
          >
            Tentar de novo
          </Button>
        </div>
      )}

      {data && visible.length === 0 && (
        <p className="rounded-lg bg-[#f7f7f7] p-4 text-sm text-[#737373]">
          {items.length === 0 || dayFilter === "all"
            ? EMPTY[filter]
            : dayEmptyLabel(dayFilter)}
        </p>
      )}

      {data && visible.length > 0 && (
        <div className="grid grid-cols-1 gap-3">
          {groupSupportCases(visible).map((group) => {
            const cards = group.items.map((item) => {
              const card = (
                <SupportCaseCard
                  key={item.id}
                  item={item}
                  now={now}
                  cutoffLabel={data.cutoffLabel}
                  myAdminId={user?.id ?? null}
                  assuming={assume.isPending && assume.variables === item.id}
                  onAssume={() => handleAssume(item)}
                  onOpenDialog={(kind) => setDialog({ kind, item })}
                />
              );
              // Só o cartão procurado ganha o contorno; os outros ficam como eram.
              if (item.id !== wanted) return card;
              return (
                <div
                  key={item.id}
                  ref={focusWanted}
                  tabIndex={-1}
                  data-marked-case
                  className="rounded-lg outline outline-2 outline-offset-2 outline-[#8a5300]"
                >
                  {card}
                </div>
              );
            });
            if (!group.lot) return cards;
            return (
              <section
                key={`lot-${group.lot.id}`}
                data-testid="support-lot-group"
                className="grid grid-cols-1 gap-3 rounded-lg border border-[#eca826]/50 bg-[#fffaf0] p-3"
              >
                <p className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-[#1d1d1b]">
                  <span>{lotGroupLabel(group.lot, group.items.length)}</span>
                  <Link
                    href={`/lotes/${encodeURIComponent(group.lot.id)}`}
                    className="text-[#c97b0e] hover:underline"
                  >
                    Abrir o lote
                  </Link>
                </p>
                {cards}
              </section>
            );
          })}
        </div>
      )}

      {dialog?.kind === "messages" && (
        <CaseMessagesDialog
          caseId={dialog.item.id}
          myName={user?.name ?? null}
          firstNewsMinutes={data?.firstNewsMinutes ?? 30}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "contact" && (
        <RecordContactDialog
          caseId={dialog.item.id}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "close" && (
        <CloseCaseDialog
          caseId={dialog.item.id}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "approve" && (
        <ApproveOnBehalfDialog
          vacancyId={dialog.item.vacancyId}
          requestId={dialog.item.reserveApproval?.requestId ?? null}
          tzShiftMinutes={dialog.item.tzShiftMinutes}
          onClose={() => setDialog(null)}
        />
      )}
      {(dialog?.kind === "not-arrived-confirm" || dialog?.kind === "not-arrived-dismiss") && (
        <NotArrivedDecisionDialog
          // O caso atual da lista (o retrato do clique só se o caso saiu da aba).
          item={items.find((i) => i.id === dialog.item.id) ?? dialog.item}
          decision={dialog.kind === "not-arrived-confirm" ? "NO_SHOW_CONFIRMED" : "NOT_A_NO_SHOW"}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "prestart-keep" && (
        <PrestartKeepDialog
          // O caso atual da lista (o retrato do clique só se o caso saiu da aba).
          item={items.find((i) => i.id === dialog.item.id) ?? dialog.item}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "tools" && (
        <CaseToolsDialog
          // Depois de cada atualização da lista (60 s), o diálogo mostra o caso atual; o
          // retrato do clique só vale se o caso saiu da aba (ex.: fechado por outra pessoa).
          item={items.find((i) => i.id === dialog.item.id) ?? dialog.item}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
