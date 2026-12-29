"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

import { GROUP_LABELS, activeFilterCount } from "@/modules/admin/application/cases-presentation";
import { useCitiesCatalog } from "@/modules/admin/application/use-cities-catalog";
import type {
  CaseCounts,
  CaseFilters as Filters,
  CaseGroup,
} from "@/modules/admin/infrastructure/cases-api";
import { cn } from "@/lib/utils";

import { TOUCH } from "./case-states";

export interface CaseFiltersProps {
  filters: Filters;
  counts: CaseCounts | null;
  search: string;
  onChange: (next: Partial<Filters>) => void;
  onSearch: (text: string) => void;
}

const FIELD = cn(
  "w-full rounded-lg border border-[#d4d4d4] bg-white px-3 text-base lg:text-sm text-[#1d1d1b] disabled:opacity-50",
  TOUCH,
);
const GROUPS = Object.keys(GROUP_LABELS) as CaseGroup[];

function Pill({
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
  disabled,
  onChange,
}: {
  value: string | null;
  disabled: boolean;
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
        disabled={disabled}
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

/** Assunto, dono, busca e "Mais filtros". No celular, tudo abre ali mesmo. */
export function CaseFilters({ filters, counts, search, onChange, onSearch }: CaseFiltersProps) {
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(() => !!(filters.cityId || filters.from || filters.to));
  const searching = search.trim().length >= 2;
  const active = activeFilterCount(filters, search.trim());
  // A API só conta estes recortes em "Para resolver".
  const numbers = !searching && filters.tab === "TO_DO" && !filters.legacy ? counts : null;

  return (
    <div className="space-y-2 px-1">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex w-full items-center justify-between rounded-lg border border-[#e5e5e5] px-3 text-sm font-medium sm:hidden",
          TOUCH,
        )}
      >
        {active ? `Buscar e filtrar (${active})` : "Buscar e filtrar"}
        <ChevronDown className={cn("h-4 w-4", open && "rotate-180")} aria-hidden="true" />
      </button>

      <div className={cn("space-y-2 sm:block", open ? "block" : "hidden")}>
        <div role="group" aria-label="Assunto" className="flex flex-wrap gap-2">
          <Pill
            label="Todos"
            count={numbers?.toDo}
            pressed={filters.group === null}
            disabled={searching}
            onClick={() => onChange({ group: null })}
          />
          {GROUPS.map((group) => (
            <Pill
              key={group}
              label={GROUP_LABELS[group]}
              count={numbers?.byGroup[group]}
              pressed={filters.group === group}
              disabled={searching}
              onClick={() => onChange({ group })}
            />
          ))}
        </div>
        <div role="group" aria-label="Responsável" className="flex flex-wrap gap-2">
          <Pill
            label="Comigo"
            count={numbers?.mine}
            pressed={filters.owner === "me"}
            disabled={searching}
            onClick={() => onChange({ owner: filters.owner === "me" ? null : "me" })}
          />
          <Pill
            label="Sem responsável"
            count={numbers?.unassigned}
            pressed={filters.owner === "none"}
            disabled={searching}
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
                disabled={searching}
                onClick={() => onChange({ closedBy })}
              />
            ))}
          </div>
        )}
        <label className="block text-sm font-medium text-[#1d1d1b]">
          Buscar pessoa, empresa ou telefone
          <input
            type="search"
            value={search}
            maxLength={80}
            onChange={(e) => onSearch(e.target.value)}
            className={cn("mt-1 font-normal", FIELD)}
          />
        </label>
        <button
          type="button"
          aria-expanded={more}
          onClick={() => setMore((v) => !v)}
          className={cn("inline-flex items-center gap-1 text-sm font-medium", TOUCH)}
        >
          Mais filtros
          <ChevronDown className={cn("h-4 w-4", more && "rotate-180")} aria-hidden="true" />
        </button>
        {more && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              {(["from", "to"] as const).map((field) => (
                <label key={field} className="block text-sm sm:text-xs text-[#525252]">
                  {field === "from" ? "De" : "Até"}
                  <input
                    type="date"
                    value={filters[field] ?? ""}
                    disabled={searching}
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
              disabled={searching}
              onChange={(cityId) => onChange({ cityId })}
            />
          </div>
        )}
      </div>
    </div>
  );
}
