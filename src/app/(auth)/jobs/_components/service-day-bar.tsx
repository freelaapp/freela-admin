"use client";

import { formatVacancyDate } from "@/lib/date.utils";
import { ATALHOS_DE_DIA, diaDoFiltro } from "./service-day-filter";

const BOTAO = "h-8 cursor-pointer rounded-md px-3 text-sm transition-colors";
const LIGADO = `${BOTAO} bg-[#eca826] font-semibold text-[#1d1d1b]`;
const DESLIGADO = `${BOTAO} text-[#737373] hover:bg-[#f7f7f7]`;

/** Ontem · Hoje · Amanhã · um dia qualquer. Vale no painel e na tabela. */
export function ServiceDayBar({
  filtro,
  onChange,
  rotuloSemFiltro,
  total,
}: {
  filtro: string;
  onChange: (filtro: string) => void;
  /** Sem filtro, o painel mostra de hoje em diante e a tabela mostra o período escolhido nela. */
  rotuloSemFiltro: string;
  /** Vagas no dia escolhido (todas as etapas). `null` = ainda carregando. */
  total: number | null;
}) {
  const dia = diaDoFiltro(filtro);
  return (
    <div
      role="group"
      aria-label="Filtrar pela data do serviço"
      className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-[#e5e5e5] bg-white px-3 py-2"
    >
      <label htmlFor="data-filter" className="text-xs font-medium text-[#737373]">
        Data do serviço:
      </label>
      <div className="inline-flex flex-wrap rounded-lg border border-[#e5e5e5] p-0.5">
        <button
          type="button"
          aria-pressed={!filtro}
          onClick={() => onChange("")}
          className={!filtro ? LIGADO : DESLIGADO}
        >
          {rotuloSemFiltro}
        </button>
        {ATALHOS_DE_DIA.map((a) => (
          <button
            key={a.id}
            type="button"
            aria-pressed={filtro === a.id}
            onClick={() => onChange(a.id)}
            className={filtro === a.id ? LIGADO : DESLIGADO}
          >
            {a.label}
          </button>
        ))}
      </div>
      <input
        id="data-filter"
        type="date"
        value={dia}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 rounded-lg border border-[#e5e5e5] bg-white px-3 text-sm text-[#1d1d1b] focus:outline-none focus:ring-2 focus:ring-[#eca826]/30"
      />
      {dia ? (
        <span className="text-xs text-[#737373]">
          {total === null
            ? "Carregando as vagas do dia…"
            : `${total} ${total === 1 ? "vaga" : "vagas"} em ${formatVacancyDate(dia)}`}
        </span>
      ) : null}
    </div>
  );
}
