"use client";

import { useId, useMemo, useState } from "react";
import { Search, ChevronUp, ChevronDown, ChevronsUpDown, Loader2 } from "lucide-react";

import { LIST_TEXTS } from "@/modules/shared/domain/server-list-texts";

/**
 * Papel da coluna no cartão do celular (abaixo de `md`, spec 2026-09-24 §D).
 * Sem isto: a 1ª coluna é o título; header "Ações" ou vazio vai para o rodapé;
 * o resto vira "Rótulo: valor". `hide` tira a coluna só do cartão e `more`
 * manda para o "Ver mais" do próprio cartão.
 */
export type ColumnMobileRole = "title" | "hide" | "actions" | "more";

export interface Column<T> {
  header: string;
  accessor: keyof T | ((row: T) => React.ReactNode);
  sortAccessor?: (row: T) => string | number | Date | null | undefined;
  sortable?: boolean;
  className?: string;
  mobile?: ColumnMobileRole;
  /** Ordem que o SERVIDOR aplicou nesta coluna (vira `aria-sort` no cabeçalho). */
  ariaSort?: "ascending" | "descending" | "other";
  /** O que a coluna mostra (a conta e a fonte do número), no `title` do cabeçalho. */
  headerTitle?: string;
  /** Campo que o SERVIDOR sabe ordenar (ex.: "createdAt"). Só vale com `serverSort`. */
  sortKey?: string;
  /** Como a ordem aparece escrita no celular. Sem isto: "menor primeiro" / "maior primeiro". */
  sortLabels?: { asc: string; desc: string };
}

interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  searchPlaceholder?: string;
  searchKey?: keyof T;
  filters?: React.ReactNode;
  footer?: React.ReactNode;
  defaultSort?: { index: number; direction: "asc" | "desc" };
  controlledSearch?: { value: string; onChange: (v: string) => void };
  isFetching?: boolean;
  /** Legenda da tabela (lida pelo leitor de tela): o que a lista mostra e em que ordem. */
  caption?: string;
  /** O que mostrar com a lista vazia (padrão: "Nenhum resultado encontrado."). */
  emptyMessage?: React.ReactNode;
  /**
   * Clique em qualquer lugar da linha (tabela do computador). Botões, links e
   * campos dentro da linha continuam fazendo só o que fazem, e arrastar para
   * selecionar texto não abre nada. É atalho do mouse: a linha precisa ter
   * também o botão de abrir (teclado e leitor de tela vão por ele).
   */
  onRowClick?: (row: T) => void;
  /** Padrão "both" (tabela e cartões, separados por CSS). Os outros desenham uma árvore só. */
  layout?: "both" | "table" | "cards";
  /** "none" = sem moldura, sem barra de busca e sem rodapé (quem envolve desenha). Padrão "card". */
  frame?: "card" | "none";
  /**
   * Ordem do servidor: "-createdAt" = do maior para o menor. Desliga a ordem do navegador.
   * `onChange("")` = a pessoa escolheu "Padrão".
   */
  serverSort?: { value: string | undefined; onChange: (sort: string) => void };
}

/** O que, dentro da linha, já tem o próprio clique: não abre a linha. */
const OWN_CLICK =
  'button, a, input, select, textarea, label, summary, [role="button"], [role="menuitem"], [role="checkbox"], [data-row-click-ignore]';

/**
 * O clique veio da própria linha? Não se veio de um botão/link dela, de um
 * diálogo aberto por ela (o React passa o clique do portal para a linha) ou de
 * uma seleção de texto.
 */
export function isRowOwnClick(target: EventTarget | null, row: Element): boolean {
  if (!(target instanceof Element) || !row.contains(target)) return false;
  const own = target.closest(OWN_CLICK);
  if (own && row.contains(own)) return false;
  const selected = typeof window !== "undefined" ? window.getSelection?.()?.toString() : "";
  return !selected;
}

type SortState = { index: number; direction: "asc" | "desc" };

function compareValues(
  a: string | number | Date | null | undefined,
  b: string | number | Date | null | undefined,
): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "pt-BR");
}

/** Como as colunas se distribuem no cartão do celular. */
export function planMobileCard<T>(columns: Column<T>[]): {
  title: number | null;
  fields: number[];
  more: number[];
  actions: number[];
} {
  const isActions = (col: Column<T>) => {
    if (col.mobile) return col.mobile === "actions";
    const header = col.header.trim().toLowerCase();
    return header === "" || header === "ações";
  };
  const visible = columns
    .map((col, index) => ({ col, index }))
    .filter(({ col }) => col.mobile !== "hide");
  const actions = visible.filter(({ col }) => isActions(col)).map(({ index }) => index);
  const content = visible.filter(({ col }) => !isActions(col));
  const title = (content.find(({ col }) => col.mobile === "title") ?? content[0])?.index ?? null;
  const rest = content.filter(({ index }) => index !== title);
  const fields = rest.filter(({ col }) => col.mobile !== "more").map(({ index }) => index);
  const more = rest.filter(({ col }) => col.mobile === "more").map(({ index }) => index);
  return { title, fields, more, actions };
}

function renderCell<T>(col: Column<T>, row: T): React.ReactNode {
  return typeof col.accessor === "function" ? col.accessor(row) : String(row[col.accessor] ?? "");
}

/** Os campos "Rótulo: valor" do cartão. */
function CardFields<T>({ columns, indexes, row }: { columns: Column<T>[]; indexes: number[]; row: T }) {
  return (
    <dl className="mt-2 space-y-1.5">
      {indexes.map((index) => (
        <div key={index} className="flex items-start justify-between gap-3">
          <dt className="shrink-0 text-xs text-[#737373]" title={columns[index].headerTitle}>
            {columns[index].header}
          </dt>
          <dd className="min-w-0 break-words text-right text-[#1d1d1b]">
            {renderCell(columns[index], row)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function CardMore<T>({ titleId, ...props }: { columns: Column<T>[]; indexes: number[]; row: T; titleId?: string }) {
  const [open, setOpen] = useState(false);
  const buttonId = useId();
  return (
    <div className="mt-2">
      {open && <CardFields {...props} />}
      <button
        type="button"
        id={buttonId}
        // "Ver mais" + o título do cartão: numa lista, os botões não podem ter todos o mesmo nome.
        aria-labelledby={titleId && `${buttonId} ${titleId}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="mt-1 flex min-h-11 w-full items-center justify-center gap-1 rounded-lg text-xs font-medium text-[#525252] hover:bg-[#f7f7f7]"
      >
        {open ? LIST_TEXTS.seeLess : LIST_TEXTS.seeMore}
        {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}

/** Ações do cartão: nos modos novos, grade de 2 colunas com alvos de 44 px. */
const CARD_ACTIONS = {
  both: "mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-[#f2f2f2] pt-2 [&_a]:min-h-10 [&_button]:inline-flex [&_button]:min-h-10 [&_button]:min-w-10 [&_button]:items-center [&_button]:justify-center",
  single:
    "mt-3 grid grid-cols-2 gap-2 border-t border-[#f2f2f2] pt-2 [&>div]:contents [&>div>div]:contents [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:justify-center [&_button]:inline-flex [&_button]:min-h-11 [&_button]:w-full [&_button]:items-center [&_button]:justify-center",
};

function parseSortValue(value: string): SortState | null {
  const [index, direction] = value.split(":");
  if (!index || (direction !== "asc" && direction !== "desc")) return null;
  return { index: Number(index), direction };
}

export function DataTable<T extends { id?: string | number }>({
  columns,
  data,
  searchPlaceholder = "Buscar...",
  searchKey,
  filters,
  footer,
  defaultSort,
  controlledSearch,
  isFetching = false,
  caption,
  emptyMessage = "Nenhum resultado encontrado.",
  onRowClick,
  layout = "both",
  frame = "card",
  serverSort,
}: DataTableProps<T>) {
  const [internalSearch, setInternalSearch] = useState("");
  const [sort, setSort] = useState<SortState | null>(defaultSort ?? null);
  const isControlled = !!controlledSearch;
  const search = isControlled ? controlledSearch.value : internalSearch;
  const setSearch = isControlled ? controlledSearch.onChange : setInternalSearch;

  const filteredData = useMemo(() => {
    if (isControlled || !searchKey) return data;
    const needle = search.toLowerCase();
    return data.filter((row) =>
      String(row[searchKey] ?? "").toLowerCase().includes(needle),
    );
  }, [data, searchKey, search, isControlled]);

  const sortedData = useMemo(() => {
    if (!sort || serverSort) return filteredData;
    const col = columns[sort.index];
    if (!col?.sortAccessor) return filteredData;
    const arr = [...filteredData];
    arr.sort((a, b) => {
      const cmp = compareValues(col.sortAccessor!(a), col.sortAccessor!(b));
      return sort.direction === "asc" ? cmp : -cmp;
    });
    return arr;
  }, [filteredData, sort, columns, serverSort]);

  const toggleSort = (index: number) => {
    setSort((prev) => {
      if (!prev || prev.index !== index) return { index, direction: "asc" };
      if (prev.direction === "asc") return { index, direction: "desc" };
      return null;
    });
  };

  const sortSelectId = useId();
  const cardId = useId();
  const card = planMobileCard(columns);
  // Modos novos: cabeçalho que o teclado alcança, linha que recebe foco e alvos de 44 px.
  // Em "both" sem `serverSort`, o HTML é o de sempre.
  const single = layout !== "both";
  // O âmbar não chega a 3:1 sobre branco; o modo antigo fica como está.
  const accent = single || serverSort ? "text-[#8a5300]" : "text-[#eca826]";
  const sortOptions = columns
    .map((col, index) => ({ col, index }))
    .filter(({ col }) => (serverSort ? !!col.sortKey : col.sortable && col.sortAccessor));
  const serverDirection = (col: Column<T>) => {
    if (!serverSort || !col.sortKey) return null;
    if (serverSort.value === col.sortKey) return "asc" as const;
    return serverSort.value === `-${col.sortKey}` ? ("desc" as const) : null;
  };
  const rowFocusProps = (row: T, rowIdx: number) =>
    single ? { "data-row-id": rowKey(row, rowIdx), tabIndex: -1 } : {};
  const rowKey = (row: T, rowIdx: number) => String((row as { id?: string | number }).id ?? rowIdx);

  return (
    <div className={frame === "card" ? "bg-white rounded-xl border border-[#e5e5e5]" : undefined}>
      {/* Toolbar */}
      {frame === "card" && <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 p-4 border-b border-[#e5e5e5]">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#a3a3a3]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full h-9 pl-9 pr-4 rounded-lg bg-[#f7f7f7] border-none text-sm text-[#1d1d1b] placeholder:text-[#a3a3a3] focus:outline-none focus:ring-2 focus:ring-[#eca826]/30"
          />
        </div>
        {filters}
      </div>}

      {/* Table + cartões compartilham um único overlay/pill de carregamento
          (fix round 1, 2026-09-24): antes ele vivia só dentro do wrapper
          desktop (`hidden md:block`) e nunca aparecia no celular, onde a
          lista vazia dizia "Nenhum resultado encontrado." mesmo durante o
          1º carregamento (financeiro, diálogo de destinatários da campanha,
          seguro). Agora o wrapper relative cobre as duas árvores. */}
      <div className="relative">
        {/* Table */}
        {layout !== "cards" && <div
          className={single ? "overflow-x-auto" : "hidden overflow-x-auto md:block"}
          data-testid="data-table-desktop"
        >
          <table
            className={`w-full text-sm transition-[filter,opacity] duration-200 ${
              isFetching && sortedData.length > 0 ? "blur-[2px] opacity-60 pointer-events-none" : ""
            }`}
          >
            {caption && <caption className="sr-only">{caption}</caption>}
            <thead>
              <tr className="border-b border-[#e5e5e5]">
                {columns.map((col, i) => {
                  const isSortable = serverSort ? !!col.sortKey : !!col.sortable && !!col.sortAccessor;
                  const direction = serverSort ? serverDirection(col) : sort?.index === i ? sort.direction : null;
                  const active = direction !== null;
                  const onSort = serverSort
                    ? () => serverSort.onChange(direction === "asc" ? `-${col.sortKey}` : col.sortKey!)
                    : () => toggleSort(i);
                  const asButton = isSortable && (single || !!serverSort);
                  const ariaSort =
                    col.ariaSort ??
                    (isSortable && active
                      ? direction === "asc"
                        ? ("ascending" as const)
                        : ("descending" as const)
                      : undefined);
                  const label = (
                    <>
                      {col.header}
                      {isSortable &&
                        (active ? (
                          direction === "asc" ? (
                            <ChevronUp className={`w-3.5 h-3.5 ${accent}`} />
                          ) : (
                            <ChevronDown className={`w-3.5 h-3.5 ${accent}`} />
                          )
                        ) : (
                          <ChevronsUpDown className={`w-3.5 h-3.5 ${asButton ? "text-[#737373]" : "text-[#a3a3a3]"}`} />
                        ))}
                    </>
                  );
                  return (
                    <th
                      key={i}
                      aria-sort={ariaSort}
                      title={col.headerTitle}
                      onClick={isSortable && !asButton ? onSort : undefined}
                      className={`px-4 py-3 text-left font-medium text-[#737373] ${
                        isSortable
                          ? "cursor-pointer select-none hover:text-[#1d1d1b]"
                          : ""
                      } ${col.className || ""}`}
                    >
                      {asButton ? (
                        <button
                          type="button"
                          onClick={onSort}
                          className="inline-flex items-center gap-1 rounded font-medium hover:text-[#1d1d1b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d1d1b]"
                        >
                          {label}
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1">{label}</span>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sortedData.map((row, rowIdx) => (
                <tr
                  key={rowKey(row, rowIdx)}
                  {...rowFocusProps(row, rowIdx)}
                  className={`group/row border-b border-[#e5e5e5] last:border-0 hover:bg-[#f7f7f7] transition-colors ${
                    onRowClick ? "cursor-pointer" : ""
                  }`}
                  onClick={
                    onRowClick
                      ? (e: React.MouseEvent<HTMLTableRowElement>) => {
                          if (isRowOwnClick(e.target, e.currentTarget)) onRowClick(row);
                        }
                      : undefined
                  }
                >
                  {columns.map((col, colIdx) => (
                    <td
                      key={colIdx}
                      className={`px-4 py-3 ${col.className || ""}`}
                    >
                      {renderCell(col, row)}
                    </td>
                  ))}
                </tr>
              ))}
              {sortedData.length === 0 && (
                <tr>
                  <td
                    colSpan={columns.length}
                    className="px-4 py-8 text-center text-[#737373]"
                  >
                    {isFetching ? "Carregando…" : emptyMessage}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>}
        {/* Cartões: abaixo de md (spec 2026-09-24 §D) — mesma lista, busca e ordenação. */}
        {layout !== "table" && <div className={single ? undefined : "md:hidden"} data-testid="data-table-cards">
          {sortOptions.length > 0 && (
            <div className="flex items-center gap-2 border-b border-[#e5e5e5] px-4 py-3">
              <label htmlFor={sortSelectId} className="shrink-0 text-xs font-medium text-[#737373]">
                Ordenar por
              </label>
              <select
                id={sortSelectId}
                value={serverSort ? (serverSort.value ?? "") : sort ? `${sort.index}:${sort.direction}` : ""}
                onChange={(e) => {
                  if (!serverSort) setSort(parseSortValue(e.target.value));
                  else serverSort.onChange(e.target.value);
                }}
                className={`${single ? "h-11 md:h-10" : "h-10"} min-w-0 flex-1 rounded-lg border border-[#e5e5e5] bg-white px-3 text-sm text-[#1d1d1b] focus:outline-none focus:ring-2 focus:ring-[#eca826]/30`}
              >
                <option value="">Padrão</option>
                {sortOptions.flatMap(({ col, index }) =>
                  (["asc", "desc"] as const).map((direction) => (
                    <option
                      key={`${index}:${direction}`}
                      value={
                        serverSort
                          ? `${direction === "desc" ? "-" : ""}${col.sortKey}`
                          : `${index}:${direction}`
                      }
                    >
                      {serverSort
                        ? (col.sortLabels?.[direction] ??
                          `${col.header}: ${direction === "asc" ? "menor" : "maior"} primeiro`)
                        : `${col.header} (${direction === "asc" ? "crescente" : "decrescente"})`}
                    </option>
                  )),
                )}
              </select>
            </div>
          )}
          {sortedData.length > 0 ? (
            <ul
              className={`flex flex-col gap-2 p-3 transition-[filter,opacity] duration-200 ${
                isFetching ? "blur-[2px] opacity-60 pointer-events-none" : ""
              }`}
            >
              {sortedData.map((row, rowIdx) => (
                <li key={rowKey(row, rowIdx)} {...rowFocusProps(row, rowIdx)} className="rounded-lg border border-[#e5e5e5] bg-white p-3 text-sm">
                  {card.title !== null && (
                    <div id={card.more.length > 0 ? `${cardId}-${rowIdx}` : undefined} className="break-words font-semibold text-[#1d1d1b]">
                      {renderCell(columns[card.title], row)}
                    </div>
                  )}
                  {card.fields.length > 0 && <CardFields columns={columns} indexes={card.fields} row={row} />}
                  {card.more.length > 0 && <CardMore
                      columns={columns}
                      indexes={card.more}
                      row={row}
                      titleId={card.title === null ? undefined : `${cardId}-${rowIdx}`}
                    />}
                  {card.actions.length > 0 && (
                    <div
                      data-testid="data-table-card-actions"
                      className={single ? CARD_ACTIONS.single : CARD_ACTIONS.both}
                    >
                      {card.actions.map((index) => (
                        <div key={index}>{renderCell(columns[index], row)}</div>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : isFetching ? (
            <div className="flex items-center justify-center gap-2 px-4 py-8 text-[#737373]">
              <Loader2 className={`h-4 w-4 animate-spin ${accent}`} />
              <span className="text-xs font-medium">Carregando…</span>
            </div>
          ) : (
            <div className="px-4 py-8 text-center text-[#737373]">{emptyMessage}</div>
          )}
        </div>}
        {isFetching && sortedData.length > 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/90 border border-[#e5e5e5] shadow-sm">
              <Loader2 className={`h-4 w-4 animate-spin ${accent}`} />
              <span className="text-xs font-medium text-[#737373]">Carregando…</span>
            </div>
          </div>
        )}
      </div>
      {frame === "card" && footer && (
        <div className="px-4 py-3 border-t border-[#e5e5e5]">{footer}</div>
      )}
    </div>
  );
}
