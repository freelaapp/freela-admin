"use client";

import { CheckCircle2, Info, AlertTriangle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { FinanceBlockView, FinanceRowView } from "@/modules/admin/application/finance-breakdown-presentation";

/**
 * Um card do Financeiro aberto em linhas, no jeito do "Destino das vagas" do dashboard: o
 * número grande, as linhas que formam ele (toque no nome para ver o que é e de onde vem), a
 * linha do total e a frase que confere a soma. "Fora desta conta" fica embaixo, separado.
 */
export function FinanceBlockCard({
  title,
  icon: Icon,
  iconColor = "text-[#eca826]",
  help,
  view,
  className,
}: {
  title: string;
  icon: React.ElementType;
  iconColor?: string;
  help?: string;
  view: FinanceBlockView;
  className?: string;
}) {
  return (
    <Card role="group" aria-label={title} className={cn("flex min-w-0 flex-col gap-2 p-4", className)}>
      <div className="flex items-center gap-2">
        <Icon className={cn("h-5 w-5 shrink-0", iconColor)} />
        <h3 className="text-sm font-semibold text-[#1d1d1b]">{title}</h3>
        {help && (
          <span
            title={help}
            aria-label={`Sobre: ${title}`}
            className="ml-auto shrink-0 cursor-help text-[#a3a3a3] hover:text-[#737373]"
          >
            <Info className="h-3.5 w-3.5" />
          </span>
        )}
      </div>
      <p
        className={cn("text-2xl font-bold", view.totalNegative ? "text-red-600" : "text-[#1d1d1b]")}
        style={{ fontFamily: "var(--font-display)" }}
      >
        {view.total}
      </p>
      {view.note && <p className="text-xs text-[#737373]">{view.note}</p>}

      <ul className="mt-1 divide-y divide-[#f0f0f0] border-t border-[#f0f0f0]">
        {view.rows.map((r) => (
          <FinanceRow key={r.key} row={r} />
        ))}
      </ul>

      <div className="flex items-baseline justify-between gap-3 border-t-2 border-[#1d1d1b] pt-2">
        <span className="text-sm font-semibold text-[#1d1d1b]">= {view.totalLabel}</span>
        <span
          className={cn(
            "shrink-0 text-sm font-bold tabular-nums",
            view.totalNegative ? "text-red-600" : "text-[#1d1d1b]",
          )}
        >
          {view.total}
        </span>
      </div>
      <p
        className={cn(
          "flex items-center gap-1 text-xs",
          view.checkOk ? "text-green-700" : "text-amber-700",
        )}
      >
        {view.checkOk ? (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        )}
        {view.check}
      </p>

      {view.outside.length > 0 && (
        <div className="mt-1 rounded-lg bg-[#f7f7f7] px-3 py-2">
          <p className="text-xs font-medium text-[#737373]">Fora desta conta (só para saber)</p>
          <ul className="divide-y divide-[#ececec]">
            {view.outside.map((r) => (
              <FinanceRow key={r.key} row={r} muted />
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function FinanceRow({ row, muted = false }: { row: FinanceRowView; muted?: boolean }) {
  return (
    <li>
      <details>
        <summary className="flex cursor-pointer list-none items-baseline justify-between gap-3 py-2 [&::-webkit-details-marker]:hidden">
          <span className={cn("min-w-0 text-sm", muted ? "text-[#525252]" : "text-[#1d1d1b]")}>
            {row.label}
            <span
              aria-hidden="true"
              className="ml-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full border border-[#d4d4d4] text-[10px] text-[#737373]"
            >
              ?
            </span>
            <span className="sr-only"> (o que é e de onde vem)</span>
            {row.countText && (
              <span className="ml-1.5 whitespace-nowrap text-xs text-[#737373]">· {row.countText}</span>
            )}
          </span>
          <span
            className={cn(
              "shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums",
              row.tone === "minus" ? "text-red-600" : muted ? "text-[#525252]" : "text-[#1d1d1b]",
            )}
          >
            {row.amount}
          </span>
        </summary>
        <p className="pb-2 text-xs text-[#525252]">{row.help}</p>
      </details>
    </li>
  );
}
