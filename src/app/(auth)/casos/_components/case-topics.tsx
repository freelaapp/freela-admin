"use client";

import { CASE_TOPICS, topicsOf } from "@/modules/admin/application/cases-presentation";
import type {
  CaseCounts,
  CaseGroup,
  CaseTopic,
} from "@/modules/admin/infrastructure/cases-api";

import { Pill } from "./case-filters";

const SUBJECT_TEXT: Record<CaseGroup, string> = {
  STAFFING: "Vagas que ainda precisam de alguém.",
  PRESENCE: "Serviços em que falta saber se a pessoa foi.",
  PENALTY: "Faltas a decidir, contestações e suspensões.",
  MONEY: "Saques, notas e devoluções que não terminaram.",
  CONVERSATION: "Pedidos de ajuda de empresas e freelancers.",
};

export interface CaseTopicsProps {
  group: CaseGroup;
  topic: CaseTopic | null;
  counts: CaseCounts | null;
  /** Os números das perguntas são os de "Para resolver"; nas outras listas não valem. */
  toDo: boolean;
  /** Com a busca aberta: as perguntas ficam no lugar, sem número. */
  disabled: boolean;
  onChange: (topic: CaseTopic | null) => void;
}

/** O que há no assunto aberto e, quando ele tem mais de uma, as perguntas. */
export function CaseTopics({ group, topic, counts, toDo, disabled, onChange }: CaseTopicsProps) {
  // Números sem `byTopic` = API de antes, que não filtra por pergunta: não se oferece.
  const supported = !counts || !!counts.byTopic;
  const numbers = toDo ? counts?.byTopic : null;
  const topics = supported
    ? topicsOf(group).filter((value) => !numbers || numbers[value] > 0 || value === topic)
    : [];
  return (
    <>
      <p className="text-sm text-[#525252]">{SUBJECT_TEXT[group]}</p>
      {(topics.length > 1 || (topics.length === 1 && topic)) && (
        <div role="group" aria-label="Pergunta" className="flex flex-wrap gap-2">
          {topics.map((value) => (
            <Pill
              key={value}
              label={CASE_TOPICS[value].label}
              count={disabled ? undefined : numbers?.[value]}
              pressed={topic === value}
              disabled={disabled}
              onClick={() => onChange(topic === value ? null : value)}
            />
          ))}
        </div>
      )}
    </>
  );
}
