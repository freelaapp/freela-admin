"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ExternalLink, Lock } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  legendOf,
  momentLabel,
  stageModeOf,
  todayOf,
} from "@/modules/admin/application/cases-presentation";
import {
  staleReason,
  useCaseDecision,
  type CaseDecision,
} from "@/modules/admin/application/use-case-decision";
import type {
  CaseChoiceView,
  CaseSignal,
  CaseStageView,
} from "@/modules/admin/infrastructure/cases-api";
import { cn } from "@/lib/utils";

import { DecisionProblem, FOCUS, LINK_BUTTON, TOUCH } from "../../_components/case-states";
import { TodayLink } from "./case-stage";
import { EffectList } from "./effect-list";
import { NoteField } from "./note-field";
import { ReopenForm } from "./reopen-form";

export interface DecisionPanelProps {
  caseId: string;
  version: number;
  stage: CaseStageView;
  /** Há decisão sendo aplicada: o aviso fica no alto da página. */
  pending: boolean;
  nextHref: string | null;
  listHref: string;
  onDecided: () => void;
}

const MIN = 10;
/** O texto do "Não chegou" vai para a Fila, que aceita menos. */
const maxOf = (choice: string) => (choice.startsWith("NOT_ARRIVED_") ? 500 : 1000);
const RED = ["NO_SHOW", "NOT_ARRIVED_CONFIRMED", "SUSPEND"];
const SIDE_SHORTCUTS = ["Falei com a empresa", "Falei com o freelancer", "Ninguém atendeu"];
const CHECKS = ["EFFECT_REVIEWED", "TEAM_DONE"];

const keyOf = (o: { choice: string; signalId: string | null }) => `${o.choice}:${o.signalId}`;

/** Uma etapa: decidir, ver por que está travada, a última decisão e reabrir. */
export function DecisionPanel(props: DecisionPanelProps) {
  const { caseId, version, stage, nextHref, listHref, onDecided } = props;
  const decision = useCaseDecision({ caseId, stage: stage.stage, version, onDecided });
  const done = decision.model.state.kind === "done" ? decision.model.state : null;
  const reopen = stage.choices.find((c) => c.choice === "REOPEN") ?? null;

  return (
    <>
      {done ? (
        <Done decision={decision} nextHref={nextHref} listHref={listHref} />
      ) : (
        <>
          {stage.canDecide && <Answers {...props} decision={decision} />}
          {stage.lastDecision && <LastDecision last={stage.lastDecision} />}
        </>
      )}
      <ReopenForm
        caseId={caseId}
        version={version}
        stage={stage.stage}
        option={reopen}
        nextHref={nextHref}
        listHref={listHref}
      />
    </>
  );
}

function LastDecision({ last }: { last: NonNullable<CaseStageView["lastDecision"]> }) {
  return (
    <div className="space-y-1 text-[#525252]">
      <p>{`Última decisão: ${last.choiceLabel}, por ${last.adminName}, ${momentLabel(last.at, new Date())}`}</p>
      {last.note && <p>&ldquo;{last.note}&rdquo;</p>}
      <EffectList effects={last.effects} />
    </div>
  );
}

/** Depois do clique. Fica até a pessoa sair, mesmo que a releitura feche a etapa. */
function Done(props: { decision: CaseDecision; nextHref: string | null; listHref: string }) {
  const { decision, nextHref, listHref } = props;
  const state = decision.model.state;
  const outcome = state.kind === "done" ? state.outcome : null;
  const title = useRef<HTMLHeadingElement>(null);
  const next = useRef<HTMLAnchorElement>(null);
  const confirmed = outcome?.result === "CONFIRMED";
  useEffect(() => {
    // Com efeito pela metade a pessoa precisa ler antes de seguir.
    (confirmed ? next.current : title.current)?.focus();
  }, [confirmed]);
  const heading = !outcome ? "Enviado" : confirmed ? "Pronto" : "Ficou faltando uma parte";

  return (
    <div className="space-y-3 rounded-lg bg-[#f7f7f7] p-3">
      <div role="status" className="space-y-2">
        <h3 ref={title} tabIndex={-1} className="text-base font-semibold focus:outline-none">
          {heading}
        </h3>
        {!outcome && (
          <p>
            A decisão foi enviada, mas não conseguimos ler a resposta. Confira o caso antes de fazer
            qualquer outra coisa.
          </p>
        )}
        {outcome && (!confirmed || outcome.effects.length === 0) && <p>{outcome.message}</p>}
        {outcome && <EffectList effects={outcome.effects} />}
        {outcome?.replayed && <p>Esta decisão já tinha sido registrada. Nada foi repetido.</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="secondary" className={TOUCH}>
          <Link ref={next} href={nextHref ?? listHref}>
            {nextHref ? "Próximo caso" : "Voltar para a lista"}
          </Link>
        </Button>
        <Button variant="outline" className={TOUCH} onClick={decision.reset}>
          Ver este caso
        </Button>
      </div>
    </div>
  );
}

/** O formulário, as opções travadas, ou só o que a pessoa já tinha escrito. */
function Answers(props: DecisionPanelProps & { decision: CaseDecision }) {
  const { caseId, version, stage, pending, nextHref, listHref, decision } = props;
  const { model } = decision;
  const { state, picked, note } = model;
  const options = stage.choices.filter((c) => c.choice !== "REOPEN" && c.choice !== "UNDO_PENALTY");
  const mode = stageModeOf(stage);
  const inFlight = state.kind === "sending" || state.kind === "unknown";
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  if (pending && !inFlight) return null;
  if (state.kind === "applying") {
    return (
      <p role="status">
        Uma decisão deste caso está sendo aplicada agora. Esta tela se atualiza sozinha.
      </p>
    );
  }

  const option = picked ? options.find((o) => keyOf(o) === keyOf(picked)) : undefined;
  const stale = staleReason(model, version, options);
  const problem = state.kind === "editing" || state.kind === "unknown" ? state.problem : null;
  const form = mode === "decide" || (inFlight && !!picked);
  const needsNote = option?.needsNote ?? false;
  const showNote = needsNote || !!note;

  const submit = () => {
    if (!option?.enabled || stale) return;
    if (option.needsNote) {
      const length = note.trim().length;
      const max = maxOf(option.choice);
      if (length < MIN || length > max) {
        setError(
          length < MIN
            ? `Escreva o que você conferiu, com pelo menos ${MIN} letras.`
            : `Aqui o texto vai até ${max} letras. Encurte.`,
        );
        field.current?.focus();
        return;
      }
    }
    decision.submit(option);
  };
  /** "Ver como ficou": o foco vai para o título da etapa, no alto do que mudou. */
  const accept = async () => {
    await decision.accept();
    document.getElementById(`etapa-${stage.stage}`)?.focus();
  };
  const shown =
    problem && problem.field !== "note"
      ? problem
      : stale
        ? {
            code: null,
            text: stale,
            actions: ["reload" as const],
            decisionId: "keep" as const,
            unknown: false,
            field: null,
            ownerName: null,
          }
        : null;

  const noteField = showNote && (
    <NoteField
      ref={field}
      id={`motivo-${stage.stage}`}
      label="O que você conferiu?"
      hint="Pelo menos 10 letras. Fica no histórico, com o seu nome."
      value={note}
      min={MIN}
      max={maxOf(picked?.choice ?? "")}
      shortcuts={picked && !CHECKS.includes(picked.choice) ? SIDE_SHORTCUTS : []}
      error={problem?.field === "note" ? problem.text : error}
      disabled={!form || inFlight}
      onChange={(value) => {
        setError(null);
        decision.write(value);
      }}
    />
  );
  const alert = shown && (
    <DecisionProblem
      problem={shown}
      onRetry={state.kind === "unknown" ? decision.retry : submit}
      onReload={() => void accept()}
      nextHref={nextHref}
      listHref={listHref}
    />
  );

  if (!form) {
    return (
      <>
        {mode === "locked" && <Locked options={options} signals={stage.signals} />}
        {noteField}
        {alert}
      </>
    );
  }

  const groups = [...new Set(options.map((o) => o.signalId))].map((signalId) =>
    options.filter((o) => o.signalId === signalId),
  );
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {groups.map((group) => (
        <fieldset key={String(group[0].signalId)} className="space-y-2">
          <legend className="mb-2 font-semibold">{legendOf(group)}</legend>
          {groups.length > 1 && (
            <p className="text-[#525252]">
              {stage.signals.find((s) => s.id === group[0].signalId)?.label}
            </p>
          )}
          {group.map((o) => (
            <Option
              key={keyOf(o)}
              id={`opcao-${caseId}-${keyOf(o)}`}
              name={`resposta-${stage.stage}`}
              option={o}
              signals={stage.signals}
              checked={!!picked && keyOf(picked) === keyOf(o)}
              disabled={!o.enabled || inFlight || !!stale}
              onPick={() => {
                setError(null);
                decision.pick(o);
              }}
            />
          ))}
        </fieldset>
      ))}
      {option && option.effects.notice && (
        <div className="space-y-1">
          <p>
            <span className="font-medium">Avisos:</span> {option.effects.notice}
          </p>
          <p>
            <span className="font-medium">Tem volta?</span> {option.effects.undo}
          </p>
        </div>
      )}
      {noteField}
      {alert}
      {state.kind !== "unknown" && (
        <div
          className={cn(
            option &&
              "sticky bottom-[calc(100vh-100dvh)] -mx-4 border-t border-[#e5e5e5] bg-white px-4 py-3 lg:static lg:mx-0 lg:border-0 lg:p-0",
          )}
        >
          <Button
            type="submit"
            variant={option && RED.includes(option.choice) ? "destructive" : "secondary"}
            className={cn("h-auto w-full whitespace-normal py-2 sm:w-auto", TOUCH)}
            disabled={!option?.enabled || !!stale || inFlight}
          >
            {state.kind === "sending" ? "Registrando…" : (option?.confirmLabel ?? "Escolha uma resposta")}
          </Button>
        </div>
      )}
    </form>
  );
}

/** As duas linhas do que acontece; o texto é o da API. */
function Effects({ option, id }: { option: CaseChoiceView; id?: string }) {
  const { money, penalty } = option.effects;
  return (
    <>
      {money && <span id={id && `${id}-dinheiro`} className="block">{`Dinheiro: ${money}`}</span>}
      {penalty && <span id={id && `${id}-punicao`} className="block">{`Punição: ${penalty}`}</span>}
    </>
  );
}

function Reason({ id, text }: { id?: string; text: string | null }) {
  if (!text) return null;
  return (
    <span id={id} className="flex gap-2">
      <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}

interface OptionProps {
  id: string;
  name: string;
  option: CaseChoiceView;
  signals: CaseSignal[];
  checked: boolean;
  disabled: boolean;
  onPick: () => void;
}

function Option({ id, name, option, signals, checked, disabled, onPick }: OptionProps) {
  const { money, penalty } = option.effects;
  const reason = option.enabled ? null : option.disabledReason;
  const described = [
    money && `${id}-dinheiro`,
    penalty && `${id}-punicao`,
    reason && `${id}-motivo`,
  ].filter(Boolean);
  const signal = option.disabledPath ? todayOf(option.signalId, signals) : null;
  const warningId = `${id}-aviso`;
  return (
    <div className="rounded-lg border border-[#e5e5e5] has-[:checked]:border-[#1d1d1b]">
      <label className={cn("flex gap-3 p-3", !disabled && "cursor-pointer")}>
        <input
          type="radio"
          name={name}
          className={cn("mt-1 h-4 w-4 shrink-0 accent-[#1d1d1b]", FOCUS)}
          aria-labelledby={`${id}-nome`}
          aria-describedby={described.join(" ") || undefined}
          checked={checked}
          disabled={disabled}
          onChange={onPick}
        />
        <span className="space-y-1">
          <span id={`${id}-nome`} className="block font-semibold">
            {option.label}
          </span>
          <Effects option={option} id={id} />
          <Reason id={`${id}-motivo`} text={reason} />
        </span>
      </label>
      {signal?.today && option.disabledPath && (
        <div className="space-y-1 px-3 pb-3">
          {signal.today.warning && (
            <p id={warningId} className="rounded-lg bg-[#fffbeb] p-3">
              {signal.today.warning}
            </p>
          )}
          <Link
            href={option.disabledPath}
            target="_blank"
            rel="noopener"
            aria-describedby={signal.today.warning ? warningId : undefined}
            className={`${LINK_BUTTON} gap-1`}
          >
            Decidir lá
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only"> (abre em outra aba)</span>
          </Link>
        </div>
      )}
    </div>
  );
}

/**
 * Nada se decide aqui. Se TODAS têm para onde ir (chave desligada ou outra pessoa na vaga), o link
 * vem em cima, com o aviso. Se alguma não tem, nenhum atalho: ele furaria a trava.
 */
function Locked({ options, signals }: { options: CaseChoiceView[]; signals: CaseSignal[] }) {
  const elsewhere = options.every((o) => o.disabledPath);
  const list = (
    <ul className="space-y-2">
      {options.map((o) => (
        <li key={keyOf(o)} className="space-y-1 rounded-lg border border-[#e5e5e5] p-3">
          <span className="block font-semibold">{o.label}</span>
          <span className="block">
            <Effects option={o} />
          </span>
          {!elsewhere && <Reason text={o.disabledReason} />}
        </li>
      ))}
    </ul>
  );
  if (!elsewhere) return list;

  const reasons = [...new Set(options.map((o) => o.disabledReason).filter(Boolean))];
  const links = new Map<string, CaseSignal>();
  for (const o of options) {
    const signal = todayOf(o.signalId, signals);
    if (signal) links.set(signal.id, signal);
  }
  return (
    <div className="space-y-2">
      {reasons.map((reason) => (
        <p key={reason}>
          <Reason text={reason} />
        </p>
      ))}
      {[...links.values()].map((signal) => (
        <TodayLink key={signal.id} signal={signal} onOpen={() => {}} />
      ))}
      <details>
        <summary className="min-h-11 cursor-pointer py-3 font-medium lg:min-h-0 lg:py-0">
          Ver o que cada resposta faz
        </summary>
        <div className="pt-2">{list}</div>
      </details>
    </div>
  );
}
