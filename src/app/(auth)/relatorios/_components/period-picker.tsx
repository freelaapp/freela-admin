"use client";

import { CLIENT_REPORT_PERIODS, type ClientReportPeriodId } from "@/modules/admin/infrastructure/client-report-api";

/** "YYYY-MM-DD" de hoje em Brasília. */
const todayInBrasilia = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

const DATE_INPUT =
  "h-11 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-sm text-[#1d1d1b] focus:outline-none focus:ring-2 focus:ring-[#eca826]/40 sm:h-10";

interface PeriodPickerProps {
  period: ClientReportPeriodId;
  from: string;
  to: string;
  onPeriod: (period: ClientReportPeriodId) => void;
  onFrom: (from: string) => void;
  onTo: (to: string) => void;
  /** Espaço acima; no relatório do cliente os botões vêm depois do campo "Cliente". */
  className?: string;
}

/** Botões de período e, no personalizado, as duas datas. Os mesmos nos relatórios do cliente e do ranking. */
export function PeriodPicker({ period, from, to, onPeriod, onFrom, onTo, className = "mt-4" }: PeriodPickerProps) {
  return (
    <>
      <fieldset className={className}>
        <legend className="mb-1 text-xs font-medium text-[#737373]">Período</legend>
        <div className="flex flex-wrap gap-2">
          {CLIENT_REPORT_PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={period === p.id}
              onClick={() => onPeriod(p.id)}
              className={
                period === p.id
                  ? "h-11 cursor-pointer rounded-lg border border-[#eca826] bg-[#eca826] px-3 text-sm font-semibold text-[#1d1d1b] sm:h-9"
                  : "h-11 cursor-pointer rounded-lg border border-[#e5e5e5] bg-white px-3 text-sm text-[#424242] transition-colors hover:bg-[#f7f7f7] sm:h-9"
              }
            >
              {p.label}
            </button>
          ))}
        </div>
      </fieldset>
      {period === "custom" ? (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:max-w-md sm:grid-cols-2">
          <label className="text-xs font-medium text-[#737373]">
            Data inicial
            <input
              type="date"
              value={from}
              max={to || todayInBrasilia()}
              onChange={(e) => onFrom(e.target.value)}
              className={`mt-1 ${DATE_INPUT}`}
            />
          </label>
          <label className="text-xs font-medium text-[#737373]">
            Data final
            <input
              type="date"
              value={to}
              min={from || undefined}
              max={todayInBrasilia()}
              onChange={(e) => onTo(e.target.value)}
              className={`mt-1 ${DATE_INPUT}`}
            />
          </label>
        </div>
      ) : null}
    </>
  );
}
