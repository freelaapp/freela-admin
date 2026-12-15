"use client";

import { useMemo, useState } from "react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  formatCurrencyCents,
  formatInteger,
} from "@/modules/admin/application/dashboard-presentation";
import type { DashboardContractorTicket } from "@/modules/admin/infrastructure/dashboard-api";

type SortKey = "cents" | "vacancies" | "averageTicketCents";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "cents", label: "Faturamento" },
  { key: "vacancies", label: "Vagas" },
  { key: "averageTicketCents", label: "Ticket médio" },
];

/**
 * Ticket médio por contratante (faturamento ÷ vagas da empresa), ordenável. `completedOnly` = a API já
 * segue a regra de 15/12/2026 (só vaga com serviço concluído); sem ela, vaga paga, como era.
 */
export function TicketByContractorDialog({
  rows,
  truncated,
  periodLabel,
  totalAverageCents,
  completedOnly = false,
  onClose,
}: {
  rows: DashboardContractorTicket[];
  truncated: boolean;
  periodLabel: string;
  totalAverageCents: number | null;
  completedOnly?: boolean;
  onClose: () => void;
}) {
  const [sort, setSort] = useState<SortKey>("cents");
  const sorted = useMemo(
    () =>
      [...rows].sort(
        (a, b) => (b[sort] ?? -1) - (a[sort] ?? -1) || (a.name ?? "").localeCompare(b.name ?? ""),
      ),
    [rows, sort],
  );

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} className="max-w-2xl">
      <DialogContent>
        <DialogClose onClick={onClose} />
        <DialogHeader>
          <DialogTitle>Ticket médio por contratante</DialogTitle>
          <DialogDescription>
            {periodLabel} · ticket médio total {formatCurrencyCents(totalAverageCents)}. Cada empresa:
            o que pagou ÷ vagas {completedOnly ? "concluídas" : "pagas"} dela.
          </DialogDescription>
        </DialogHeader>
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-[#525252]">
          <span>Ordenar por:</span>
          {SORTS.map((s) => (
            <button
              key={s.key}
              type="button"
              aria-pressed={sort === s.key}
              onClick={() => setSort(s.key)}
              className={
                sort === s.key
                  ? "min-h-9 cursor-pointer rounded-md bg-[#1d1d1b] px-3 font-medium text-white"
                  : "min-h-9 cursor-pointer rounded-md border border-[#e5e5e5] px-3 hover:bg-[#f7f7f7]"
              }
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="max-h-[55vh] overflow-y-auto pr-1">
          {sorted.length === 0 ? (
            <p className="text-sm text-[#737373]">Nenhuma vaga {completedOnly ? "concluída" : "paga"} no período.</p>
          ) : (
            <ul className="divide-y divide-[#f0f0f0]">
              {sorted.map((r) => (
                <li
                  key={r.contractorUserId}
                  className="flex flex-wrap items-start justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-[#1d1d1b]">
                      {r.name ?? "Contratante sem nome"}
                    </p>
                    <p className="text-xs text-[#737373]">
                      {formatInteger(r.vacancies)} {r.vacancies === 1 ? "vaga" : "vagas"}{" "}
                      {completedOnly ? "concluída" : "paga"}
                      {r.vacancies === 1 ? "" : "s"}
                      {r.city ? ` · ${r.city}${r.uf ? `/${r.uf}` : ""}` : ""}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold tabular-nums text-[#1d1d1b]">
                      {formatCurrencyCents(r.averageTicketCents)}
                    </p>
                    <p className="text-xs text-[#525252]">
                      {formatCurrencyCents(r.cents)} no período
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {truncated && (
            <p className="mt-2 text-xs text-[#737373]">
              Mostrando as 200 empresas que mais pagaram.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
