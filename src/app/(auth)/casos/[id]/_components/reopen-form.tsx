"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { staleReason, useCaseDecision } from "@/modules/admin/application/use-case-decision";
import type { CaseChoiceView, CaseGroup } from "@/modules/admin/infrastructure/cases-api";

import { DecisionProblem, TOUCH } from "../../_components/case-states";
import { NoteField } from "./note-field";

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
export function ReopenForm({ caseId, version, stage, option, nextHref, listHref }: Props) {
  const decision = useCaseDecision({ caseId, stage, version });
  const { model } = decision;
  const { state, note } = model;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (open) field.current?.focus();
  }, [open]);

  if (state.kind === "done") {
    return <p role="status">{state.outcome?.message ?? "O pedido de reabrir foi enviado."}</p>;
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
        Reabrir este caso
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
    if (note.trim().length < MIN) {
      setError(`Escreva o motivo, com pelo menos ${MIN} letras.`);
      field.current?.focus();
      return;
    }
    decision.submit(option);
  };
  const problem = state.kind === "editing" || state.kind === "unknown" ? state.problem : null;

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <p>O caso volta para a lista. Não muda dinheiro nem pontos.</p>
      <NoteField
        ref={field}
        id={`reabrir-${stage}`}
        label="Por que reabrir?"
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
          {state.kind === "sending" ? "Registrando…" : (option?.confirmLabel ?? "Reabrir")}
        </Button>
      )}
    </form>
  );
}
