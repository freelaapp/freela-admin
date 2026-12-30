"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

import { activeFilterCount } from "@/modules/admin/application/cases-presentation";
import { useCitiesCatalog } from "@/modules/admin/application/use-cities-catalog";
import type { CaseCounts, CaseFilters as Filters } from "@/modules/admin/infrastructure/cases-api";
import { cn } from "@/lib/utils";

import { TOUCH } from "./case-states";

export interface CaseFiltersProps {
  filters: Filters;
  counts: CaseCounts | null;
  search: string;
  onChange: (next: Partial<Filters>) => void;
  onSearch: (text: string) => void;
  /** A situação, na mesma linha do botão. */
  children?: React.ReactNode;
}

export const FIELD = cn(
  "w-full rounded-lg border border-[#d4d4d4] bg-white px-3 text-base lg:text-sm text-[#1d1d1b] disabled:opacity-50",
  TOUCH,
);

/** O assunto não conta: fica à vista, fora deste quadro. */
export const panelFilterCount = (filters: Filters, search: string) =>
  activeFilterCount({ ...filters, group: null }, search);

export function Pill({
  pressed,
  disabled,
  onClick,
  label,
  count,
}: {
  pressed: boolean;
  disabled: boolean;
  onClick: () => void;
  label: string;
  count?: number;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 text-sm disabled:opacity-50",
        TOUCH,
        pressed
          ? "border-[#1d1d1b] bg-[#1d1d1b] text-white"
          : "border-[#e5e5e5] bg-white text-[#1d1d1b]",
      )}
    >
      {label}
      {count !== undefined && (
        <>
          {" "}
          <span className="tabular-nums">{count}</span>
        </>
      )}
    </button>
  );
}

/** A cidade vai pelo NOME, só quando bate com o catálogo. */
function CityField({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (city: string | null) => void;
}) {
  const [draft, setDraft] = useState(value ?? "");
  const { data } = useCitiesCatalog();
  const names = new Set((data ?? []).map((c) => c.name));
  return (
    <label className="block text-sm sm:text-xs text-[#525252]">
      Cidade
      <input
        list="casos-cidades"
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          if (!e.target.value) onChange(null);
          else if (names.has(e.target.value)) onChange(e.target.value);
        }}
        onBlur={() => setDraft(value ?? "")}
        className={cn("mt-1", FIELD)}
      />
      <datalist id="casos-cidades">
        {[...names].map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </label>
  );
}

/**
 * A situação (`children`), a busca e os filtros, numa linha só com o botão que abre o resto. No celular o
 * botão abre a busca e os filtros; nas telas maiores a busca fica sempre à vista. Buscando, os filtros
 * somem: a busca procura em tudo, e o resultado fica logo abaixo do campo.
 */
export function CaseFilters({
  filters,
  counts,
  search,
  onChange,
  onSearch,
  children,
}: CaseFiltersProps) {
  const [open, setOpen] = useState(false);
  const searching = search.trim().length >= 2;
  const active = panelFilterCount(filters, search.trim());
  // A API só conta estes recortes em "Para resolver" e na aba inteira.
  const numbers = filters.tab === "TO_DO" && !filters.legacy && !filters.group ? counts : null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {children}
        <button
          type="button"
          aria-expanded={open}
          aria-label={active ? `Buscar e filtrar (${active})` : "Buscar e filtrar"}
          onClick={() => setOpen((v) => !v)}
          className={cn(
            "flex shrink-0 items-center gap-1 rounded-lg border border-[#d4d4d4] px-3 text-sm font-medium text-[#1d1d1b]",
            TOUCH,
          )}
        >
          <span className="sm:hidden">Buscar</span>
          <span className="hidden sm:inline">Filtrar</span>
          {active > 0 && <span>({active})</span>}
          <ChevronDown
            className={cn("h-4 w-4 shrink-0", open && "rotate-180")}
            aria-hidden="true"
          />
        </button>
        <label
          className={cn(
            "w-full text-sm font-medium text-[#1d1d1b] sm:block sm:w-auto sm:flex-1 xl:w-full xl:flex-none",
            open || searching ? "block" : "hidden",
          )}
        >
          <span className="sm:sr-only">Buscar pessoa, empresa ou telefone</span>
          <input
            type="search"
            value={search}
            maxLength={80}
            placeholder="Nome, empresa ou telefone"
            onChange={(e) => onSearch(e.target.value)}
            className={cn("mt-1 font-normal sm:mt-0", FIELD)}
          />
        </label>
      </div>

      {open && !searching && (
        <div className="space-y-2">
          <div role="group" aria-label="Responsável" className="flex flex-wrap gap-2">
            <Pill
              label="Comigo"
              count={numbers?.mine}
              pressed={filters.owner === "me"}
              disabled={false}
              onClick={() => onChange({ owner: filters.owner === "me" ? null : "me" })}
            />
            <Pill
              label="Sem responsável"
              count={numbers?.unassigned}
              pressed={filters.owner === "none"}
              disabled={false}
              onClick={() => onChange({ owner: filters.owner === "none" ? null : "none" })}
            />
          </div>
          {filters.tab === "CLOSED" && !filters.legacy && (
            <div role="group" aria-label="Resolvido por" className="flex flex-wrap gap-2">
              {(
                [
                  [null, "Todos"],
                  ["SYSTEM", "Pelo sistema"],
                  ["ADMIN", "Pela equipe"],
                ] as const
              ).map(([closedBy, label]) => (
                <Pill
                  key={label}
                  label={label}
                  pressed={filters.closedBy === closedBy}
                  disabled={false}
                  onClick={() => onChange({ closedBy })}
                />
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            {(["from", "to"] as const).map((field) => (
              <label key={field} className="block text-sm sm:text-xs text-[#525252]">
                {field === "from" ? "De" : "Até"}
                <input
                  type="date"
                  value={filters[field] ?? ""}
                  onChange={(e) => onChange({ [field]: e.target.value || null })}
                  className={cn("mt-1", FIELD)}
                />
              </label>
            ))}
          </div>
          <p className="text-sm sm:text-xs text-[#737373]">
            {filters.tab === "CLOSED"
              ? "O período vale sobre o dia em que o caso foi resolvido."
              : "O período vale sobre o dia em que o caso foi aberto."}
          </p>
          <CityField
            key={filters.cityId ?? ""}
            value={filters.cityId}
            onChange={(cityId) => onChange({ cityId })}
          />
        </div>
      )}
    </>
  );
}
