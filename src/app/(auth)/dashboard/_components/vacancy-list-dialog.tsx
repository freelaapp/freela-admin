"use client";

import { clockLabel } from "@/lib/vacancy-clock";
import { useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useDashboardVacancies } from "@/modules/admin/application/use-admin-dashboard";
import {
  VACANCY_OUTCOME_DEFINITIONS,
  formatCurrencyCents,
  formatInteger,
  shortDateTimeBrasilia,
} from "@/modules/admin/application/dashboard-presentation";
import type {
  AdminDashboardParams,
  VacancyListItem,
  VacancyOutcomeKey,
} from "@/modules/admin/infrastructure/dashboard-api";

const CANCELLER: Record<"SUPPORT" | "SYSTEM" | "COMPANY", string> = {
  SUPPORT: "o suporte",
  SYSTEM: "o sistema",
  COMPANY: "a empresa",
};

export function outcomeTitle(outcome: string): string {
  return VACANCY_OUTCOME_DEFINITIONS[outcome as VacancyOutcomeKey]?.title ?? outcome;
}

function VacancyRow({ v }: { v: VacancyListItem }) {
  const c = v.cancellation;
  return (
    <li className="py-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words text-sm font-medium text-[#1d1d1b]">
            {v.contractorName ?? "Contratante sem nome"}
          </p>
          <p className="break-words text-xs text-[#737373]">
            {v.title || v.serviceType || "Vaga"} · {shortDateTimeBrasilia(v.startTime)}
            {v.tzShiftMinutes ? <> ({clockLabel(v.tzShiftMinutes)})</> : null} ·{" "}
            {v.module === "HOME_SERVICES" ? "Casa" : "Empresa"}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-0.5">
          <span className="text-sm font-semibold tabular-nums text-[#1d1d1b]">
            {v.paidCents === null ? "Não pago" : formatCurrencyCents(v.paidCents)}
          </span>
          <span className="text-xs text-[#525252]">{outcomeTitle(v.outcome)}</span>
          {v.awaitingEvaluation && (
            <span className="text-xs text-[#737373]">A empresa ainda não avaliou</span>
          )}
          {v.module !== "HOME_SERVICES" && (
            <Link
              href={`/jobs?vaga=${encodeURIComponent(v.id)}`}
              className="text-xs font-medium text-[#1d1d1b] underline hover:text-[#eca826]"
            >
              Abrir
            </Link>
          )}
        </div>
      </div>
      {c && (
        <p className="mt-1.5 rounded-md bg-red-50 px-2 py-1.5 text-xs text-red-800 break-words">
          Cancelada por {CANCELLER[c.by]}
          {c.at ? ` em ${shortDateTimeBrasilia(c.at)}` : ""}. Motivo:{" "}
          {c.reason ?? "nenhum motivo foi registrado"}.
        </p>
      )}
    </li>
  );
}

/**
 * Lista das vagas atrás de um card do dashboard (pedido do Diego, 25/11/2026): empresa, cargo, data,
 * valor pago e situação; nas canceladas, quem cancelou, quando e o motivo. Pela data do serviço, 20
 * por página, com a altura limitada (`max-h-[55vh]`) para rolar dentro do diálogo. `note` é a frase
 * a mais que o card manda (ex.: "concluídas sobre válidas" só lista vagas cujo serviço já começou).
 */
export function VacancyListDialog({
  group,
  title,
  params,
  note,
  onClose,
}: {
  group: string;
  title: string;
  params: AdminDashboardParams;
  note?: string;
  onClose: () => void;
}) {
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, isFetching } = useDashboardVacancies(
    { ...params, group, page },
    true,
  );
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} className="max-w-2xl">
      <DialogContent>
        <DialogClose onClick={onClose} />
        <DialogHeader>
          <DialogTitle>
            {title} ({data ? formatInteger(data.total) : "…"})
          </DialogTitle>
          <DialogDescription>
            {data ? `${data.period.label}, pela data do serviço` : "Vagas do período"}
            {data && data.total > 0
              ? ` · pago pelas empresas: ${formatCurrencyCents(data.paidCentsTotal)}`
              : ""}
            {note && <span className="mt-1 block">{note}</span>}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[55vh] overflow-y-auto pr-1">
          {isLoading ? (
            <div className="flex h-24 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#eca826]" />
            </div>
          ) : isError || !data ? (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              Não foi possível carregar as vagas deste card. Feche e abra de novo.
            </p>
          ) : data.items.length === 0 ? (
            <p className="text-sm text-[#737373]">Nenhuma vaga neste card no período.</p>
          ) : (
            <ul className="divide-y divide-[#f0f0f0]">
              {data.items.map((v) => (
                <VacancyRow key={`${v.module}-${v.id}`} v={v} />
              ))}
            </ul>
          )}
          {data?.truncated && (
            <p className="mt-2 text-xs text-[#737373]">
              O período tem mais vagas do que a lista consegue ler; escolha um período menor.
            </p>
          )}
        </div>
        {data && pages > 1 && (
          <div className="mt-3 flex items-center justify-between gap-2 text-xs text-[#525252]">
            <button
              type="button"
              disabled={page <= 1 || isFetching}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="min-h-9 cursor-pointer rounded-md border border-[#e5e5e5] px-3 disabled:cursor-default disabled:opacity-50"
            >
              Anterior
            </button>
            <span>
              Página {formatInteger(page)} de {formatInteger(pages)}
            </span>
            <button
              type="button"
              disabled={page >= pages || isFetching}
              onClick={() => setPage((p) => Math.min(pages, p + 1))}
              className="min-h-9 cursor-pointer rounded-md border border-[#e5e5e5] px-3 disabled:cursor-default disabled:opacity-50"
            >
              Próxima
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
