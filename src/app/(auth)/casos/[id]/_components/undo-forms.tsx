"use client";

import { useRef } from "react";

import type { CaseChoiceView, CaseStageView } from "@/modules/admin/infrastructure/cases-api";

import { AsideForm } from "./reopen-form";

interface Props {
  caseId: string;
  version: number;
  stage: CaseStageView;
  /** Há decisão sendo aplicada, ou o "Pronto" está na tela. */
  hidden: boolean;
  nextHref: string | null;
  listHref: string;
}

const LINES: { key: keyof CaseChoiceView["effects"]; title: string }[] = [
  { key: "money", title: "Dinheiro:" },
  { key: "penalty", title: "Punição:" },
  { key: "notice", title: "Avisos:" },
  { key: "undo", title: "Tem volta?" },
];

/**
 * "Desfazer esta decisão": só quando a API manda `UNDO_PENALTY`, um por falta. Vale também para
 * decisão tomada em Ocorrências, por isso não depende da "Última decisão" da Central.
 */
export function UndoForms({ stage, hidden, ...shared }: Props) {
  const options = stage.choices.filter((c) => c.choice === "UNDO_PENALTY" && c.enabled);
  // Quem já foi oferecido continua montado, para o resultado não sumir junto com a opção.
  const seen = useRef(new Set<string>());
  for (const o of options) seen.current.add(String(o.signalId));

  return (
    <>
      {[...seen.current].map((key) => {
        const option = options.find((o) => String(o.signalId) === key) ?? null;
        const signal = stage.signals.find((s) => s.id === key);
        return (
          <div key={key} className="space-y-1">
            {option && !hidden && options.length > 1 && (
              <p className="text-[#525252]">{signal?.label}</p>
            )}
            <AsideForm
              {...shared}
              stage={stage.stage}
              option={hidden ? null : option}
              fieldId={`desfazer-${stage.stage}-${key}`}
              openLabel="Desfazer esta decisão"
              fieldLabel="Por que desfazer?"
              sent="O pedido de desfazer foi enviado."
              intro={
                option && (
                  <div className="space-y-1">
                    {LINES.map(({ key: line, title }) => (
                      <p key={line}>
                        <span className="font-medium">{title}</span> {option.effects[line]}
                      </p>
                    ))}
                  </div>
                )
              }
            />
          </div>
        );
      })}
    </>
  );
}
