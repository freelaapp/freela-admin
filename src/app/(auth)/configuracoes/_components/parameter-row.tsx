"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PlatformParameter } from "@/modules/admin/infrastructure/platform-parameters-api";
import {
  capSeatsLabel,
  lastChangeLabel,
  parameterAmount,
  parameterIsOn,
  parameterValueLabel,
  rangeSummary,
  stateLabel,
} from "@/modules/admin/application/platform-parameters-presentation";

export const CAP_KEY = "ranking.worked_here_cap_pct";
export const ROTATION_PREFIX = "rotation.";
const ROTATION_SEAL = "Valor inicial, pendente do Dr. José";

/**
 * Uma regra em 2 linhas: nome, valor grande, situação e botões; e, menor, padrão, faixa e a última
 * mudança. A ajuda própria fica em "Como funciona" (a ajuda comum do grupo aparece uma vez no topo dele).
 */
export function ParameterRow({
  param,
  canEdit,
  showHelp,
  groupTag,
  onEdit,
  onHistory,
}: {
  param: PlatformParameter;
  canEdit: boolean;
  /** Falso quando o grupo já mostra a mesma ajuda uma vez no topo. */
  showHelp: boolean;
  /** Na lista simples da busca, o assunto da regra aparece como etiqueta. */
  groupTag?: string;
  onEdit: (key: string) => void;
  onHistory: (key: string) => void;
}) {
  const [helpOpen, setHelpOpen] = useState(false);
  const on = parameterIsOn(param);
  return (
    <section aria-label={param.label} className="border-t border-[#f0f0f0] py-3">
      {groupTag && <p className="text-[11px] font-semibold text-[#737373]">{groupTag}</p>}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-sm font-medium text-[#1d1d1b]">{param.label}</span>
          <span className="text-lg font-bold text-[#1d1d1b]">{parameterAmount(param, param.value)}</span>
          {param.key === CAP_KEY && <span className="text-xs text-[#737373]">({capSeatsLabel(param.value)})</span>}
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              on ? "bg-green-50 text-green-700" : "bg-[#f7f7f7] text-[#525252]"
            }`}
          >
            <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${on ? "bg-green-600" : "bg-[#a3a3a3]"}`} />
            {stateLabel(param)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <Button size="sm" className="min-h-11 sm:min-h-0" onClick={() => onEdit(param.key)}>
              Alterar
            </Button>
          )}
          <Button variant="outline" size="sm" className="min-h-11 sm:min-h-0" onClick={() => onHistory(param.key)}>
            <History className="mr-1 h-3.5 w-3.5" />
            Histórico
          </Button>
        </div>
      </div>
      <p className="mt-1 text-xs text-[#737373]">
        <span>
          Padrão: {parameterValueLabel(param, param.defaultValue)} · {rangeSummary(param)}
        </span>
        <span aria-hidden> · </span>
        <span>{lastChangeLabel(param)}</span>
      </p>
      {param.key.startsWith(ROTATION_PREFIX) && (
        <p className="mt-1">
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">{ROTATION_SEAL}</span>
        </p>
      )}
      {showHelp && param.help && (
        <div className="mt-1">
          <button
            type="button"
            aria-expanded={helpOpen}
            onClick={() => setHelpOpen((v) => !v)}
            className="inline-flex min-h-11 items-center gap-1 text-xs font-medium text-[#1d1d1b] underline underline-offset-2 sm:min-h-0"
          >
            {helpOpen ? <ChevronDown className="h-3.5 w-3.5" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
            Como funciona
          </button>
          {helpOpen && <p className="mt-1 text-xs text-[#737373]">{param.help}</p>}
        </div>
      )}
    </section>
  );
}
