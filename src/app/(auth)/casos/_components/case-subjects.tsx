"use client";

import { AlertTriangle } from "lucide-react";

import { GROUP_LABELS, plural } from "@/modules/admin/application/cases-presentation";
import type { CaseCounts, CaseGroup } from "@/modules/admin/infrastructure/cases-api";
import { cn } from "@/lib/utils";

import { FOCUS } from "./case-states";

const GROUPS = Object.keys(GROUP_LABELS) as CaseGroup[];

/** Sem `visibleGroups` (ainda carregando, ou API de antes) a pessoa vê todos. */
export const seesGroup = (counts: CaseCounts | null, group: CaseGroup) =>
  counts?.visibleGroups?.includes(group) ?? true;

export interface CaseSubjectsProps {
  group: CaseGroup | null;
  counts: CaseCounts | null;
  /** Os da situação aberta; nulo (Resolvidos, busca, API de antes) = sem número nenhum. */
  numbers: { total: number; byGroup: Record<CaseGroup, number> } | null;
  /** Os urgentes são os de "Para resolver": nas outras situações não aparecem. */
  showLate: boolean;
  disabled: boolean;
  onChange: (group: CaseGroup | null) => void;
}

/** Os assuntos, sempre à vista e na mesma ordem: a pessoa acha pelo lugar. */
export function CaseSubjects(props: CaseSubjectsProps) {
  const { group, counts, numbers, showLate, disabled, onChange } = props;
  const button = (value: CaseGroup | null, label: string, count?: number, late = 0) => {
    const pressed = group === value;
    return (
      <button
        key={label}
        type="button"
        aria-pressed={pressed}
        disabled={disabled}
        onClick={() => onChange(value)}
        className={cn(
          // A altura é a das duas linhas: o botão não pula quando os urgentes chegam ou somem. Na coluna
          // do computador, a fileira sem urgente fica baixa: a tela é larga e curta.
          "min-h-14 xl:min-h-9 min-w-0 rounded-lg border px-3 py-1 text-left text-sm font-medium disabled:opacity-50",
          FOCUS,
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
        {late > 0 && (
          <>
            <span className="sr-only">, </span>
            <span
              className={cn(
                "flex items-center gap-1 text-sm sm:text-xs",
                !pressed && "text-[#b91c1c]",
              )}
            >
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {plural(late, "urgente", "urgentes")}
            </span>
          </>
        )}
      </button>
    );
  };

  return (
    <div
      role="group"
      aria-label="Assunto"
      className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"
    >
      {button(null, "Todos", numbers?.total)}
      {GROUPS.filter((value) => seesGroup(counts, value)).map((value) =>
        button(
          value,
          GROUP_LABELS[value],
          numbers?.byGroup[value],
          showLate ? counts?.lateByGroup?.[value] : 0,
        ),
      )}
    </div>
  );
}
