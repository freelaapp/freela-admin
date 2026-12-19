"use client";

import { useState } from "react";
import { ChevronRight, ListChecks } from "lucide-react";

import { useVacancySelectionRound } from "@/modules/admin/application/use-selection-round";
import {
  canReleaseList,
  companyViewCard,
  deadlinesLine,
  rankingOrderLine,
  reasonLabel,
  scoreLabel,
  selectionLoadErrorVisible,
  situationLabel,
  stageLine,
  viaLabel,
} from "@/modules/admin/application/selection-round-presentation";
import {
  releasedLine,
  rotationColumnLabel,
  rotationOutLine,
} from "@/modules/admin/application/rotation-presentation";
import { useVacancyClock } from "@/lib/vacancy-clock-context";
import { Button } from "@/components/ui/button";
import { ReleaseListDialog } from "./release-list-dialog";
import { RotationBadgeLine } from "./rotation-badge";

/**
 * "Rodada de seleção" no modal da vaga (fluxo v2, fatia E, piloto; designer, lote 2 §5.6). Só
 * leitura: quem foi perguntado, por que está naquela posição, a situação de cada um, os prazos e
 * quantas vezes a empresa pediu outros nomes. Carregando: nada (revisão de 04/11, E7: o modal
 * piscava antes do 404 da chave desligada). Sem a rodada na API (qualquer 404: chave desligada,
 * empresa fora do piloto, API de antes), a seção não aparece. Outro erro: "Não foi possível
 * carregar a rodada de seleção." com "Tentar de novo", só com uma rodada já carregada no modal (lote
 * 3, item 14; revisão D1: um 502 no deploy não abre a caixa em todo modal de vaga).
 */
/** Célula: bloco rotulado no celular (cartão), célula de tabela de `sm` para cima. */
const CELL_BASE =
  "block py-0.5 before:mr-1 before:font-normal before:text-[#a3a3a3] before:content-[attr(data-label)_':'] sm:table-cell sm:py-1.5 sm:before:content-none";
const CELL = `${CELL_BASE} sm:pr-2`;
const CELL_LAST = CELL_BASE;

export function VacancySelectionRoundSection({ vacancyId }: { vacancyId: string }) {
  const clock = useVacancyClock();
  const { data, error, isError, isFetching, refetch } = useVacancySelectionRound(vacancyId);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const company = companyViewCard(data?.companyView, new Date(), data?.round, clock.shift);
  const showScore = (data?.people ?? []).some((person) => typeof person.rankScore === "number");
  const loadError =
    isError && selectionLoadErrorVisible({ roundLoaded: Boolean(data?.round), error }) ? (
      <div className="flex flex-wrap items-center gap-2 text-xs text-[#737373]">
        <p role="alert">Não foi possível carregar a rodada de seleção.</p>
        <button
          type="button"
          disabled={isFetching}
          onClick={() => void refetch()}
          className="rounded-md border border-[#e5e5e5] bg-white px-2.5 py-1 font-medium text-[#1d1d1b] hover:bg-[#f0f0f0] disabled:opacity-60"
        >
          {isFetching ? "Carregando…" : "Tentar de novo"}
        </button>
      </div>
    ) : null;

  if (!data) return null;

  const perguntadas = data.people.length;
  const resumo = data.round
    ? [
        `${perguntadas} ${perguntadas === 1 ? "pessoa perguntada" : "pessoas perguntadas"}`,
        stageLine(data.round),
      ].join(" · ")
    : company
      ? "ainda sem rodada"
      : "sem rodada nesta vaga";

  return (
    <section aria-labelledby={`selecao-titulo-${vacancyId}`} className="rounded-lg border border-[#e5e5e5]">
      {/* Fechada por padrão (desenho de 07/12): a história da seleção não disputa lugar com quem
          está na vaga agora. O resumo já diz quantas pessoas foram perguntadas e em que pé está. */}
      {/* O que pede ação (erro com "Tentar de novo" e "Liberar a lista agora") fica FORA do
          `<details>` fechado: nada que o suporte precise tocar some atrás do resumo. */}
      {(loadError || company) && <div className="space-y-3 p-3 pb-0">
      {loadError}

      {company && (
        <div
          data-testid="company-view"
          className="space-y-2 rounded-md bg-[#f7f7f7] p-3 text-xs"
        >
          <p className="font-medium text-[#1d1d1b]">{company.headline}</p>
          {company.rows.length > 0 && (
            <dl className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
              {company.rows.map((row) => (
                <div key={row.label}>
                  <dt className="text-[#737373]">{row.label}</dt>
                  <dd className="break-words text-[#1d1d1b]">{row.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {canReleaseList(data?.companyView) && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setReleaseOpen(true)}
              className="min-h-11 w-full border-[#eca826]/40 text-[#c97b0e] hover:bg-[#eca826]/10 sm:w-auto"
            >
              Liberar a lista agora
            </Button>
          )}
        </div>
      )}
      <ReleaseListDialog
        vacancyId={vacancyId}
        open={releaseOpen}
        onClose={() => setReleaseOpen(false)}
      />

      </div>}
      <details data-testid="rodada-de-selecao" className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-start gap-2 px-3 py-2 text-xs [&::-webkit-details-marker]:hidden">
          <ChevronRight
            className="mt-0.5 h-4 w-4 shrink-0 transition-transform group-open:rotate-90"
            aria-hidden
          />
          <span className="min-w-0 break-words">
            <span
              id={`selecao-titulo-${vacancyId}`}
              className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wide text-[#737373]"
            >
              <ListChecks className="h-3.5 w-3.5" aria-hidden />
              Rodada de seleção
            </span>
            <span className="text-[#525252]"> · {resumo}</span>
          </span>
        </summary>
        <div className="space-y-3 p-3 pt-0">
      {data && !data.round && (
        <p className="text-xs text-[#737373]">
          {company ? "Ainda sem rodada de seleção." : "Esta vaga não teve rodada de seleção."}
        </p>
      )}

      {data?.round && (
        <>
          <div className="space-y-0.5 text-xs">
            <p className="font-medium text-[#1d1d1b]">{stageLine(data.round)}</p>
            <p className="text-[#737373]">{deadlinesLine(data.round, clock.shift)}</p>
            {rankingOrderLine(data.round) && (
              <p className="text-[#737373]">{rankingOrderLine(data.round)}</p>
            )}
          </div>

          {data.people.length === 0 ? (
            <p className="text-xs text-[#737373]">Ninguém foi perguntado nesta rodada.</p>
          ) : (
            <div className="sm:overflow-x-auto">
              {/* Abaixo de `sm` cada linha vira um cartão (1 coluna), sem rolagem lateral. */}
              <table className="w-full text-left text-xs sm:min-w-[560px]">
                <thead className="hidden text-[#737373] sm:table-header-group">
                  <tr>
                    <th scope="col" className="py-1 pr-2 font-medium">Posição</th>
                    <th scope="col" className="py-1 pr-2 font-medium">Pessoa</th>
                    {showScore && <th scope="col" className="py-1 pr-2 font-medium">Nota</th>}
                    <th scope="col" className="py-1 pr-2 font-medium">Por que está aqui</th>
                    <th scope="col" className="py-1 pr-2 font-medium">Situação</th>
                    <th scope="col" className="py-1 pr-2 font-medium">Perguntado às</th>
                    <th scope="col" className="py-1 font-medium">Respondeu às</th>
                  </tr>
                </thead>
                <tbody className="block sm:table-row-group">
                  {data.people.map((person) => (
                    <tr
                      key={person.candidacyId}
                      className="mb-2 block rounded-md border border-[#f0f0f0] p-2 align-top sm:mb-0 sm:table-row sm:rounded-none sm:border-0 sm:border-t sm:p-0"
                    >
                      <td className={`${CELL} font-semibold text-[#1d1d1b]`} data-label="Posição">{person.position}</td>
                      <td className={`${CELL} text-[#1d1d1b]`} data-label="Pessoa">
                        {person.name}
                        {person.rotation && rotationColumnLabel(person.rotation) && (
                          <span
                            data-testid="rotation-column"
                            className={`block text-[11px] ${
                              person.rotation.level === "OK" ? "text-[#737373]" : "text-amber-800"
                            }`}
                          >
                            {rotationColumnLabel(person.rotation)}
                          </span>
                        )}
                        <RotationBadgeLine rotation={person.rotation} />
                      </td>
                      {showScore && (
                        <td className={`${CELL} text-[#1d1d1b]`} data-label="Nota">{scoreLabel(person.rankScore)}</td>
                      )}
                      <td className={`${CELL} text-[#737373]`} data-label="Por que está aqui">{reasonLabel(person)}</td>
                      <td className={`${CELL} font-medium text-[#1d1d1b]`} data-label="Situação">
                        {situationLabel(person)}
                      </td>
                      <td className={`${CELL} text-[#737373]`} data-label="Perguntado às">
                        {clock.dateTime(person.askedAt)}
                      </td>
                      <td className={`${CELL_LAST} text-[#737373]`} data-label="Respondeu às">
                        {person.answeredAt
                          ? `${clock.dateTime(person.answeredAt)} ${viaLabel(person.answeredVia) ?? ""}`.trim()
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {data.rotationOut && data.rotationOut.length > 0 && (
        <div data-testid="rotation-out" className="space-y-1 rounded-md bg-[#f7f7f7] p-3 text-xs">
          <p className="font-medium text-[#1d1d1b]">
            {data.people.some((p) => p.rotation?.mode === "SHADOW") ? "Teriam ficado de fora" : "Ficaram de fora"} (
            {data.rotationOut.length})
          </p>
          <ul className="space-y-1 text-[#1d1d1b]">
            {data.rotationOut.map((out, index) => (
              <li key={`${out.name}-${index}`}>
                <p>{rotationOutLine(out)}</p>
                {out.release && (
                  <p className="text-[#737373]">
                    {releasedLine({
                      extraShifts: 0,
                      validUntil: out.release.validUntil,
                      byName: out.release.byName,
                      reason: out.release.reason,
                    })}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
        </div>
      </details>
    </section>
  );
}
