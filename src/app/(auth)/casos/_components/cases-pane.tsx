"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  BAND_LABELS,
  DEFAULT_CASE_FILTERS,
  bandGroups,
  casesLabel,
  GROUP_LABELS,
  countsSummary,
  filtersToQuery,
  hourLabel,
  isUnreadableCase,
  newCasesLabel,
  plural,
  subjectNumbers,
} from "@/modules/admin/application/cases-presentation";
import { updatedAgoLabel } from "@/modules/admin/application/support-queue-presentation";
import { useCaseListCounts, type useCaseList } from "@/modules/admin/application/use-cases";
import type { CaseFilters as Filters, CaseListItem } from "@/modules/admin/infrastructure/cases-api";
import { useAuth } from "@/modules/auth/application/use-auth";
import { cn } from "@/lib/utils";

import { CaseFilters, panelFilterCount } from "./case-filters";
import { CaseRow } from "./case-row";
import {
  CasesEmpty,
  CasesError,
  FOCUS,
  CasesSkeleton,
  LINK_BUTTON,
  Notice,
  SourceNotices,
  TOUCH,
  TodayScreens,
} from "./case-states";
import { CaseSubjects, seesGroup } from "./case-subjects";
import { CaseTabs } from "./case-tabs";
import { CaseTopics } from "./case-topics";
import { OldScreens } from "./old-screens";
import { PenaltyShortcuts } from "./penalty-shortcuts";
import { useOnline } from "./use-online";

export interface CasesPaneProps {
  filters: Filters;
  /** O que está no campo e o que já foi mandado (2 letras ou mais, 300 ms depois). */
  search: string;
  q: string;
  list: ReturnType<typeof useCaseList>;
  /** O caso aberto, quando há; "lote" em `/casos/lote`. */
  openId: string | null;
  onChange: (next: Partial<Filters>) => void;
  onSearch: (text: string) => void;
}

function UpdatedAgo({ at }: { at: number }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 5_000);
    return () => clearInterval(timer);
  }, []);
  return <p>{updatedAgoLabel(at, now)}</p>;
}

const rowsOf = (root: HTMLElement | null) => [
  ...(root?.querySelectorAll<HTMLElement>("[data-case-id]") ?? []),
];

/** A coluna da lista: topo, assuntos, situação, filtros, linhas e "Carregar mais". */
export function CasesPane(props: CasesPaneProps) {
  const { filters, search, q, list, openId, onChange, onSearch } = props;
  const { user } = useAuth();
  const root = useRef<HTMLDivElement>(null);
  const searching = q !== "";
  const online = useOnline();

  const pages = list.data?.pages ?? [];
  const first = pages[0];
  const last = pages[pages.length - 1];
  const items: CaseListItem[] = pages.flatMap((p) => p.items);
  const total = last?.meta.total ?? 0;
  const unreadable = pages.reduce((sum, p) => sum + p.unreadable, 0);

  const countsQuery = useCaseListCounts(
    first?.meta.readAt ?? null,
    filters.group,
    !list.isPending,
    filters.topic,
  );
  const counts = countsQuery.data ?? null;
  const summary = counts && countsSummary(counts);
  const toDo = filters.tab === "TO_DO" && !filters.legacy;
  const toDoView = toDo && !searching;
  const numbers = counts && !searching ? subjectNumbers(counts, filters) : null;
  // Dentro do assunto, os antigos dele; sem a conta por assunto (API de antes), nenhum número.
  const legacyCount = filters.group ? counts?.legacyByGroup?.[filters.group] : counts?.legacy;
  const inGroup = filters.group && seesGroup(counts, filters.group) ? filters.group : null;
  // "Novo" só faz sentido no recorte que a API conta: a aba inteira, um assunto ou uma pergunta.
  const narrowed = !!(
    filters.owner ||
    filters.companyUserId ||
    filters.cityId ||
    filters.from ||
    filters.to
  );
  const newCount =
    toDoView && !narrowed && !countsQuery.isPlaceholderData ? (counts?.newSince ?? 0) : 0;

  // Voltar do caso: o foco vai para a linha de onde se saiu. Do lote: para o link dele, que some em
  // outro assunto ou com o lote desligado; aí, para o título.
  const title = useRef<HTMLHeadingElement>(null);
  const previous = useRef(openId);
  useEffect(() => {
    if (previous.current === "lote" && !openId) {
      const link = root.current?.querySelector<HTMLElement>("[data-batch-link]");
      link?.focus();
      // Sem o link, ou com ele recolhido em "Mais", o foco não pega.
      if (!link || document.activeElement !== link) title.current?.focus();
    } else if (previous.current && !openId) {
      rowsOf(root.current)
        .find((row) => row.dataset.caseId === previous.current)
        ?.focus({ preventScroll: true });
    }
    previous.current = openId;
  }, [openId]);

  // Depois de "Carregar mais", o foco vai para o primeiro caso novo. O pedido acaba junto com a
  // busca: com erro ou sem caso novo, um "Atualizar" depois não leva o foco.
  const focusFrom = useRef<number | null>(null);
  useEffect(() => {
    const from = focusFrom.current;
    if (from === null || list.isFetchingNextPage) return;
    focusFrom.current = null;
    if (items.length > from) rowsOf(root.current)[from]?.focus({ preventScroll: true });
  }, [items.length, list.data, list.isFetchingNextPage, list.isFetchNextPageError]);

  const loadMore = () => {
    focusFrom.current = items.length;
    void list.fetchNextPage();
  };
  const refresh = () => {
    void list.refetch();
    void countsQuery.refetch();
  };
  const showNew = () => {
    refresh();
    root.current?.closest("section")?.scrollTo?.({ top: 0 });
  };

  // O leitor de tela ouve o total só depois de a pessoa filtrar ou buscar.
  const view = JSON.stringify([filters, q]);
  // Filtro ou busca nova: o "Carregar mais" de antes não vale.
  useEffect(() => {
    focusFrom.current = null;
  }, [view]);
  const [firstView] = useState(view);
  const announcement =
    newCount > 0
      ? newCasesLabel(newCount)
      : view !== firstView && first && !list.isPlaceholderData
        ? casesLabel(total)
        : "";

  const queryString = filtersToQuery(filters);
  const row = (item: CaseListItem) => (
    <CaseRow
      key={item.id}
      item={item}
      href={`/casos/${encodeURIComponent(item.id)}${queryString}`}
      selected={openId === item.id}
      myAdminId={user?.id ?? null}
      showTab={searching}
    />
  );
  const companyName = items.find((i) => i.company?.contractorUserId === filters.companyUserId)
    ?.company?.name;
  const updateFailed = !!first && list.isError && !list.isFetchNextPageError;

  return (
    <div ref={root}>
      {openId && (
        <a href="#caso-aberto" className="sr-only focus:not-sr-only focus:block focus:p-2">
          Pular para o caso aberto
        </a>
      )}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <header className="px-3 pt-3 xl:pt-2">
        <div className="flex items-center justify-between gap-2">
          <h1
            ref={title}
            tabIndex={-1}
            className="text-2xl font-bold text-[#1d1d1b] focus:outline-none"
          >
            Casos
          </h1>
          <Button variant="outline" className={TOUCH} onClick={refresh} disabled={list.isFetching}>
            Atualizar
          </Button>
        </div>
        {counts && summary ? (
          // O que não é caso cabe numa linha: a conta, a hora e o que o sistema fez abrem dela.
          <details className="text-sm">
            <summary className={cn("cursor-pointer py-3 text-[#1d1d1b] lg:py-2", FOCUS)}>
              {summary.urgent.join(" · ") || "Nada com pressa agora."}
            </summary>
            <div className="space-y-1 pb-3 text-[#525252]">
              {summary.system && (
                <Link href="/casos?situacao=resolvidos&por=sistema" className={LINK_BUTTON}>
                  {summary.system}
                </Link>
              )}
              <p>{counts.howItCounts}</p>
              {counts.lateByGroup && (
                <p>Urgente: é para agora ou passou do prazo. Cada caso conta uma vez.</p>
              )}
              <p>Números das {hourLabel(counts.calculatedAt)}.</p>
              {first && <UpdatedAgo at={first.fetchedAt} />}
            </div>
          </details>
        ) : (
          <div className="py-2 text-sm text-[#525252]">
            {first && <UpdatedAgo at={first.fetchedAt} />}
          </div>
        )}
      </header>

      <div
        className={cn(
          "space-y-2 border-b border-[#e5e5e5] px-3 pb-3",
          // No celular, o resultado da busca vem logo abaixo do campo.
          searching && "hidden sm:block",
        )}
      >
        <CaseSubjects
          group={filters.group}
          counts={counts}
          numbers={numbers}
          showLate={toDoView}
          disabled={searching}
          onChange={(group) => onChange({ group })}
        />
        {inGroup && (
          <CaseTopics
            group={inGroup}
            topic={filters.topic}
            counts={counts}
            toDo={toDo}
            disabled={searching}
            onChange={(topic) => onChange({ topic })}
          >
            {inGroup === "PENALTY" && <PenaltyShortcuts />}
          </CaseTopics>
        )}
      </div>

      <div className="space-y-2 border-b border-[#e5e5e5] px-3 py-2">
        <CaseFilters
          filters={filters}
          counts={counts}
          search={search}
          onChange={onChange}
          onSearch={onSearch}
        >
          {filters.legacy ? (
            <div className="w-full space-y-1 text-sm text-[#1d1d1b]">
              <h2 className="text-lg font-semibold">Antigos</h2>
              <p>
                Já estavam parados havia muito tempo quando a aba Casos começou. Não têm prazo e não
                entram no número do menu.
              </p>
              <button
                type="button"
                className={LINK_BUTTON}
                onClick={() => onChange({ legacy: false })}
              >
                Voltar para os de agora
              </button>
            </div>
          ) : (
            <CaseTabs
              tab={filters.tab}
              group={filters.group}
              topic={filters.topic}
              counts={counts}
              disabled={searching}
              onChange={(tab) => onChange({ tab })}
            />
          )}
        </CaseFilters>
        {filters.companyUserId && !searching && (
          <p className="flex items-center gap-2 text-sm text-[#1d1d1b]">
            <span className="rounded bg-[#e5e5e5] px-2 py-1">
              {companyName ? `Só casos de ${companyName}` : "Só casos de uma empresa"}
            </span>
            <button
              type="button"
              className={LINK_BUTTON}
              onClick={() => onChange({ companyUserId: null })}
            >
              Tirar
            </button>
          </p>
        )}
        {searching && (
          <p className="text-sm text-[#525252]">
            Buscando em todas as situações, inclusive resolvidos e antigos.
          </p>
        )}
        {/* Sem nenhum resultado, o "Limpar busca" é o do aviso de vazio. */}
        {search && !(searching && first && items.length === 0) && (
          <button type="button" className={cn("text-sm", LINK_BUTTON)} onClick={() => onSearch("")}>
            Limpar busca
          </button>
        )}
      </div>

      {newCount > 0 && (
        <div className="sticky top-0 z-10 border-b border-[#e5e5e5] bg-white p-2">
          <Button variant="secondary" className={cn("w-full", TOUCH)} onClick={showNew}>
            {newCasesLabel(newCount)}. Mostrar
          </Button>
        </div>
      )}
      {first && !online && (
        <Notice>
          {`Sem internet. Esta lista é das ${hourLabel(first.fetchedAt)}${
            list.isPlaceholderData ? ", de antes do filtro novo" : ""
          }. Tente de novo quando a conexão voltar.`}
        </Notice>
      )}
      {updateFailed && online && (
        <Notice>
          Não conseguimos atualizar. Você está vendo a lista de {hourLabel(first.fetchedAt)}.{" "}
          <button type="button" className={LINK_BUTTON} onClick={refresh}>
            Tentar de novo
          </button>
        </Notice>
      )}
      {first && <SourceNotices sources={first.sources} now={new Date(first.fetchedAt)} />}
      {unreadable > 0 && (
        <Notice>
          {plural(unreadable, "caso não pôde ser mostrado", "casos não puderam ser mostrados")}.
          Toque em Atualizar; se continuar, avise quem cuida do sistema.
        </Notice>
      )}

      {!first ? (
        list.isError || !online ? (
          <>
            <CasesError
              text={
                !online
                  ? "Você está sem internet. A lista aparece quando a conexão voltar."
                  : isUnreadableCase(list.error)
                  ? "Não conseguimos ler os casos. Avise quem cuida do sistema. As telas de hoje continuam funcionando."
                  : "Não conseguimos carregar os casos. Confira a conexão e toque em Tentar de novo. As telas de hoje continuam funcionando."
              }
              onRetry={refresh}
            />
            <div className="px-4 pb-4 text-[#1d1d1b]">
              <TodayScreens />
            </div>
          </>
        ) : (
          <CasesSkeleton />
        )
      ) : (
        <div
          aria-busy={list.isPlaceholderData}
          className={cn(list.isPlaceholderData && online && "opacity-50")}
        >
          {/* Enquanto o filtro novo não responde, a lista vazia ainda é a do filtro de antes. */}
          {items.length === 0 && unreadable === 0 && list.isPlaceholderData && online && (
            <CasesSkeleton />
          )}
          {items.length === 0 && unreadable === 0 && !list.isPlaceholderData && (
            <CasesEmpty
              tab={filters.tab}
              legacyView={filters.legacy}
              search={q}
              filtered={panelFilterCount(filters, "") > 0}
              group={filters.group}
              seesGroup={inGroup !== null}
              inTopic={filters.topic !== null}
              watching={counts?.watching ?? 0}
              legacy={counts?.legacy ?? 0}
              onClearSearch={() => onSearch("")}
              onClearFilters={() => {
                const { tab, legacy, group, topic } = filters;
                onChange({ ...DEFAULT_CASE_FILTERS, tab, legacy, group, topic });
              }}
              onSeeAll={() => onChange({ group: null })}
              onSeeGroup={() => onChange({ topic: null })}
              onSeeWatching={() => onChange({ tab: "WATCHING" })}
              onSeeLegacy={() => onChange({ ...DEFAULT_CASE_FILTERS, legacy: true })}
            />
          )}
          {toDoView ? (
            bandGroups(items).map((group) => (
              <div key={`${group.band}-${group.items[0].id}`}>
                <h2 className="px-3 pt-2 text-sm sm:text-xs font-semibold uppercase text-[#525252]">
                  {BAND_LABELS[group.band]}
                </h2>
                {group.band === "NOW" && (
                  <p className="px-3 text-sm sm:text-xs text-[#737373]">
                    Vaga paga sem ninguém, que já começou ou vai começar.
                  </p>
                )}
                <ul>{group.items.map(row)}</ul>
              </div>
            ))
          ) : (
            <ul>{items.map(row)}</ul>
          )}

          {items.length > 0 && (
            <div className="space-y-2 p-3 text-sm text-[#525252]">
              <p>
                Mostrando {items.length} de {casesLabel(total)}
              </p>
              {list.isFetchNextPageError ? (
                <p role="alert">
                  <span>Não conseguimos carregar mais casos.</span>{" "}
                  <button type="button" className={LINK_BUTTON} onClick={loadMore}>
                    Tentar de novo
                  </button>
                </p>
              ) : (
                list.hasNextPage && (
                  <Button
                    variant="outline"
                    className={cn("w-full", TOUCH)}
                    disabled={list.isFetchingNextPage}
                    onClick={loadMore}
                  >
                    {list.isFetchingNextPage ? "Carregando…" : "Carregar mais"}
                  </Button>
                )
              )}
            </div>
          )}
          {toDoView && !!counts?.legacy && legacyCount !== 0 && (
            <div className="px-3 pb-3 text-sm">
              <button
                type="button"
                className={LINK_BUTTON}
                onClick={() =>
                  onChange({ ...DEFAULT_CASE_FILTERS, legacy: true, group: filters.group })
                }
              >
                {legacyCount === undefined && filters.group
                  ? `Antigos de ${GROUP_LABELS[filters.group]}`
                  : `Antigos: ${casesLabel(legacyCount ?? counts.legacy)}`}
                <span aria-hidden="true" className="ml-1">
                  ›
                </span>
              </button>
            </div>
          )}
          {!searching && (filters.legacy || filters.tab === "CLOSED") && <OldScreens />}
        </div>
      )}
    </div>
  );
}
