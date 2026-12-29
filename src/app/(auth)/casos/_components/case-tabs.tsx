"use client";

import { TAB_LABELS } from "@/modules/admin/application/cases-presentation";
import type { CaseCounts, CaseTab } from "@/modules/admin/infrastructure/cases-api";
import { cn } from "@/lib/utils";

import { TOUCH } from "./case-states";

const TABS: CaseTab[] = ["TO_DO", "WAITING", "WATCHING", "CLOSED"];

/** "Resolvidos" não tem número; sem os números, nenhuma tem (nunca "0" no lugar de erro). */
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
  const numbers: Partial<Record<CaseTab, number>> = counts
    ? { TO_DO: counts.toDo, WAITING: counts.waiting, WATCHING: counts.watching }
    : {};
  return (
    <div
      role="group"
      aria-label="Situação dos casos"
      className="flex gap-2 overflow-x-auto p-1 sm:grid sm:grid-cols-2"
    >
      {TABS.map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={tab === value}
          disabled={disabled}
          onClick={() => onChange(value)}
          className={cn(
            "shrink-0 whitespace-nowrap rounded-lg border px-3 text-sm font-medium disabled:opacity-50",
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
  );
}
