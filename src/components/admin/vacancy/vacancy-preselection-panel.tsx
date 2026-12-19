"use client";

import { useMemo, type ReactNode } from "react";

import { useVacancySelectionRound } from "@/modules/admin/application/use-selection-round";
import { useVacancyShift } from "@/lib/vacancy-clock-context";
import { useVacancyReserves } from "@/modules/admin/application/use-vacancy-reserves";
import { isSelectionDisabled } from "@/modules/admin/application/selection-round-presentation";
import {
  montarPreSelecao,
  QUANDO_A_LISTA_ACABA,
  type LinhaPreSelecao,
  type SituacaoTom,
} from "@/modules/admin/application/preselection-rows";
import type { VacancyCandidacyItem } from "@/modules/admin/infrastructure/admin-api";
import { VacancyReservesSection } from "./vacancy-reserves-section";
import { VacancySelectionRoundSection } from "./vacancy-selection-round-section";

/**
 * Coluna da direita do detalhe da vaga: duas abas.
 *  - "Pré-seleção" (aberta por padrão): a lista da rodada de seleção, uma linha por pessoa, com a
 *    situação de cada uma; sem rodada (vaga em lote, criada em cima da hora ou chave desligada),
 *    a fila de candidatos do `/reserves`. Abaixo, a "Rodada de seleção" de sempre (cartão "A
 *    empresa vê", "Liberar a lista agora", prazos, erro com "Tentar de novo" e "Ficaram de fora").
 *  - "Histórico": o histórico de chamadas e trocas de suplentes, e o que mais for passado em
 *    `historico` (linha do tempo da vaga e histórico de preços), sem mudar o conteúdo.
 */
export type AbaDaVaga = "preselecao" | "historico";

const TOM_CLASSE: Record<SituacaoTom, string> = {
  bom: "border-emerald-200 bg-emerald-50 text-emerald-900",
  espera: "border-amber-200 bg-amber-50 text-amber-900",
  ruim: "border-red-200 bg-red-50 text-red-900",
  neutro: "border-[#e5e5e5] bg-[#f7f7f7] text-[#404040]",
};

function Linha({ linha }: { linha: LinhaPreSelecao }) {
  return (
    <li
      data-testid="linha-pre-selecao"
      className="flex flex-col gap-1.5 rounded-md border border-[#f0f0f0] p-2.5 text-xs sm:flex-row sm:items-start sm:justify-between sm:gap-3"
    >
      <div className="min-w-0">
        <p className="text-[11px] text-[#737373]">{`posição ${linha.posicao} de ${linha.total}`}</p>
        <p className="break-words text-sm font-semibold text-[#1d1d1b]">{linha.nome}</p>
        {linha.detalhes.length > 0 ? (
          <p className="break-words text-[#525252]">{linha.detalhes.join(" · ")}</p>
        ) : null}
      </div>
      <span
        data-testid="situacao-pre-selecao"
        className={`inline-flex w-fit max-w-full shrink-0 items-center break-words rounded-md border px-2 py-1 text-[11px] font-semibold sm:max-w-[45%] ${TOM_CLASSE[linha.tom]}`}
      >
        {linha.situacao}
      </span>
    </li>
  );
}

export function VacancyPreSelectionList({
  vacancyId,
  candidacies,
}: {
  vacancyId: string;
  candidacies?: VacancyCandidacyItem[];
}) {
  const rodada = useVacancySelectionRound(vacancyId);
  const reservas = useVacancyReserves(vacancyId);
  const shift = useVacancyShift();

  const lista = useMemo(
    () =>
      montarPreSelecao({
        rodada: rodada.data,
        reservas: reservas.data,
        candidacies,
        shift,
      }),
    [rodada.data, reservas.data, candidacies, shift],
  );

  // Carregando: esqueleto (a fila não pisca antes de saber se existe rodada).
  if (rodada.isLoading || (reservas.isLoading && !rodada.data)) {
    return (
      <div aria-busy="true" data-testid="pre-selecao-carregando" className="space-y-2">
        <div className="h-14 animate-pulse rounded bg-[#f0f0f0]" />
        <div className="h-14 animate-pulse rounded bg-[#f0f0f0]" />
        <div className="h-14 animate-pulse rounded bg-[#f0f0f0]" />
      </div>
    );
  }

  // Erro que não é "sem rodada" (404): a aba é sempre visível, então diz e deixa tentar de novo.
  if (rodada.isError && !isSelectionDisabled(rodada.error)) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-[#737373]">
        <p>Não foi possível carregar a pré-seleção.</p>
        <button
          type="button"
          disabled={rodada.isFetching}
          onClick={() => void rodada.refetch()}
          className="inline-flex min-h-11 items-center rounded-md border border-[#e5e5e5] bg-white px-3 font-medium text-[#1d1d1b] hover:bg-[#f0f0f0] disabled:opacity-60 sm:min-h-9"
        >
          {rodada.isFetching ? "Carregando…" : "Tentar de novo"}
        </button>
      </div>
    );
  }

  // Sem o `/reserves` a fila não existe: diz que não carregou em vez de "não há candidatos".
  const filaSemDados = lista.modo === "fila" && reservas.isError;

  const titulo =
    lista.modo === "rodada"
      ? "Pré-seleção desta vaga (rodada de seleção)"
      : "Fila de candidatos (sem rodada de seleção nesta vaga)";

  return (
    <section aria-labelledby={`pre-selecao-titulo-${vacancyId}`} className="space-y-2">
      <h3
        id={`pre-selecao-titulo-${vacancyId}`}
        className="text-xs font-semibold uppercase tracking-wide text-[#737373]"
      >
        {titulo}
      </h3>
      {filaSemDados ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-[#737373]">
          <p>Não foi possível carregar a fila de candidatos.</p>
          <button
            type="button"
            disabled={reservas.isFetching}
            onClick={() => void reservas.refetch()}
            className="inline-flex min-h-11 items-center rounded-md border border-[#e5e5e5] bg-white px-3 font-medium text-[#1d1d1b] hover:bg-[#f0f0f0] disabled:opacity-60 sm:min-h-9"
          >
            {reservas.isFetching ? "Carregando…" : "Tentar de novo"}
          </button>
        </div>
      ) : lista.linhas.length === 0 ? (
        <p className="text-xs text-[#737373]">
          {lista.modo === "rodada" || rodada.data?.round
            ? "Ninguém foi perguntado nesta rodada."
            : "Não há candidatos na fila agora."}
        </p>
      ) : (
        <ol className="space-y-2" aria-label={titulo}>
          {lista.linhas.map((linha) => (
            <Linha key={linha.candidacyId} linha={linha} />
          ))}
        </ol>
      )}
      <p data-testid="fim-da-lista" className="rounded-md bg-[#f7f7f7] p-2.5 text-xs text-[#525252]">
        {QUANDO_A_LISTA_ACABA}
      </p>
    </section>
  );
}

const ABAS: Array<{ id: AbaDaVaga; titulo: string }> = [
  { id: "preselecao", titulo: "Pré-seleção" },
  { id: "historico", titulo: "Histórico" },
];

export function VacancyPreSelectionTabs({
  vacancyId,
  candidacies,
  aba,
  onAbaChange,
  historico,
}: {
  vacancyId: string;
  candidacies?: VacancyCandidacyItem[];
  aba: AbaDaVaga;
  onAbaChange: (aba: AbaDaVaga) => void;
  /** O que mais é histórico no modal (linha do tempo da vaga, histórico de preços). */
  historico?: ReactNode;
}) {
  return (
    <div id={`abas-da-vaga-${vacancyId}`} data-testid="abas-da-vaga" className="space-y-3">
      <div role="tablist" aria-label="Pré-seleção e histórico da vaga" className="grid grid-cols-2 gap-1 rounded-lg bg-[#f7f7f7] p-1">
        {ABAS.map((a) => {
          const ativa = aba === a.id;
          return (
            <button
              key={a.id}
              type="button"
              role="tab"
              id={`aba-${a.id}-${vacancyId}`}
              aria-selected={ativa}
              aria-controls={`painel-${a.id}-${vacancyId}`}
              tabIndex={ativa ? 0 : -1}
              onClick={() => onAbaChange(a.id)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                  onAbaChange(a.id === "preselecao" ? "historico" : "preselecao");
                }
              }}
              className={`min-h-11 rounded-md px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#eca826] sm:min-h-9 ${
                ativa ? "bg-white text-[#1d1d1b] shadow-sm" : "text-[#737373] hover:text-[#1d1d1b]"
              }`}
            >
              {a.titulo}
            </button>
          );
        })}
      </div>

      {aba === "preselecao" ? (
        <div
          role="tabpanel"
          id={`painel-preselecao-${vacancyId}`}
          aria-labelledby={`aba-preselecao-${vacancyId}`}
          className="space-y-3"
        >
          <VacancyPreSelectionList vacancyId={vacancyId} candidacies={candidacies} />
          <VacancySelectionRoundSection key={`selecao-${vacancyId}`} vacancyId={vacancyId} />
        </div>
      ) : (
        <div
          role="tabpanel"
          id={`painel-historico-${vacancyId}`}
          aria-labelledby={`aba-historico-${vacancyId}`}
          className="space-y-3"
        >
          <VacancyReservesSection key={`historico-${vacancyId}`} vacancyId={vacancyId} candidacies={candidacies} mode="history" />
          {historico}
        </div>
      )}
    </div>
  );
}
