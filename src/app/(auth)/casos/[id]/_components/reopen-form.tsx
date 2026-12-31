"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { staleReason, useCaseDecision } from "@/modules/admin/application/use-case-decision";
import type { CaseChoiceView, CaseGroup } from "@/modules/admin/infrastructure/cases-api";

import { DecisionProblem, FOCUS, TOUCH } from "../../_components/case-states";
import { EffectList } from "./effect-list";
import { NoteField, shortNote } from "./note-field";

interface Props {
  caseId: string;
  version: number;
  stage: CaseGroup;
  /** Nula quando a API não oferece reabrir. */
  option: CaseChoiceView | null;
  nextHref: string | null;
  listHref: string;
}

const MIN = 10;

/** "Reabrir este caso": só em caso fechado, quando a API manda. Não mexe em dinheiro nem pontos. */
export function ReopenForm(props: Props) {
  return (
    <AsideForm
      {...props}
      fieldId={`reabrir-${props.stage}`}
      openLabel="Reabrir este caso"
      fieldLabel="Por que reabrir?"
      sent="O pedido de reabrir foi enviado."
      intro={<p>O caso volta para a lista. Não muda dinheiro nem pontos.</p>}
    />
  );
}

interface AsideProps extends Props {
  fieldId: string;
  openLabel: string;
  fieldLabel: string;
  /** Quando valeu e a resposta não deu para ler. */
  sent: string;
  intro: ReactNode;
}

/** Botão que abre, ali mesmo, um motivo e a confirmação. Com o próprio estado de envio. */
export function AsideForm(props: AsideProps) {
  const { caseId, version, stage, option, nextHref, listHref, fieldId, fieldLabel } = props;
  const decision = useCaseDecision({ caseId, stage, version });
  const { model } = decision;
  const { state, note } = model;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (open) field.current?.focus();
  }, [open]);
  // A opção some quando vale. Se voltar, é outro pedido: o formulário recomeça.
  const gone = useRef(false);
  const done = state.kind === "done";
  // O campo e o botão somem quando vale: o foco vai para a frase, e não para o começo da página.
  const result = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (done) result.current?.focus({ preventScroll: true });
  }, [done]);
  // As opções voltam em cima da frase e a empurram para baixo: a tela acompanha quem está nela.
  useEffect(() => {
    const box = result.current;
    if (done && box === document.activeElement) box?.scrollIntoView?.({ block: "center" });
  }, [done, version]);
  const offered = !!option;
  const { reset } = decision;
  useEffect(() => {
    if (!done) return;
    if (!offered) gone.current = true;
    else if (gone.current) {
      gone.current = false;
      setOpen(false);
      reset();
    }
  }, [done, offered, reset]);

  if (state.kind === "done") {
    return (
      <div ref={result} role="status" tabIndex={-1} className={`space-y-2 rounded ${FOCUS}`}>
        {/* Deu certo: os efeitos já dizem o que aconteceu, e a frase repetiria. */}
        {(state.outcome?.result !== "CONFIRMED" || state.outcome.effects.length === 0) && (
          <p>{state.outcome?.message ?? props.sent}</p>
        )}
        {!!state.outcome?.effects.length && <EffectList effects={state.outcome.effects} />}
      </div>
    );
  }
  if (!open) {
    if (!option?.enabled) return null;
    return (
      <Button
        variant="outline"
        className={TOUCH}
        onClick={() => {
          decision.pick(option);
          setOpen(true);
        }}
      >
        {props.openLabel}
      </Button>
    );
  }

  const busy = state.kind === "sending" || state.kind === "unknown";
  const stale = staleReason(model, version, option ? [option] : []);
  // "Ver como ficou" fecha o formulário; o texto fica para quando abrir de novo.
  const accept = async () => {
    await decision.accept();
    setOpen(false);
  };
  const submit = () => {
    if (!option) return;
    const short = shortNote(note, MIN);
    if (short) {
      setError(short);
      field.current?.focus();
      return;
    }
    decision.submit(option);
  };
  const problem = state.kind === "editing" || state.kind === "unknown" ? state.problem : null;

  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {props.intro}
      <NoteField
        ref={field}
        id={fieldId}
        label={fieldLabel}
        hint="Pelo menos 10 letras. Fica no histórico, com o seu nome."
        value={note}
        min={MIN}
        max={1000}
        shortcuts={[]}
        error={problem?.field === "note" ? problem.text : error}
        disabled={busy}
        onChange={(value) => {
          setError(null);
          decision.write(value);
        }}
      />
      {problem && problem.field !== "note" ? (
        <DecisionProblem
          problem={problem}
          onRetry={state.kind === "unknown" ? decision.retry : submit}
          onReload={() => void accept()}
          nextHref={nextHref}
          listHref={listHref}
        />
      ) : (
        stale && (
          <DecisionProblem
            problem={{
              code: null,
              text: stale,
              actions: ["reload"],
              decisionId: "keep",
              unknown: false,
              field: null,
              ownerName: null,
            }}
            onRetry={submit}
            onReload={() => void accept()}
            nextHref={nextHref}
            listHref={listHref}
          />
        )
      )}
      {state.kind !== "unknown" && (
        <Button
          type="submit"
          variant="secondary"
          className={TOUCH}
          disabled={state.kind !== "editing" || !!stale || !option}
        >
          {state.kind === "sending" ? "Registrando…" : (option?.confirmLabel ?? props.openLabel)}
        </Button>
      )}
    </form>
  );
}
