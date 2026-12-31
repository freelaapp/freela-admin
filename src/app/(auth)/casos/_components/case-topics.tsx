"use client";

import { useId } from "react";

import {
  CASE_TOPICS,
  GROUP_LABELS,
  topicsOf,
} from "@/modules/admin/application/cases-presentation";
import type {
  CaseCounts,
  CaseGroup,
  CaseTopic,
} from "@/modules/admin/infrastructure/cases-api";

import { FIELD, Pill } from "./case-filters";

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
  /** Os atalhos do assunto, na mesma linha. */
  children?: React.ReactNode;
}

/**
 * O que há no assunto aberto e, quando ele tem mais de uma, as perguntas. No celular e na coluna de
 * 380 px do computador elas são uma lista de escolher, numa linha só: em botões, empurravam os casos
 * para fora da primeira tela.
 */
export function CaseTopics(props: CaseTopicsProps) {
  const { group, topic, counts, toDo, disabled, onChange, children } = props;
  const id = useId();
  // Números sem `byTopic` = API de antes, que não filtra por pergunta: não se oferece.
  const supported = !counts || !!counts.byTopic;
  const numbers = toDo ? counts?.byTopic : null;
  const topics = supported
    ? topicsOf(group).filter((value) => !numbers || numbers[value] > 0 || value === topic)
    : [];
  const choosing = topics.length > 1 || (topics.length === 1 && !!topic);
  const count = (value: CaseTopic) => (disabled ? undefined : numbers?.[value]);
  return (
    <>
      <p className="hidden text-sm text-[#525252] sm:block xl:hidden">{SUBJECT_TEXT[group]}</p>
      {(choosing || children) && (
        <div className="flex flex-wrap items-center gap-2">
          {choosing && (
            <>
              <div className="min-w-0 flex-1 sm:hidden xl:block">
                <label htmlFor={id} className="sr-only">
                  Pergunta
                </label>
                <select
                  id={id}
                  value={topic ?? ""}
                  disabled={disabled}
                  onChange={(e) => onChange((e.target.value || null) as CaseTopic | null)}
                  className={FIELD}
                >
                  <option value="">Tudo em {GROUP_LABELS[group]}</option>
                  {topics.map((value) => (
                    <option key={value} value={value}>
                      {[CASE_TOPICS[value].label, count(value)]
                        .filter((part) => part !== undefined)
                        .join(" ")}
                    </option>
                  ))}
                </select>
              </div>
              <div
                role="group"
                aria-label="Pergunta"
                className="hidden w-full flex-wrap gap-2 sm:flex xl:hidden"
              >
                {topics.map((value) => (
                  <Pill
                    key={value}
                    label={CASE_TOPICS[value].label}
                    count={count(value)}
                    pressed={topic === value}
                    disabled={disabled}
                    onClick={() => onChange(topic === value ? null : value)}
                  />
                ))}
              </div>
            </>
          )}
          {children}
        </div>
      )}
    </>
  );
}
