"use client";

import { useRef, useState } from "react";
import { HelpCircle } from "lucide-react";

import { RecordContactDialog } from "@/app/(auth)/fila-do-suporte/_components/record-contact-dialog";
import { momentLabel, type CaseProblem } from "@/modules/admin/application/cases-presentation";
import type { CallSide } from "@/modules/admin/application/support-case-actions";
import type {
  CaseContactBody,
  CaseDetail,
  CaseFact,
  CaseTimelineItem,
} from "@/modules/admin/infrastructure/cases-api";

import { ContactButtons, returnFocus } from "./contact-form";

export interface CaseFactsProps {
  data: CaseDetail;
  /** O caso da Fila que recebe o contato, ou nulo: o contato fica no caso. */
  queueCaseId: string | null;
  /** Quem já está em "Quem chamar", logo acima: o telefone e o botão não se repetem aqui. */
  calledAbove: CallSide[];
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
/** Como o histórico escreve um contato, de cada lado. */
const CONTACT = {
  COMPANY: /^(falou com|ligou para|mandou WhatsApp para) a empresa\b/,
  PROVIDER: /^(falou com|ligou para|mandou WhatsApp para) o freelancer\b/,
};
const ANYWHERE = "[overflow-wrap:anywhere]";

/** O contato mais recente com este lado: o histórico vem do mais novo para o mais antigo. */
const lastContact = (timeline: CaseTimelineItem[], side: CaseFact["side"]) =>
  side === "SYSTEM" ? undefined : timeline.find((line) => CONTACT[side].test(line.text));

/** O que cada lado disse, com o telefone e o contato embaixo de quem tem. */
export function CaseFacts(props: CaseFactsProps) {
  const { data, queueCaseId, calledAbove, onContact, onQueueContact, onReload, onWriteNote } = props;
  const { facts, timeline } = data;
  const { contacts, person, company, kind } = data.case;
  const now = new Date();
  const shared = { timeline, onContact, onReload, onWriteNote };

  // Mora aqui, e guardado no clique: se a pendência fecha, ou se "Quem chamar" chega e leva os
  // botões daqui, o quadro aberto e o que a pessoa escreveu não somem.
  const [recording, setRecording] = useState<{ caseId: string; side: CallSide } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const onRecord = (side: CallSide) =>
    queueCaseId
      ? (button: HTMLElement) => {
          opener.current = button;
          setRecording({ caseId: queueCaseId, side });
        }
      : null;
  const frame = recording && (
    <RecordContactDialog
      caseId={recording.caseId}
      person={recording.side === "PROVIDER" ? (person?.name ?? null) : undefined}
      onRecorded={onQueueContact}
      onClose={() => {
        setRecording(null);
        onReload();
        returnFocus(opener.current);
      }}
    />
  );

  const rows = SIDES.map(({ side, title }) => ({
    side,
    title,
    own: facts.filter((f) => f.side === side),
    contact: lastContact(timeline, side),
    // Falta de gente e nota não têm pessoa: sem botão. Turno sem pessoa dá para ligar e anotar.
    call:
      (side === "COMPANY" && !!company && !calledAbove.includes(side)) ||
      (side === "PROVIDER" && (!!person || kind === "SHIFT") && !calledAbove.includes(side)),
  }));
  const said = rows.some((r) => r.own.length > 0 || r.contact);
  // Sem nada dito, sobra o contato. O lado calado só aparece ao lado de quem disse alguma coisa.
  const shown = rows.filter(
    ({ side, own, contact, call }) =>
      own.length > 0 || contact || call || (said && side === "COMPANY" && company) ||
      (said && side === "PROVIDER" && (person || kind === "SHIFT")),
  );
  if (shown.length === 0 && !frame) return null;

  return (
    <>
      {frame}
      {shown.length > 0 && (
        <section aria-labelledby="case-facts" className="space-y-3 border-t border-[#e5e5e5] p-4">
          <h2 id="case-facts" className="text-base font-semibold">
            {said ? "O que cada lado disse" : "Contato"}
          </h2>
          <div className="grid grid-cols-1 gap-4 2xl:grid-cols-3">
            {shown.map(({ side, title, own, contact, call }) => (
              <div key={side} className="min-w-0 space-y-2">
                <h3 className="font-semibold">{title}</h3>
                {said && own.length === 0 && !contact && (
                  <p className="text-[#525252]">Nada registrado.</p>
                )}
                {own.map((fact) => (
                  <p
                    key={`${fact.text}-${fact.at}`}
                    className={fact.known ? undefined : "flex gap-1 text-[#525252]"}
                  >
                    {!fact.known && <HelpCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
                    <span className={ANYWHERE}>
                      {fact.text}
                      {fact.at && ` · ${momentLabel(fact.at, now)}`}
                    </span>
                  </p>
                ))}
                {contact && (
                  <p className={ANYWHERE}>
                    {`${contact.who} ${contact.text} · ${momentLabel(contact.at, now)}`}
                  </p>
                )}
                {call && side === "COMPANY" && (
                  <ContactButtons
                    side="COMPANY"
                    contact={contacts.company}
                    name={company!.name}
                    onRecord={onRecord("COMPANY")}
                    {...shared}
                  />
                )}
                {call && side === "PROVIDER" && (
                  <ContactButtons
                    side="PROVIDER"
                    contact={contacts.person}
                    unknown={!person}
                    name={person?.name ?? null}
                    onRecord={onRecord("PROVIDER")}
                    {...shared}
                  />
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
