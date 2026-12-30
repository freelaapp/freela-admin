"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQueries } from "@tanstack/react-query";
import {
  CircleArrowUp,
  Clock,
  ExternalLink,
  Hand,
  MessageSquareText,
  Phone,
  PhoneCall,
  ShieldCheck,
  UserRoundCheck,
  Wrench,
  XCircle,
} from "lucide-react";

import { ApproveOnBehalfDialog } from "@/app/(auth)/fila-do-suporte/_components/approve-on-behalf-dialog";
import { CaseMessagesDialog } from "@/app/(auth)/fila-do-suporte/_components/case-messages-dialog";
import { CaseToolsDialog } from "@/app/(auth)/fila-do-suporte/_components/case-tools-dialog";
import { NOT_ARRIVED_TONE } from "@/app/(auth)/fila-do-suporte/_components/not-arrived-review-section";
import { PrestartKeepDialog } from "@/app/(auth)/fila-do-suporte/_components/prestart-keep-dialog";
import { RecordContactDialog } from "@/app/(auth)/fila-do-suporte/_components/record-contact-dialog";
import type { SupportCaseDialog } from "@/app/(auth)/fila-do-suporte/_components/support-case-card";
import { useNow } from "@/app/(auth)/fila-do-suporte/solicitacoes/_components/use-now";
import { whatsappLink } from "@/app/(auth)/jobs/_components/support-messages";
import { Button } from "@/components/ui/button";
import {
  notArrivedFacts,
  notArrivedOutcomeText,
} from "@/modules/admin/application/not-arrived-review-presentation";
import {
  callPlan,
  supportCaseActions,
  type CallSide,
  type CallTarget,
} from "@/modules/admin/application/support-case-actions";
import {
  escalatedLabel,
  isActive,
  isSupportQueueDisabled,
  newsClock,
  prestartNoReplyView,
  reserveApprovalSummary,
} from "@/modules/admin/application/support-queue-presentation";
import {
  supportCaseQueryOptions,
  useNotArrivedVacancyOperations,
  useSupportCase,
  useSupportCases,
} from "@/modules/admin/application/use-support-cases";
import type { CaseDetail, CaseSignal } from "@/modules/admin/infrastructure/cases-api";
import type {
  SupportCaseDetail,
  SupportCaseReason,
} from "@/modules/admin/infrastructure/support-cases-api";
import { useAuth } from "@/modules/auth/application/use-auth";
import { formatPhoneBr } from "@/lib/utils";

import { LINK_BUTTON, TOUCH } from "../../_components/case-states";
import { returnFocus, telHref } from "./contact-form";

const QUEUE_SOURCES = ["QUEUE_STAFFING", "QUEUE_PRESENCE"];

/** As pendências da Fila abertas neste caso. Sem a área Vagas, nenhuma: a Fila recusaria tudo. */
export function useQueueSignals(data: CaseDetail): CaseSignal[] {
  const allowed = useAuth().hasPermission("JOBS");
  if (!allowed) return [];
  return data.stages
    .flatMap((stage) => stage.signals)
    .filter((s) => s.state === "OPEN" && QUEUE_SOURCES.includes(s.source));
}

/** Os nomes que a pessoa lê aqui: a Fila do suporte saiu do menu. */
export const OLD_SCREEN = "Abrir na tela de antes";

export interface QueueContact {
  /** O caso da Fila que recebe o contato, ou nulo: o contato fica no próprio caso. */
  caseId: string | null;
  /** Quem está em "Quem chamar". */
  sides: CallSide[];
}

/**
 * O caso da Fila que recebe o contato: o da primeira pendência que ainda está aberta lá (a aba leva
 * até 2 minutos para ver que uma fechou). Nulo com todas fechadas, com a Fila desligada ou sem
 * resposta dela: aí o contato fica no próprio caso, que está de pé.
 */
export function useQueueContact(signals: CaseSignal[]): QueueContact {
  const cases = useQueries({ queries: signals.map((s) => supportCaseQueryOptions(s.sourceId)) });
  const now = useNow(30_000);
  const open = signals.filter((_, i) => {
    const { data, error, isError } = cases[i];
    if (isSupportQueueDisabled(error)) return false;
    return data ? isActive(data) : !isError;
  });
  const sides = cases.flatMap(({ data, error }) =>
    data && isActive(data) && !isSupportQueueDisabled(error)
      ? callPlan(data, now).targets.map((target) => target.side)
      : [],
  );
  return { caseId: open[0]?.sourceId ?? null, sides };
}

/**
 * O botão diz o que a lista mandou fazer ("Convide gente nova para a vaga"). Os outros motivos não
 * mandam mexer na vaga: fica o nome geral.
 */
const TOOL_NAMES: Partial<
  Record<SupportCaseReason, { label: string; first: "INVITE" | "RESERVES" }>
> = {
  NO_ONE_AVAILABLE: { label: "Convidar gente nova para a vaga", first: "INVITE" },
  ALL_FAILED: { label: "Convidar gente nova para a vaga", first: "INVITE" },
  QUEUE_EMPTY: { label: "Convidar quem combina com a vaga", first: "INVITE" },
  NO_CANDIDATES: { label: "Convidar quem combina com a vaga", first: "INVITE" },
  PRESTART_NO_REPLY: { label: "Chamar um suplente", first: "RESERVES" },
};

type ToolDialog = Extract<
  SupportCaseDialog,
  "messages" | "contact" | "tools" | "approve" | "prestart-keep"
>;
type OpenDialog = (kind: ToolDialog, item: SupportCaseDetail, button: HTMLElement) => void;

export interface QueueToolsProps {
  signals: CaseSignal[];
  /** Quando o caso foi lido. As ferramentas são relidas junto com ele. */
  readAt: number;
  /** Assumir uma pendência na Fila. Nulo enquanto o caso não é da pessoa: aí é "Pegar para mim". */
  onAssume: ((sourceId: string) => Promise<void>) | null;
  /** As que "Pegar para mim" já está assumindo. */
  assuming: string[];
  /** A Fila gravou um contato. */
  onContact: () => void;
  onReload: () => void;
}

/** "Ferramentas da vaga": quem chamar e o que a Fila deixa fazer, sem sair do caso. */
export function QueueTools(props: QueueToolsProps) {
  const { signals, readAt, onAssume, assuming, onContact, onReload } = props;
  // Mora aqui, e não em cada pendência: se ela fecha no meio, o que a pessoa escrevia não se perde.
  const [opened, setOpened] = useState<{ kind: ToolDialog; item: SupportCaseDetail } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  if (signals.length === 0 && !opened) return null;

  const open: OpenDialog = (kind, item, button) => {
    opener.current = button;
    setOpened({ kind, item });
  };
  const close = () => {
    setOpened(null);
    onReload();
    returnFocus(opener.current);
  };
  return (
    <>
      {signals.length > 0 && (
        <section
          aria-labelledby="ferramentas-da-vaga"
          className="space-y-4 border-t border-[#e5e5e5] p-4"
        >
          <h2 id="ferramentas-da-vaga" className="text-base font-semibold">
            Ferramentas da vaga
          </h2>
          {signals.map((signal) => (
            <QueueTool
              key={signal.id}
              signal={signal}
              titled={signals.length > 1}
              readAt={readAt}
              onAssume={
                onAssume && !assuming.includes(signal.sourceId)
                  ? () => onAssume(signal.sourceId)
                  : null
              }
              onOpen={open}
            />
          ))}
        </section>
      )}
      {opened && (
        <ToolDialogs
          kind={opened.kind}
          item={opened.item}
          onContact={onContact}
          onClose={close}
        />
      )}
    </>
  );
}

interface QueueToolProps {
  signal: CaseSignal;
  /** Com mais de uma pendência, cada bloco diz de qual é. */
  titled: boolean;
  readAt: number;
  onAssume: (() => Promise<void>) | null;
  onOpen: OpenDialog;
}

function QueueTool({ signal, titled, readAt, onAssume, onOpen }: QueueToolProps) {
  const query = useSupportCase(signal.sourceId);
  const { data, error, isError, refetch } = query;
  const now = useNow(30_000);
  useEffect(() => {
    void refetch({ cancelRefetch: false });
  }, [readAt, refetch]);

  let content;
  if (data) content = <Tools item={data} now={now} onAssume={onAssume} onOpen={onOpen} />;
  else if (isSupportQueueDisabled(error)) content = <p>As ferramentas da vaga estão desligadas.</p>;
  else if (isError) {
    content = (
      <>
        <p>Não conseguimos carregar as ferramentas desta vaga.</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button variant="outline" className={TOUCH} onClick={() => void refetch()}>
            Tentar de novo
          </Button>
          <NewTabLink
            href={`/fila-do-suporte?caso=${encodeURIComponent(signal.sourceId)}`}
            label={OLD_SCREEN}
          />
        </div>
      </>
    );
  } else {
    content = (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando as ferramentas da vaga"
        className="h-11 animate-pulse rounded bg-[#e5e5e5] motion-reduce:animate-none"
      />
    );
  }
  return (
    <div role="group" aria-label={signal.label} className="space-y-3">
      {titled && <h3 className="font-semibold">{signal.label}</h3>}
      {content}
    </div>
  );
}

export function NewTabLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} target="_blank" rel="noopener" className={`${LINK_BUTTON} gap-1`}>
      {label}
      <ExternalLink className="h-4 w-4" aria-hidden="true" />
      <span className="sr-only"> (abre em outra aba)</span>
    </Link>
  );
}

/**
 * O caso já é da pessoa (uma nota ou a decisão também dão dono), mas na Fila ainda está sem ninguém,
 * com o relógio correndo.
 */
function AssumeButton({ onAssume }: { onAssume: () => Promise<void> }) {
  const [sending, setSending] = useState(false);
  const clicked = useRef(false);
  // Deu certo: o botão sai da tela, e o foco que estava nele vai para o título do caso.
  useEffect(
    () => () => {
      if (clicked.current && document.activeElement === document.body) returnFocus(null);
    },
    [],
  );
  const assume = async () => {
    if (sending) return;
    clicked.current = true;
    setSending(true);
    await onAssume();
    setSending(false);
  };
  return (
    <Button variant="outline" className={TOUCH} aria-disabled={sending} onClick={assume}>
      <Hand className="h-4 w-4 shrink-0" aria-hidden="true" />
      {sending ? "Registrando…" : "Assumir esta vaga"}
    </Button>
  );
}

/**
 * O que o cartão da Fila mostra antes de confirmar uma falta e o quadro "O que cada lado disse" não
 * traz: o suplente, o sinal de chegada do celular e a falta que já existe. Só leitura. Fica de fora a
 * dica da Fila sobre os botões dela: aqui a decisão tem outros nomes.
 */
function NotArrivedFacts({ item, now }: { item: SupportCaseDetail; now: Date }) {
  const review = item.notArrivedReview ?? null;
  const operations = useNotArrivedVacancyOperations(item.vacancyId, review?.state === "PENDING");
  if (!review) return <p>Não achamos o “Não chegou” desta vaga. Confira na vaga antes de decidir.</p>;
  const outcome = notArrivedOutcomeText(review, now, item.tzShiftMinutes);
  if (outcome) return <p>{outcome}</p>;
  return (
    <div className="space-y-2">
      <p className="font-semibold">O que já se sabe</p>
      <ul aria-label="O que já se sabe" className="space-y-1">
        {notArrivedFacts(review, operations.data, now, item.tzShiftMinutes).map((fact) => (
          <li key={fact.key} className={NOT_ARRIVED_TONE[fact.tone]}>
            {fact.text}
          </li>
        ))}
      </ul>
      {operations.isError && !operations.data && (
        <>
          <p>
            Não conseguimos ler se o suplente foi chamado nem o sinal de chegada do celular. Confira
            na vaga antes de decidir.
          </p>
          <NewTabLink
            href={`/jobs?vaga=${encodeURIComponent(item.vacancyId)}`}
            label="Abrir a vaga"
          />
        </>
      )}
    </div>
  );
}

interface ToolsProps {
  item: SupportCaseDetail;
  now: Date;
  onAssume: (() => Promise<void>) | null;
  onOpen: OpenDialog;
}

function Tools({ item, now, onAssume, onOpen }: ToolsProps) {
  if (!isActive(item)) {
    return <p>Esta parte já foi fechada. Este caso se atualiza aqui em cerca de 2 minutos.</p>;
  }
  const can = supportCaseActions(item, now);
  const { targets, afterwards } = callPlan(item, now);
  const summary = prestartNoReplyView(item, now)?.summary ?? reserveApprovalSummary(item, now);
  const escalated = escalatedLabel(item, now);
  const clock = newsClock(item.newsDueAt, now, item.tzShiftMinutes);
  const ClockIcon = clock?.late ? XCircle : Clock;

  const button = (kind: ToolDialog, label: string, Icon: typeof Phone, main = false) => (
    <Button
      variant={main ? "secondary" : "outline"}
      className={`h-auto whitespace-normal ${TOUCH}`}
      onClick={(event) => onOpen(kind, item, event.currentTarget)}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {label}
    </Button>
  );
  return (
    <>
      {summary && <p>{summary}</p>}
      {escalated && (
        <p className="flex gap-2 font-medium text-[#b91c1c]">
          <CircleArrowUp className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {escalated}
        </p>
      )}
      {item.reason === "NOT_ARRIVED_REVIEW" && <NotArrivedFacts item={item} now={now} />}
      {targets.length > 0 && (
        <div className="space-y-2">
          <p className="font-semibold">Quem chamar</p>
          <ol aria-label="Quem chamar" className="space-y-4">
            {targets.map((target, i) => (
              <CallRow
                key={target.side}
                target={target}
                place={targets.length > 1 ? i + 1 : null}
                vacancyId={item.vacancyId}
              />
            ))}
          </ol>
          {afterwards && <p>{afterwards}</p>}
        </div>
      )}
      {clock && (
        <p className={`flex gap-2 ${clock.late ? "text-[#b91c1c]" : ""}`}>
          <ClockIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {clock.late ? clock.text.replace(LATE_NEWS, "A empresa espera notícia") : clock.text}
        </p>
      )}
      <p className="text-[#525252]">
        {`Contatos registrados: ${item.contactsCount || "nenhum"}`}
      </p>
      <div className="flex flex-wrap gap-2">
        {can.assume && onAssume && <AssumeButton onAssume={onAssume} />}
        {can.keep && button("prestart-keep", "Manter o freelancer", UserRoundCheck, true)}
        {can.approve && button("approve", "Aprovar em nome da empresa", ShieldCheck, true)}
        {can.messages && button("messages", "Mensagens prontas", MessageSquareText)}
        {can.tools && button("tools", TOOL_NAMES[item.reason]?.label ?? "Ações da vaga", Wrench)}
        {can.contact && button("contact", "Registrar contato", PhoneCall)}
      </div>
    </>
  );
}

/** O começo da frase da Fila quando a hora da notícia passou ("Notícia atrasada há 10 min"). */
const LATE_NEWS = "Notícia atrasada";

const SIDES = {
  PROVIDER: { title: "Freelancer", the: "o freelancer" },
  COMPANY: { title: "Empresa", the: "a empresa" },
};

/** Quem, o número escrito e os dois jeitos de falar. */
function CallRow({
  target,
  place,
  vacancyId,
}: {
  target: CallTarget;
  place: number | null;
  vacancyId: string;
}) {
  const { title, the } = SIDES[target.side];
  const who = target.name ?? the;
  // Número que não é de celular nem fixo com DDD: sem conversa para abrir.
  const chat = whatsappLink(target.phone, target.message);
  return (
    <li className="space-y-1">
      <p className="font-medium">{[place, title, target.name].filter(Boolean).join(" · ")}</p>
      {target.phone ? (
        <>
          <p>{formatPhoneBr(target.phone)}</p>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" className={TOUCH}>
              <a href={telHref(target.phone)} aria-label={`Ligar para ${who}`}>
                <Phone className="h-4 w-4" aria-hidden="true" />
                Ligar
              </a>
            </Button>
            {chat && (
              <Button asChild variant="outline" className={TOUCH}>
                <a
                  href={chat}
                  target="_blank"
                  rel="noopener"
                  aria-label={`WhatsApp de ${who} (abre em outra aba)`}
                >
                  <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                  WhatsApp
                </a>
              </Button>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="text-[#525252]">Sem telefone no cadastro.</p>
          <NewTabLink href={`/jobs?vaga=${encodeURIComponent(vacancyId)}`} label="Abrir a vaga" />
        </>
      )}
      {target.hint && <p className="text-[#525252]">{target.hint}</p>}
    </li>
  );
}

interface ToolDialogProps {
  kind: ToolDialog;
  /** O retrato do clique: vale se o caso não puder ser relido. */
  item: SupportCaseDetail;
  onContact: () => void;
  onClose: () => void;
}

/** Os quadros da Fila, como ela os abre: com o caso de agora. */
function ToolDialogs({ kind, item, onContact, onClose }: ToolDialogProps) {
  const current = useSupportCase(item.id).data ?? item;
  switch (kind) {
    case "messages":
      return <MessagesDialog caseId={item.id} onClose={onClose} />;
    case "contact":
      return (
        <RecordContactDialog
          caseId={item.id}
          // Com mais de um para chamar, a pessoa diz com quem falou.
          person={callPlan(current, new Date()).targets.length > 1 ? null : undefined}
          onRecorded={onContact}
          onClose={onClose}
        />
      );
    case "tools": {
      const tool = TOOL_NAMES[item.reason];
      return (
        <CaseToolsDialog item={current} title={tool?.label} first={tool?.first} onClose={onClose} />
      );
    }
    case "prestart-keep":
      return <PrestartKeepDialog item={current} onClose={onClose} />;
    case "approve":
      return (
        <ApproveOnBehalfDialog
          vacancyId={item.vacancyId}
          requestId={item.reserveApproval?.requestId ?? null}
          tzShiftMinutes={item.tzShiftMinutes}
          onClose={onClose}
        />
      );
  }
}

/** O prazo da notícia só vem na lista da Fila, que se relê de 30 em 30 s: só com o quadro aberto. */
function MessagesDialog({ caseId, onClose }: { caseId: string; onClose: () => void }) {
  const { user } = useAuth();
  const { data } = useSupportCases("open", true);
  return (
    <CaseMessagesDialog
      caseId={caseId}
      myName={user?.name ?? null}
      firstNewsMinutes={data?.firstNewsMinutes ?? 30}
      onClose={onClose}
    />
  );
}
