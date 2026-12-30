"use client";

import { useEffect, useRef, useState } from "react";

import { RecordContactDialog } from "@/app/(auth)/fila-do-suporte/_components/record-contact-dialog";
import { Button } from "@/components/ui/button";
import { hourLabel, type CaseProblem } from "@/modules/admin/application/cases-presentation";
import type {
  CaseContactBody,
  CaseContactPhone,
  CaseTimelineItem,
} from "@/modules/admin/infrastructure/cases-api";
import { formatPhoneBr } from "@/lib/utils";

import { LINK_BUTTON, ProblemNotice, TOUCH } from "../../_components/case-states";

export interface ContactButtonsProps {
  side: "COMPANY" | "PROVIDER";
  /** `null` = esta pessoa não pode ver o telefone. Dá para registrar o contato assim mesmo. */
  contact: CaseContactPhone;
  name: string | null;
  /** Caso sem pessoa: não há telefone a mostrar, e não é falta de acesso. */
  unknown?: boolean;
  /**
   * O caso da Fila que recebe o contato. Com ele, os três botões rápidos viram um, que abre o quadro
   * da Fila: a Central grava só nas tabelas dela, e o relógio da Fila continuaria correndo.
   */
  queueCaseId?: string | null;
  /** A Fila gravou o contato. */
  onQueueContact?: () => void;
  /** O histórico do caso: a hora do contato registrado sai da linha que a API gravou. */
  timeline: CaseTimelineItem[];
  onContact: (body: CaseContactBody) => Promise<CaseProblem | null>;
  onReload: () => void;
  onWriteNote: (text: string) => void;
}

const CHOICES: { label: string; channel: CaseContactBody["channel"]; result: CaseContactBody["result"] }[] = [
  { label: "Falei por telefone", channel: "CALL", result: "TALKED" },
  { label: "Falei no WhatsApp", channel: "WHATSAPP", result: "TALKED" },
  { label: "Não atendeu", channel: "CALL", result: "NO_ANSWER" },
];

const SIDES = {
  COMPANY: { group: "Contato com a empresa", the: "a empresa", seed: "Falei com a empresa: " },
  PROVIDER: { group: "Contato com o freelancer", the: "o freelancer", seed: "Falei com o freelancer: " },
};

/** `+55` na frente do que vier do cadastro, com ou sem o código do país. */
export function telHref(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const local = digits.length >= 12 && digits.startsWith("55") ? digits.slice(2) : digits;
  return `tel:+55${local}`;
}

/** O Dialog não devolve o foco a quem o abriu. Se o botão já não existe, vai para o título do caso. */
export function returnFocus(button: HTMLElement | null) {
  const target = button?.isConnected ? button : document.querySelector<HTMLElement>("article h1");
  target?.focus();
}

function Phone({ contact, name }: { contact: CaseContactPhone; name: string | null }) {
  const deleted = (contact?.name ?? name) === "Conta excluída";
  if (deleted) return null;
  if (!contact) return <p className="text-[#525252]">Seu acesso não mostra este telefone.</p>;
  if (!contact.phone) return <p className="text-[#525252]">Sem telefone no cadastro.</p>;
  return (
    <a href={telHref(contact.phone)} className={LINK_BUTTON}>
      Ligar {formatPhoneBr(contact.phone)}
    </a>
  );
}

/** Telefone e o registro do contato em um toque. */
export function ContactButtons(props: ContactButtonsProps) {
  const { side, contact, name, unknown, queueCaseId, timeline } = props;
  const { onContact, onQueueContact, onReload, onWriteNote } = props;
  const words = SIDES[side];
  // Contato é linha na história e não tem volta: a trava segura o clique duplo.
  const busy = useRef(false);
  const [sending, setSending] = useState<string | null>(null);
  const [done, setDone] = useState<{
    talked: boolean;
    clock: number;
    before: Set<string>;
    at?: string;
  } | null>(null);
  const [problem, setProblem] = useState<CaseProblem | null>(null);

  // O navegador tira o foco do botão desligado: ao terminar, ele volta (se a pessoa não saiu dali).
  const clicked = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (sending !== null) return;
    const button = clicked.current;
    clicked.current = null;
    if (button && document.activeElement === document.body) button.focus({ preventScroll: true });
  }, [sending]);

  const register = async (choice: (typeof CHOICES)[number], button: HTMLButtonElement) => {
    if (busy.current) return;
    busy.current = true;
    clicked.current = button;
    setSending(choice.label);
    setDone(null);
    setProblem(null);
    const before = new Set(timeline.map((line) => line.id));
    const failed = await onContact({ with: side, channel: choice.channel, result: choice.result });
    busy.current = false;
    setSending(null);
    setProblem(failed);
    if (!failed) setDone({ talked: choice.result === "TALKED", clock: Date.now(), before });
  };

  // A linha nova deste lado, a mais recente primeiro. Sem ela (resposta fora do formato), vale o
  // relógio do aparelho até a releitura trazer o histórico. Achada, a hora fica: outro contato que
  // chegue depois não muda a frase.
  const saved = done && !done.at
    ? timeline.find(
        (line) =>
          !done.before.has(line.id) &&
          line.origin === "CASE" &&
          (line.text.includes(`com ${words.the}`) || line.text.includes(`para ${words.the}`)),
      )
    : undefined;
  useEffect(() => {
    if (saved) setDone((old) => old && { ...old, at: saved.at });
  }, [saved]);
  const at = done ? hourLabel(done.at ?? saved?.at ?? done.clock) : "";

  // Guardado no clique: se a pendência fecha no meio, o quadro aberto não some.
  const [recording, setRecording] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const closeRecording = () => {
    setRecording(null);
    onReload();
    returnFocus(opener.current);
  };

  return (
    <div role="group" aria-label={words.group} className="space-y-2">
      {!unknown && <Phone contact={contact} name={name} />}
      {queueCaseId ? (
        <Button
          ref={opener}
          variant="outline"
          className={TOUCH}
          onClick={() => setRecording(queueCaseId)}
        >
          Registrar contato
        </Button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {CHOICES.map((choice) => (
            <Button
              key={choice.label}
              variant="outline"
              className={`h-auto whitespace-normal ${TOUCH}`}
              disabled={sending !== null}
              onClick={(event) => register(choice, event.currentTarget)}
            >
              {sending === choice.label ? "Registrando…" : choice.label}
            </Button>
          ))}
        </div>
      )}
      <p role="status">
        {done &&
          (done.talked
            ? `Registrado: você falou com ${words.the} às ${at}.`
            : `Registrado: ${words.the} não atendeu às ${at}.`)}
      </p>
      {done?.talked && (
        <button type="button" className={LINK_BUTTON} onClick={() => onWriteNote(words.seed)}>
          Escrever o que foi dito
        </button>
      )}
      <ProblemNotice problem={problem} onReload={onReload} />
      {recording && (
        <RecordContactDialog
          caseId={recording}
          person={side === "PROVIDER" ? name : undefined}
          onRecorded={onQueueContact}
          onClose={closeRecording}
        />
      )}
    </div>
  );
}
