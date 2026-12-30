"use client";

import { useId } from "react";

import { TAB_LABELS } from "@/modules/admin/application/cases-presentation";
import type { CaseCounts, CaseTab } from "@/modules/admin/infrastructure/cases-api";
import { cn } from "@/lib/utils";

import { FIELD } from "./case-filters";
import { TOUCH } from "./case-states";

const TABS: CaseTab[] = ["TO_DO", "WAITING", "WATCHING", "CLOSED"];

/**
 * A situação: no celular, uma lista de escolher, na linha inteira para o número caber; de 640 px para
 * cima, os botões. "Resolvidos" não tem número; sem os números, nenhuma tem (nunca "0" no lugar de
 * erro).
 */
export function CaseTabs({
  tab,
  counts,
  onChange,
  disabled,
}: {
  tab: CaseTab;
  counts: CaseCounts | null;
  onChange: (tab: CaseTab) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const numbers: Partial<Record<CaseTab, number>> = counts
    ? { TO_DO: counts.toDo, WAITING: counts.waiting, WATCHING: counts.watching }
    : {};
  return (
    <>
      <div className="sm:hidden">
        <label htmlFor={id} className="text-sm text-[#525252]">
          Situação
        </label>
        <select
          id={id}
          value={tab}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value as CaseTab)}
          className={cn("mt-1", FIELD)}
        >
          {TABS.map((value) => (
            <option key={value} value={value}>
              {[TAB_LABELS[value], numbers[value]].filter((part) => part !== undefined).join(" ")}
            </option>
          ))}
        </select>
      </div>
      <div
        role="group"
        aria-label="Situação dos casos"
        className="hidden grid-cols-2 gap-2 sm:grid"
      >
        {TABS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={tab === value}
            disabled={disabled}
            onClick={() => onChange(value)}
            className={cn(
              "rounded-lg border px-3 text-sm font-medium disabled:opacity-50",
              TOUCH,
              tab === value
                ? "border-[#1d1d1b] bg-[#1d1d1b] text-white"
                : "border-[#e5e5e5] bg-white text-[#1d1d1b]",
            )}
          >
            {TAB_LABELS[value]}
            {numbers[value] !== undefined && (
              <>
                {" "}
                <span className="tabular-nums">{numbers[value]}</span>
              </>
            )}
          </button>
        ))}
      </div>
    </>
  );
}
