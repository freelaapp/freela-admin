"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { focusManager } from "@tanstack/react-query";
import { AlertTriangle, ExternalLink, Lock } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  GROUP_LABELS,
  STAGE_STATE_LABELS,
  momentLabel,
  stageModeOf,
} from "@/modules/admin/application/cases-presentation";
import type { CaseSignal, CaseStageView } from "@/modules/admin/infrastructure/cases-api";
import { cn } from "@/lib/utils";

import { FOCUS, TOUCH } from "../../_components/case-states";

export interface CaseStageProps {
  stage: CaseStageView;
  isCurrent: boolean;
  /** Há decisão sendo aplicada: nenhum atalho para decidir em outra tela. */
  deciding: boolean;
  /** A decisão: formulário, opções travadas, última decisão e reabrir. */
  children?: React.ReactNode;
}

/** A pessoa clicou no link e voltou para esta aba. */
function useCameBack(clicked: boolean): boolean {
  const [back, setBack] = useState(false);
  useEffect(() => {
    if (!clicked) return;
    return focusManager.subscribe((focused) => {
      if (focused) setBack(true);
    });
  }, [clicked]);
  return back;
}

/** Nestas não se decide na outra tela: vai-se lá conferir. */
const TO_CHECK = ["EFFECT_CHECK", "REFUND_PENDING"];

/** "Decidir em …" ou "Ver no …", com o aviso antes quando lá a resposta atinge outra pessoa. */
export function TodayLink({ signal, onOpen }: { signal: CaseSignal; onOpen: () => void }) {
  const today = signal.today;
  if (!today) {
    return (
      <p>
        Esta parte ainda não tem tela. Ligue, anote o que descobriu e avise quem cuida do assunto.
      </p>
    );
  }
  // Sem o campo, não dá para saber se é seguro decidir lá: sem link.
  if (today.warning === undefined) {
    return <p>Confira na vaga quem está trabalhando antes de decidir.</p>;
  }
  const warningId = `aviso-${signal.id}`;
  return (
    <div className="space-y-2">
      {today.warning && (
        <p id={warningId} className="flex gap-2 rounded-lg bg-[#fffbeb] p-3 text-[#1d1d1b]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {today.warning}
        </p>
      )}
      <Button
        asChild
        variant={today.warning ? "outline" : "secondary"}
        className={cn("h-auto whitespace-normal py-2 text-left", TOUCH)}
      >
        <Link
          href={today.path}
          target="_blank"
          rel="noopener"
          aria-describedby={today.warning ? warningId : undefined}
          onClick={onOpen}
        >
          {TO_CHECK.includes(signal.source) ? "Ver no" : "Decidir em"} {today.label}
          <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="sr-only"> (abre em outra aba)</span>
        </Link>
      </Button>
    </div>
  );
}

const PRESENCE_ANSWER = /^(ATTENDED|NO_SHOW|NOT_ARRIVED_)/;
/** Estas duas pendências perguntam o mesmo ("o freelancer foi?"), mesmo com a resposta presa a uma. */
const SAME_QUESTION = ["QUEUE_PRESENCE", "ATTENDANCE_FLOW"];

const signalLine = (s: CaseSignal) => `${s.label} · ${momentLabel(s.openedAt, new Date())}`;

/** A ocorrência e a contestação da mesma falta têm o mesmo código: responder uma é responder as duas. */
const FAULT = ["OCCURRENCE", "PENALTY_CONTEST"];

/** Uma parte do caso: as pendências, o próximo passo e onde decidir. */
export function CaseStage({ stage, isCurrent, deciding, children }: CaseStageProps) {
  const mode = stageModeOf(stage);
  const open = stage.signals.filter((s) => s.state === "OPEN");
  const [clicked, setClicked] = useState<string | null>(null);
  const back = useCameBack(clicked !== null);
  const headingId = `etapa-${stage.stage}`;
  // A pendência que nenhuma resposta daqui resolve continua com o link da tela de hoje.
  // Sem formulário, nenhuma resposta cobre pendência nenhuma: o link de hoje fica.
  const answers =
    mode === "today"
      ? []
      : stage.choices.filter((c) => c.choice !== "REOPEN" && c.choice !== "UNDO_PENALTY");
  // A resposta de falta de gente vem presa ao alarme mais antigo, mas fecha todos os da vaga.
  // Só com o formulário: travada, o link de cada alarme é o caminho até a Fila.
  const staffing = mode === "decide" && answers.some((c) => c.choice.startsWith("STAFFING_"));
  const presence = answers.some((c) => PRESENCE_ANSWER.test(c.choice));
  const direct = open.filter(
    (s) =>
      answers.some((c) => (c.signalId ? c.signalId === s.id : open.length === 1)) ||
      (presence && SAME_QUESTION.includes(s.source)) ||
      (staffing && s.source === "QUEUE_STAFFING"),
  );
  const faults = new Set(direct.filter((s) => FAULT.includes(s.source)).map((s) => s.sourceId));
  const covered = new Set(
    open
      .filter((s) => direct.includes(s) || (FAULT.includes(s.source) && faults.has(s.sourceId)))
      .map((s) => s.id),
  );
  // Travada e sem saída para alguma resposta: nenhum atalho, que ele furaria a trava.
  const sealed = mode === "locked" && answers.some((c) => !c.disabledPath);
  const byLink =
    !deciding && !sealed && (mode === "today" || mode === "locked" || mode === "decide");

  return (
    <section
      aria-labelledby={headingId}
      aria-current={isCurrent ? "step" : undefined}
      className="space-y-3 border-t border-[#e5e5e5] p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={headingId} tabIndex={-1} className={`rounded text-base font-semibold ${FOCUS}`}>
          {GROUP_LABELS[stage.stage]}
        </h2>
        <span className="text-[#525252]">{STAGE_STATE_LABELS[stage.state]}</span>
      </div>

      {mode === "done" ? (
        <>
          <p>{[...stage.signals].reverse().find((s) => s.outcomeLabel)?.outcomeLabel}</p>
          <details>
            <summary className="min-h-11 cursor-pointer py-3 font-medium lg:min-h-0 lg:py-0">
              Ver detalhes
            </summary>
            <ul className="space-y-1 pt-2 text-[#525252]">
              {stage.signals.map((s) => (
                <li key={s.id}>
                  {signalLine(s)}
                  {s.outcomeLabel && ` · ${s.outcomeLabel}`}
                </li>
              ))}
            </ul>
          </details>
        </>
      ) : (
        <>
          {stage.nextStep && <p className="font-medium">Próximo passo: {stage.nextStep}</p>}
          {stage.stage === "STAFFING" && stage.state === "WATCHING" && (
            <p>
              O sistema está procurando alguém. O caso volta para você se faltar pouco para começar e
              a vaga continuar vazia.
            </p>
          )}
          {mode === "nothing" && <p>Nada para decidir nesta parte agora.</p>}
          <ul className="space-y-3">
            {open.map((s) => (
              <li key={s.id} className="space-y-2">
                <p>{signalLine(s)}</p>
                {/* O que se confere em outra tela leva o link mesmo com a resposta aqui embaixo. */}
                {byLink && (!covered.has(s.id) || (TO_CHECK.includes(s.source) && s.today)) && (
                  <TodayLink
                    signal={s}
                    onOpen={() => !TO_CHECK.includes(s.source) && setClicked(s.id)}
                  />
                )}
              </li>
            ))}
          </ul>
          {byLink &&
            open.some(
              (s) =>
                !covered.has(s.id) &&
                !TO_CHECK.includes(s.source) &&
                s.today &&
                s.today.warning !== undefined,
            ) && (
            <p className="text-[#525252]">
              Abre em outra aba. Depois de decidir lá, este caso se atualiza aqui em cerca de 2
              minutos.
            </p>
          )}
          <p role="status">
            {back && open.some((s) => s.id === clicked)
              ? "Se você já decidiu, espere um pouco. O sistema confere de minuto em minuto."
              : ""}
          </p>
          {mode === "forbidden" && (
            <div className="flex gap-2">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p>{stage.blockedReason}</p>
                {/* Em Dinheiro a frase da API já diz isto. */}
                {!stage.blockedReason?.includes("Você pode") && (
                  <p>Você pode ligar, anotar e pegar o caso.</p>
                )}
              </div>
            </div>
          )}
        </>
      )}
      {children}
    </section>
  );
}
