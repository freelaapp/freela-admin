"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { casesLabel, plural } from "@/modules/admin/application/cases-presentation";
import type {
  CaseBatchChoice,
  CaseBatchItem,
} from "@/modules/admin/infrastructure/case-batch-api";
import { cn } from "@/lib/utils";

import { NoteField } from "../../[id]/_components/note-field";
import { FOCUS, TOUCH } from "../../_components/case-states";

const MIN = 10;

interface ChoiceText {
  button: (n: number, people: boolean) => string;
  /** O que acontece com todos, logo antes do botão. */
  before: (n: number, people: boolean) => string;
}

const peopleLabel = (n: number) => plural(n, "pessoa", "pessoas");

const TEXTS: Record<CaseBatchChoice["choice"], ChoiceText> = {
  POINTS_ONLY: {
    button: (n, people) =>
      `Deixar só os pontos ${people ? `para ${peopleLabel(n)}` : `em ${casesLabel(n)}`}`,
    before: () => "Ninguém é suspenso nem avisado. Os pontos já tirados continuam.",
  },
  WARNING: {
    button: (n, people) =>
      `Dar advertência ${people ? `para ${peopleLabel(n)}` : `em ${casesLabel(n)}`}`,
    before: (n, people) => {
      if (n === 1) return "1 pessoa recebe um aviso no app agora. Dá para desfazer, dentro do caso.";
      return people
        ? `${n} pessoas recebem um aviso no app agora. Dá para desfazer uma por uma, dentro do caso.`
        : `São ${n} casos, e cada um manda um aviso no app agora. Dá para desfazer um por um, dentro do caso.`;
    },
  },
  LIFT_SUSPENSION: {
    button: (n, people) =>
      `Tirar a suspensão ${people ? `de ${peopleLabel(n)}` : `em ${casesLabel(n)}`}`,
    // Quem tem outra suspensão valendo continua sem se candidatar.
    before: (n, people) => {
      const who = people
        ? plural(n, "pessoa volta", "pessoas voltam")
        : `São ${n} casos. As pessoas deles voltam`;
      return `${who} a se candidatar agora, se não ${n === 1 ? "tiver" : "tiverem"} outra suspensão valendo. Para voltar atrás, só suspendendo de novo.`;
    },
  },
};

/** Um caso é uma falta, não uma pessoa: com nome repetido, ou sem nome, a conta é de casos. */
function differentPeople(items: CaseBatchItem[]): boolean {
  const names = new Set(items.map((i) => i.personName));
  return items.length === 1 || (!names.has(null) && names.size === items.length);
}

export interface BatchConfirmProps {
  choices: CaseBatchChoice[];
  /** Os marcados. */
  items: CaseBatchItem[];
  onSubmit: (choice: CaseBatchChoice["choice"], note: string) => void;
}

/** A escolha, a nota e o botão, que diz o verbo e o número. */
export function BatchConfirm({ choices, items, onSubmit }: BatchConfirmProps) {
  const [picked, setPicked] = useState<CaseBatchChoice["choice"] | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  // Nos suspensos há uma escolha só: não é pergunta, já vale. Advertência nunca vem escolhida.
  const only = choices.find((c) => c.choice === "LIFT_SUSPENSION") ?? null;
  const choice = only ?? choices.find((c) => c.choice === picked) ?? null;

  const n = items.length;
  const people = differentPeople(items);
  const ready = n > 0 && choice ? TEXTS[choice.choice] : null;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready || !choice) return;
    const text = note.trim();
    if (text.length < MIN) {
      setError(`Escreva o que você conferiu, com pelo menos ${MIN} letras.`);
      field.current?.focus();
      return;
    }
    onSubmit(choice.choice, text);
  };

  return (
    <form onSubmit={submit} className="space-y-3 border-t border-[#e5e5e5] pt-4">
      {only ? (
        <div className="space-y-1">
          <h2 className="font-semibold">{only.label}</h2>
          <Effects choice={only} />
        </div>
      ) : (
        <fieldset className="space-y-2">
          <legend className="mb-2 font-semibold">O que fazer com os marcados?</legend>
          {choices.map((option) => (
            <label
              key={option.choice}
              className="flex cursor-pointer gap-3 rounded-lg border border-[#e5e5e5] p-3 has-[:checked]:border-[#1d1d1b]"
            >
              <input
                type="radio"
                name="escolha-do-lote"
                className={cn("mt-1 h-4 w-4 shrink-0 accent-[#1d1d1b]", FOCUS)}
                aria-labelledby={`lote-${option.choice}-nome`}
                aria-describedby={`lote-${option.choice}-efeito`}
                checked={picked === option.choice}
                onChange={() => setPicked(option.choice)}
              />
              <span className="space-y-1">
                <span id={`lote-${option.choice}-nome`} className="block font-semibold">
                  {option.label}
                </span>
                <span id={`lote-${option.choice}-efeito`} className="block">
                  <Effects choice={option} />
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {choice && (
        <div className="space-y-1">
          <p>
            <span className="font-medium">Avisos:</span> {choice.effects.notice}
          </p>
          <p>
            <span className="font-medium">Tem volta?</span> {choice.effects.undo}
          </p>
        </div>
      )}
      <NoteField
        ref={field}
        id="motivo-lote"
        label="O que você conferiu?"
        hint="Pelo menos 10 letras. Fica no histórico de cada caso, com o seu nome."
        value={note}
        min={MIN}
        max={1000}
        shortcuts={[]}
        error={error}
        disabled={false}
        onChange={(value) => {
          setError(null);
          setNote(value);
        }}
      />
      {ready && (
        <p className="rounded-lg bg-[#fffbeb] p-3 font-medium">{ready.before(n, people)}</p>
      )}
      <Button
        type="submit"
        variant="secondary"
        className={cn("h-auto w-full whitespace-normal py-2 sm:w-auto", TOUCH)}
        disabled={!ready}
      >
        {ready ? ready.button(n, people) : n === 0 ? "Marque quem entra" : "Escolha o que fazer"}
      </Button>
    </form>
  );
}

function Effects({ choice }: { choice: CaseBatchChoice }) {
  return (
    <>
      <span className="block">{`Dinheiro: ${choice.effects.money}`}</span>
      <span className="block">{`Punição: ${choice.effects.penalty}`}</span>
    </>
  );
}
