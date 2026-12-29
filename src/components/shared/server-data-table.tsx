"use client";

/**
 * A tabela das listas ligadas ao banco (`useServerTable`) sobre o `DataTable`. O rodapé, o aviso de
 * linhas novas e os estados também funcionam soltos (filas e Central de casos), com valores simples.
 */
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Loader2, Search, X } from "lucide-react";

import { DataTable, type Column } from "@/components/shared/data-table";
import { Button } from "@/components/ui/button";
import { ChoicePills } from "@/components/ui/choice-pills";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsMobile } from "@/hooks/use-mobile";
import type { ServerTable } from "@/modules/shared/application/use-server-table";
import {
  announceArrived,
  announceMore,
  countedAtText,
  failureText,
  footerText,
  formatCount,
  LIST_TEXTS,
  manyRowsText,
  moreFailedText,
  newRowsText,
  noMatchHint,
  noMatchTitle,
  searchTooShortText,
  type ListNoun,
} from "@/modules/shared/domain/server-list-texts";

export type { ListNoun };

export interface FilterOption {
  value: string;
  label: string;
  count?: number;
}

export type ServerFilter =
  | { kind: "chips"; key: string; label: string; allLabel: string; options: readonly FilterOption[]; hint?: string }
  | { kind: "select"; key: string; label: string; allLabel: string; options: readonly FilterOption[]; hint?: string }
  | { kind: "toggle"; key: string; label: string; onValue: string; count?: number }
  | { kind: "dates"; fromKey: string; toKey: string; label: string }
  | {
      kind: "custom";
      keys: readonly string[];
      label: string;
      render: (api: Pick<ServerTable<unknown>, "filters" | "setFilters">) => React.ReactNode;
      /** Como o filtro aparece escrito no resumo e na exportação. null = não está aplicado. */
      describe: (filters: Record<string, string>) => string | null;
    };

export interface ServerDataTableProps<Row extends { id?: string | number }> {
  table: ServerTable<Row>;
  columns: Column<Row>[];
  noun: ListNoun;
  /** Lida pelo leitor de tela: o que a lista mostra e em que ordem. */
  caption: string;
  /** `phone` = a busca acha telefone (dica do DDD). */
  search?: { label?: string; placeholder: string; hint?: string; phone?: boolean };
  filters?: readonly ServerFilter[];
  /** Vazio sem busca nem filtro. */
  empty: { title: string; text?: string; action?: React.ReactNode };
  /** Botões ao lado de "Atualizar": exportar. */
  actions?: React.ReactNode;
  /** Resumo da base inteira acima da lista (somas, contadores). */
  summary?: React.ReactNode;
  newRows?: NewRowsNoticeProps;
  /** Só no computador: o cartão do celular não é clicável. A coluna "Ações" precisa do botão de abrir. */
  onRowClick?: (row: Row) => void;
}

/** A partir de quantos filtros o celular os guarda atrás de "Filtros (n)". */
const COLLAPSE_FROM = 3;
/** Daqui para cima, avisa que filtrar costuma ser mais rápido. */
const MANY_ROWS = 500;
const SLOW_MS = 5000;

const FIELD_FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d1d1b]";
/** Anel escuro nos botões: o âmbar do `Button` não passa no contraste. */
const BUTTON_FOCUS = "focus-visible:ring-[#1d1d1b] focus-visible:ring-offset-2";
const DATE_INPUT = `h-11 rounded-lg border border-[#8c8c8c] bg-white px-3 text-base text-[#1d1d1b] md:h-9 md:text-sm ${FIELD_FOCUS}`;

const dayText = (iso: string) => iso.split("-").reverse().join("/");

export function describeActiveFilters(
  filters: readonly ServerFilter[],
  values: Record<string, string>,
): { label: string; value: string }[] {
  return filters.flatMap((filter) => {
    let value: string | null = null;
    if (filter.kind === "dates") {
      const from = values[filter.fromKey];
      const to = values[filter.toKey];
      value = [from && `de ${dayText(from)}`, to && `até ${dayText(to)}`].filter(Boolean).join(" ") || null;
    } else if (filter.kind === "custom") {
      value = filter.describe(values);
    } else if (values[filter.key]) {
      value =
        filter.kind === "toggle"
          ? "Sim"
          : (filter.options.find((o) => o.value === values[filter.key])?.label ?? values[filter.key]);
    }
    return value ? [{ label: filter.label, value }] : [];
  });
}

/** "com “bar” e Falhou" */
function activeTextOf(term: string | undefined, active: { label: string; value: string }[]) {
  const parts = [...(term ? [`“${term}”`] : []), ...active.map((f) => (f.value === "Sim" ? f.label : f.value))];
  if (parts.length === 0) return "";
  const last = parts.pop()!;
  return `com ${parts.length ? `${parts.join(", ")} e ` : ""}${last}`;
}

function DatesFilter({
  filter,
  table,
}: {
  filter: Extract<ServerFilter, { kind: "dates" }>;
  table: Pick<ServerTable<unknown>, "filters" | "setFilters">;
}) {
  const from = table.filters[filter.fromKey] ?? "";
  const to = table.filters[filter.toKey] ?? "";
  const [draft, setDraft] = useState({ from, to });
  useEffect(() => setDraft({ from, to }), [from, to]);
  const fromId = useId();
  const toId = useId();
  const inverted = (d: { from: string; to: string }) => !!d.from && !!d.to && d.to < d.from;
  // O campo de data entrega anos pela metade ("0002") enquanto a pessoa digita.
  const complete = (value: string) => value === "" || value >= "2000";

  const change = (next: { from: string; to: string }) => {
    setDraft(next);
    if (!complete(next.from) || !complete(next.to) || inverted(next)) return;
    table.setFilters({ [filter.fromKey]: next.from || undefined, [filter.toKey]: next.to || undefined });
  };

  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-xs font-medium text-[#525252]">{filter.label}</legend>
      <div className="flex flex-wrap items-center gap-2 text-sm text-[#525252]">
        <label htmlFor={fromId}>De</label>
        <input id={fromId} type="date" className={DATE_INPUT} value={draft.from} onChange={(e) => change({ ...draft, from: e.target.value })} />
        <label htmlFor={toId}>até</label>
        <input id={toId} type="date" className={DATE_INPUT} value={draft.to} onChange={(e) => change({ ...draft, to: e.target.value })} />
      </div>
      {inverted(draft) && (
        <p role="alert" className="mt-1 text-xs text-red-700">
          {LIST_TEXTS.invalidDates}
        </p>
      )}
    </fieldset>
  );
}

function FilterControl({
  filter,
  table,
}: {
  filter: ServerFilter;
  table: Pick<ServerTable<unknown>, "filters" | "setFilters">;
}) {
  const id = useId();
  if (filter.kind === "dates") return <DatesFilter filter={filter} table={table} />;
  if (filter.kind === "custom") return <>{filter.render(table)}</>;
  if (filter.kind === "toggle") {
    return (
      <label className="flex min-h-11 items-center gap-2 text-sm text-[#1d1d1b] md:min-h-9">
        <input
          type="checkbox"
          className="h-4 w-4 accent-[#1d1d1b]"
          checked={table.filters[filter.key] === filter.onValue}
          onChange={(e) => table.setFilters({ [filter.key]: e.target.checked ? filter.onValue : undefined })}
        />
        {filter.label}
        {filter.count !== undefined && ` (${formatCount(filter.count)})`}
      </label>
    );
  }
  const options = [
    { value: "", label: filter.allLabel },
    ...filter.options.map((o) => ({
      value: o.value,
      label: o.count === undefined ? o.label : `${o.label} (${formatCount(o.count)})`,
    })),
  ];
  const value = table.filters[filter.key] ?? "";
  const set = (next: string) => table.setFilters({ [filter.key]: next || undefined });

  if (filter.kind === "chips") {
    return (
      <div className="min-w-0">
        <p aria-hidden className="mb-1 text-xs font-medium text-[#525252]">{filter.label}</p>
        <ChoicePills aria-label={filter.label} options={options} value={value} onChange={set} className="[&_button]:min-h-11 [&_button]:focus:ring-[#1d1d1b] md:[&_button]:min-h-0" />
        {filter.hint && <p className="mt-1 text-xs text-[#525252]">{filter.hint}</p>}
      </div>
    );
  }
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-[#525252]">{filter.label}</label>
      <NativeSelect id={id} value={value} onChange={(e) => set(e.target.value)} className="min-h-11 text-base focus:ring-[#1d1d1b] md:min-h-9 md:text-sm">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </NativeSelect>
      {filter.hint && <p className="mt-1 text-xs text-[#525252]">{filter.hint}</p>}
    </div>
  );
}

export interface ServerListFooterProps {
  shown: number;
  total: number | null;
  approx?: boolean;
  countedAt?: number | null;
  noun: ListNoun;
  hasMore: boolean;
  isUpdating?: boolean;
  isLoadingMore: boolean;
  moreFailed: boolean;
  onLoadMore: () => void;
}

export function ServerListFooter({
  shown,
  total,
  approx = false,
  countedAt,
  noun,
  hasMore,
  isUpdating = false,
  isLoadingMore,
  moreFailed,
  onLoadMore,
}: ServerListFooterProps) {
  const [showCount, setShowCount] = useState(false);
  // O total do banco só aparece na frase quando ainda há páginas e ele é maior que o aberto.
  const usesTotal = !isUpdating && hasMore && total !== null && shown < total && !!countedAt;
  const failed = moreFailed && !isLoadingMore;

  return (
    <div data-testid="server-list-footer" className="flex flex-col gap-3 border-t border-[#e5e5e5] px-4 py-3 md:flex-row md:flex-wrap md:items-center md:justify-between">
      <div className="text-sm text-[#525252]">
        <p>
          <span>{isUpdating ? LIST_TEXTS.updating : footerText({ shown, total, approx, hasMore, noun })}</span>
          {usesTotal && (
            <>
              {" · "}
              <button type="button" aria-expanded={showCount} onClick={() => setShowCount((v) => !v)} className={`min-h-11 text-[#8a5300] underline md:min-h-0 ${FIELD_FOCUS}`}>
                {LIST_TEXTS.showCount}
              </button>
            </>
          )}
        </p>
        {usesTotal && showCount && <p className="text-xs">{countedAtText(countedAt!, approx)}</p>}
        {hasMore && shown >= MANY_ROWS && <p className="text-xs">{manyRowsText(shown)}</p>}
        {failed && (
          <p role="alert" className="text-red-700">
            {moreFailedText(shown)}
          </p>
        )}
      </div>
      {failed ? (
        <Button type="button" variant="outline" data-list-retry onClick={onLoadMore} className={`h-11 w-full md:w-auto ${BUTTON_FOCUS}`}>
          {LIST_TEXTS.retry}
        </Button>
      ) : (
        hasMore && (
          <Button type="button" variant="outline" onClick={onLoadMore} disabled={isLoadingMore || isUpdating} className={`h-11 w-full md:w-auto ${BUTTON_FOCUS}`}>
            {isLoadingMore ? LIST_TEXTS.loading : LIST_TEXTS.loadMore}
          </Button>
        )
      )}
    </div>
  );
}

export interface NewRowsNoticeProps {
  /** Com `exact`: quantos entraram, contado pela API. Sem: contador menos o total de quando a lista abriu. */
  difference: number;
  exact?: boolean;
  noun: { one: string; many: string };
  onShow: () => void;
  /** Falso quando quem envolve já anuncia (a `ServerDataTable`). */
  announce?: boolean;
}

export function NewRowsNotice({ difference, exact = false, noun, onShow, announce = true }: NewRowsNoticeProps) {
  const text = newRowsText(difference, exact, noun);
  return (
    <>
      {announce && (
        <span role="status" className="sr-only">
          {text}
        </span>
      )}
      {text && (
        <div className="flex justify-center border-b border-[#e5e5e5] p-2">
          <Button type="button" variant="outline" onClick={onShow} className={`h-11 md:h-9 ${BUTTON_FOCUS}`}>
            {text} · {difference < 0 ? LIST_TEXTS.refresh : "Mostrar"}
          </Button>
        </div>
      )}
    </>
  );
}

export interface ServerListStateProps {
  state: "loading" | "empty" | "no-match" | "error";
  noun: ListNoun;
  layout: "table" | "cards" | null;
  failure?: ServerTable<unknown>["failure"];
  /** Para o vazio por filtro: "com “bar exemplo” e Falhou". */
  activeText?: string;
  searchKind?: "letters" | "digits" | null;
  phone?: boolean;
  empty?: ServerDataTableProps<never>["empty"];
  onRetry?: () => void;
  onClear?: () => void;
}

function LoadingState({ noun, layout }: Pick<ServerListStateProps, "noun" | "layout">) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  // Antes de saber a largura, o CSS escolhe o esqueleto.
  return (
    <div data-testid="server-list-loading" className="space-y-2 p-4">
      {layout !== "cards" && (
        <div className={`space-y-3 ${layout === null ? "hidden md:block" : ""}`}>
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-5 w-full motion-reduce:animate-none" />
          ))}
        </div>
      )}
      {layout !== "table" && (
        <div className={`space-y-2 ${layout === null ? "md:hidden" : ""}`}>
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24 w-full motion-reduce:animate-none" />
          ))}
        </div>
      )}
      <p className="text-xs text-[#525252]">Carregando {noun.many}…</p>
      {slow && <p className="text-xs text-[#525252]">{LIST_TEXTS.slow}</p>}
    </div>
  );
}

export function ServerListState({
  state,
  noun,
  layout,
  failure,
  activeText = "",
  searchKind = null,
  phone = false,
  empty,
  onRetry,
  onClear,
}: ServerListStateProps) {
  if (state === "loading") return <LoadingState noun={noun} layout={layout} />;

  const kind = failure?.kind ?? "network";
  const canRetry = kind !== "forbidden" && kind !== "missing";

  return (
    <div data-testid="server-list-state" className="flex flex-col items-center gap-3 px-4 py-10 text-center text-sm text-[#525252]">
      {state === "error" && (
        <>
          <p role="alert" className="text-red-700">
            {failureText(kind, noun)}
          </p>
          {kind === "invalid" && onClear && (
            <Button type="button" variant="outline" onClick={onClear} className={`h-11 ${BUTTON_FOCUS}`}>
              {LIST_TEXTS.clearFilters}
            </Button>
          )}
          {canRetry && onRetry && (
            <Button type="button" variant="outline" onClick={onRetry} className={`h-11 ${BUTTON_FOCUS}`}>
              {LIST_TEXTS.retry}
            </Button>
          )}
        </>
      )}
      {state === "empty" && (
        <>
          <p className="font-medium text-[#1d1d1b]">{empty?.title}</p>
          {empty?.text && <p>{empty.text}</p>}
          {empty?.action}
        </>
      )}
      {state === "no-match" && (
        <>
          <p className="font-medium text-[#1d1d1b]">{noMatchTitle(noun, activeText)}</p>
          <p>{noMatchHint(searchKind, phone)}</p>
          {onClear && (
            <Button type="button" variant="outline" onClick={onClear} className={`h-11 ${BUTTON_FOCUS}`}>
              {LIST_TEXTS.clearAll}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

/** O que o leitor de tela ouve: lista que chegou, linhas a mais, ordem trocada. */
function useListAnnouncements<Row extends { id?: string | number }>(
  { table, noun, columns }: ServerDataTableProps<Row>,
  sectionRef: React.RefObject<HTMLElement | null>,
) {
  const [message, setMessage] = useState("");
  // O clique em "Carregar mais" esperando resposta: de que linha partiu e de que consulta era.
  const pending = useRef<{ from: number; query: string; started: boolean } | null>(null);
  const last = useRef<{ result: string; sort: string | undefined } | null>(null);
  const result = JSON.stringify([table.filters, table.search.applied?.term ?? null]);
  const { rows, sort, isLoading, isFetching, isLoadingMore, error } = table;
  const total = table.total?.value ?? null;
  const query = JSON.stringify([result, sort]);

  useEffect(() => {
    if (isLoading || isFetching || error) return;
    const previous = last.current;
    if (previous && previous.result === result && previous.sort === sort) return;
    last.current = { result, sort };
    if (previous && previous.result === result) {
      const [field, direction] = sort?.startsWith("-") ? [sort.slice(1), "desc" as const] : [sort, "asc" as const];
      const column = columns.find((c) => c.sortKey === field);
      if (column) {
        setMessage(`${column.sortLabels?.[direction] ?? `${column.header}: ${direction === "asc" ? "menor" : "maior"} primeiro`}.`);
      }
    } else {
      setMessage(rows.length === 0 ? noMatchTitle(noun, "") : announceArrived(rows.length, total, noun));
    }
  }, [result, sort, isLoading, isFetching, error, rows.length, total, noun, columns]);

  // Depois de "Carregar mais": foco na primeira linha nova (ou no "Tentar de novo").
  useEffect(() => {
    const wait = pending.current;
    if (!wait) return;
    // Outro filtro, busca ou ordem: aquele clique não vale mais.
    if (wait.query !== query) {
      pending.current = null;
      return;
    }
    if (isLoadingMore) {
      wait.started = true;
      return;
    }
    const { from } = wait;
    if (rows.length > from) {
      pending.current = null;
      sectionRef.current?.querySelectorAll<HTMLElement>("[data-row-id]")[from]?.focus({ preventScroll: true });
      setMessage(announceMore(rows.length - from, rows.length, total));
    } else if (error === "more") {
      pending.current = null;
      sectionRef.current?.querySelector<HTMLElement>("[data-list-retry]")?.focus();
    } else if (wait.started) {
      pending.current = null;
    }
  }, [query, rows.length, isLoadingMore, error, total, sectionRef]);

  return {
    message,
    loadMore: () => {
      pending.current = { from: rows.length, query, started: false };
      if (table.error === "more") table.retry();
      else table.loadMore();
    },
  };
}

export function ServerDataTable<Row extends { id?: string | number }>(props: ServerDataTableProps<Row>) {
  const { table, columns, noun, caption, search, filters = [], empty, actions, summary, newRows, onRowClick } = props;
  const isMobile = useIsMobile();
  const layout = isMobile === null ? null : isMobile ? ("cards" as const) : ("table" as const);
  const sectionRef = useRef<HTMLElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const searchId = useId();
  const hintId = useId();
  const shortId = useId();
  const { message, loadMore } = useListAnnouncements(props, sectionRef);

  const active = describeActiveFilters(filters, table.filters);
  const collapsible = layout === "cards" && filters.length >= COLLAPSE_FROM;
  const rows = table.rows;
  const hasHint = !!(search?.hint || search?.phone);
  const state =
    layout === null || table.isLoading || (rows.length === 0 && table.isFiltering)
      ? ("loading" as const)
      : table.error === "first"
        ? ("error" as const)
        : rows.length === 0
          ? table.isActive
            ? ("no-match" as const)
            : ("empty" as const)
          : null;
  // Total guardado há minutos não serve para contar o que entrou.
  const showNewRows = newRows && (newRows.exact || !table.total?.approx);
  const busy = table.isFetching && !table.isLoading && !table.isLoadingMore;

  const showNew = () => {
    newRows?.onShow();
    void table.refresh("first");
    sectionRef.current?.scrollIntoView?.({ block: "start" });
    sectionRef.current?.focus({ preventScroll: true });
  };

  return (
    <section ref={sectionRef} aria-label={caption} tabIndex={-1} className="rounded-xl border border-[#e5e5e5] bg-white">
      <span role="status" className="sr-only">
        {message}
        {showNewRows ? ` ${newRowsText(newRows.difference, !!newRows.exact, newRows.noun) ?? ""}` : ""}
      </span>

      {/* A barra fica fora de qualquer condição: desmontar tiraria o foco no meio da digitação. */}
      <div className="space-y-3 border-b border-[#e5e5e5] p-4">
        {search && (
          <div>
            <label htmlFor={searchId} className="mb-1 block text-xs font-medium text-[#525252]">
              {search.label ?? LIST_TEXTS.searchLabel}
            </label>
            <div className="relative max-w-md">
              <Search aria-hidden className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]" />
              <input
                id={searchId}
                type="text"
                enterKeyHint="search"
                maxLength={80}
                value={table.search.value}
                aria-describedby={[hasHint && hintId, table.search.tooShort && shortId].filter(Boolean).join(" ") || undefined}
                aria-invalid={table.search.tooShort || undefined}
                placeholder={search.placeholder}
                onChange={(e) => table.search.onChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") table.submitSearch();
                  if (e.key === "Escape" && table.search.value) {
                    e.preventDefault();
                    e.stopPropagation();
                    table.search.onChange("");
                  }
                }}
                className={`h-11 w-full rounded-lg border border-[#8c8c8c] bg-white pl-9 pr-11 text-base text-[#1d1d1b] placeholder:text-[#737373] md:h-9 md:text-sm ${FIELD_FOCUS}`}
              />
              {table.search.value && (
                <button
                  type="button"
                  aria-label={LIST_TEXTS.clearSearch}
                  onClick={() => table.search.onChange("")}
                  className={`absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-[#525252] md:h-9 md:w-9 ${FIELD_FOCUS}`}
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            {hasHint && (
              <p id={hintId} className="mt-1 text-xs text-[#525252]">{search.hint ?? LIST_TEXTS.phoneHint}</p>
            )}
            {/* A região existe antes do texto, senão o leitor de tela não o anuncia. */}
            <div aria-live="polite">
              {table.search.tooShort && (
                <p id={shortId} className="mt-1 text-xs text-[#8a5300]">
                  {searchTooShortText(table.search.min)}
                </p>
              )}
            </div>
          </div>
        )}

        {collapsible && (
          <Button type="button" variant="outline" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((v) => !v)} className={`h-11 w-full ${BUTTON_FOCUS}`}>
            {active.length ? `Filtros (${active.length})` : "Filtros"}
            {filtersOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </Button>
        )}
        {collapsible && !filtersOpen && active.length > 0 && (
          <p className="text-xs text-[#525252]">{active.map((f) => `${f.label}: ${f.value}`).join(" · ")}</p>
        )}
        {filters.length > 0 && (!collapsible || filtersOpen) && (
          <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end">
            {filters.map((filter) => (
              <FilterControl key={filter.kind === "dates" ? filter.fromKey : filter.kind === "custom" ? filter.keys.join() : filter.key} filter={filter} table={table} />
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {table.isActive && (
            <Button type="button" variant="ghost" onClick={table.clearFilters} className={`h-11 md:h-9 ${BUTTON_FOCUS}`}>
              {LIST_TEXTS.clearFilters}
            </Button>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {actions}
            <Button type="button" variant="outline" onClick={() => void table.refresh("first")} className={`h-11 md:h-9 ${BUTTON_FOCUS}`}>
              {busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" />}
              {LIST_TEXTS.refresh}
            </Button>
          </div>
        </div>
      </div>

      {table.droppedFilters.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e5e5] px-4 py-2 text-sm text-[#8a5300]">
          <p>{LIST_TEXTS.droppedFilters}</p>
          <Button type="button" variant="ghost" onClick={table.dismissDropped} className={`h-11 md:h-9 ${BUTTON_FOCUS}`}>
            Entendi
          </Button>
        </div>
      )}
      {table.restarted && (
        <p className="border-b border-[#e5e5e5] px-4 py-2 text-sm text-[#8a5300]">{LIST_TEXTS.restarted}</p>
      )}
      {table.refreshFailed && (
        <p role="alert" className="border-b border-[#e5e5e5] px-4 py-2 text-sm text-red-700">
          {LIST_TEXTS.refreshFailed}
        </p>
      )}
      {summary && <div className="border-b border-[#e5e5e5] px-4 py-3">{summary}</div>}
      {showNewRows && <NewRowsNotice {...newRows} onShow={showNew} announce={false} />}

      {state ? (
        <ServerListState
          state={state}
          noun={noun}
          layout={layout}
          failure={table.failure}
          activeText={activeTextOf(table.search.applied?.term, active)}
          searchKind={table.search.applied?.kind ?? null}
          phone={search?.phone}
          empty={empty}
          onRetry={table.retry}
          onClear={table.clearFilters}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            data={rows}
            frame="none"
            layout={layout!}
            serverSort={{ value: table.sort, onChange: table.setSort }}
            isFetching={table.isFiltering}
            caption={caption}
            onRowClick={onRowClick}
          />
          <ServerListFooter
            shown={rows.length}
            total={table.total?.value ?? null}
            approx={table.total?.approx}
            countedAt={table.countedAt}
            noun={noun}
            hasMore={table.hasMore}
            isUpdating={table.isFiltering || busy}
            isLoadingMore={table.isLoadingMore}
            moreFailed={table.error === "more"}
            onLoadMore={loadMore}
          />
        </>
      )}
    </section>
  );
}
