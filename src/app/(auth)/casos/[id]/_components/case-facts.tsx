"use client";

import { HelpCircle } from "lucide-react";

import { momentLabel, type CaseProblem } from "@/modules/admin/application/cases-presentation";
import type {
  CaseContactBody,
  CaseDetail,
  CaseFact,
} from "@/modules/admin/infrastructure/cases-api";

import { ContactButtons } from "./contact-form";

export interface CaseFactsProps {
  data: CaseDetail;
  /** O caso da Fila que recebe o contato, ou nulo: o contato fica no caso. */
  queueCaseId: string | null;
  onContact: (body: CaseContactBody) => Promise<CaseProblem | null>;
  /** A Fila gravou o contato. */
  onQueueContact: () => void;
  onReload: () => void;
  onWriteNote: (text: string) => void;
}

const SIDES: { side: CaseFact["side"]; title: string }[] = [
  { side: "COMPANY", title: "Empresa" },
  { side: "PROVIDER", title: "Freelancer" },
  { side: "SYSTEM", title: "Sistema" },
];

/** O que cada lado disse, com o telefone e o contato embaixo de quem tem. */
export function CaseFacts(props: CaseFactsProps) {
  const { data, queueCaseId, onContact, onQueueContact, onReload, onWriteNote } = props;
  const { facts } = data;
  const { contacts, person, company, kind } = data.case;
  const now = new Date();
  const shared = {
    queueCaseId,
    timeline: data.timeline,
    onContact,
    onQueueContact,
    onReload,
    onWriteNote,
  };

  return (
    <section aria-labelledby="case-facts" className="space-y-3 border-t border-[#e5e5e5] p-4">
      <h2 id="case-facts" className="text-base font-semibold">
        O que cada lado disse
      </h2>
      <div className="grid gap-4 2xl:grid-cols-3">
        {SIDES.map(({ side, title }) => {
          const own = facts.filter((f) => f.side === side);
          return (
            <div key={side} className="space-y-2">
              <h3 className="font-semibold">{title}</h3>
              {own.length === 0 && <p className="text-[#525252]">Nada registrado.</p>}
              {own.map((fact) => (
                <p
                  key={`${fact.text}-${fact.at}`}
                  className={fact.known ? undefined : "flex gap-1 text-[#525252]"}
                >
                  {!fact.known && <HelpCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
                  <span>
                    {fact.text}
                    {fact.at && ` · ${momentLabel(fact.at, now)}`}
                  </span>
                </p>
              ))}
              {side === "COMPANY" && company && (
                <ContactButtons side="COMPANY" contact={contacts.company} name={company.name} {...shared} />
              )}
              {/* Falta de gente e nota não têm pessoa: sem botão. Turno sem pessoa dá para ligar e anotar. */}
              {side === "PROVIDER" && (person || kind === "SHIFT") && (
                <ContactButtons
                  side="PROVIDER"
                  contact={contacts.person}
                  unknown={!person}
                  name={person?.name ?? null}
                  {...shared}
                />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
