"use client";

import { useId } from "react";

import { TAB_LABELS, tabNumbers } from "@/modules/admin/application/cases-presentation";
import type {
  CaseCounts,
  CaseGroup,
  CaseTab,
  CaseTopic,
} from "@/modules/admin/infrastructure/cases-api";
import { cn } from "@/lib/utils";

import { FIELD } from "./case-filters";
import { TOUCH } from "./case-states";

const TABS: CaseTab[] = ["TO_DO", "WAITING", "WATCHING", "CLOSED"];

/**
 * A situação: no celular e na coluna de 380 px do computador, uma lista de escolher, na mesma linha do
 * botão de buscar; entre as duas larguras, os botões. O número é o do assunto aberto. "Resolvidos" não
 * tem número; sem os números, nenhuma tem (nunca "0" no lugar de erro).
 */
export function CaseTabs({
  tab,
  group,
  topic,
  counts,
  onChange,
  disabled,
}: {
  tab: CaseTab;
  group: CaseGroup | null;
  topic: CaseTopic | null;
  counts: CaseCounts | null;
  onChange: (tab: CaseTab) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const numbers = counts ? tabNumbers(counts, group, topic) : {};
  return (
    <>
      <div className="min-w-0 flex-1 sm:hidden xl:block">
        <label htmlFor={id} className="sr-only">
          Situação
        </label>
        <select
          id={id}
          value={tab}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value as CaseTab)}
          className={cn("font-medium", FIELD)}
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
        className="hidden w-full grid-cols-4 gap-2 sm:grid xl:hidden"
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
