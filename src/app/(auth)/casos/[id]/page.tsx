"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";

import {
  DEFAULT_CASE_FILTERS,
  filtersFromParams,
  filtersToQuery,
  hourLabel,
  isCaseId,
  isCasesUnavailable,
  isUnreadableCase,
  caseTitle,
  stageModeOf,
  whoLabel,
} from "@/modules/admin/application/cases-presentation";
import { isActive } from "@/modules/admin/application/support-queue-presentation";
import { useCase, useCaseWrites, useListedCase } from "@/modules/admin/application/use-cases";
import {
  useAssumeSupportCase,
  useSupportCase,
} from "@/modules/admin/application/use-support-cases";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import type {
  CaseDetail,
  CaseGroup,
  CaseListItem,
  CaseSignal,
} from "@/modules/admin/infrastructure/cases-api";
import { useAuth } from "@/modules/auth/application/use-auth";

import {
  CasesError,
  CasesUnavailable,
  FOCUS,
  LINK_BUTTON,
  Notice,
  SourceNotices,
} from "../_components/case-states";
import { CaseFacts } from "./_components/case-facts";
import { CaseHeader } from "./_components/case-header";
import { CaseStage } from "./_components/case-stage";
import { CaseTimeline } from "./_components/case-timeline";
import { DecisionPanel } from "./_components/decision-panel";
import { NoteForm, type NoteSeed } from "./_components/note-form";
import { PersonHistory } from "./_components/person-history";
import {
  NewTabLink,
  OLD_SCREEN,
  QueueTools,
  useQueueContact,
  useQueueSignals,
} from "./_components/queue-tools";

/**
 * O caso aberto: quem e o quê, o que cada lado disse, o que falta, a decisão e o histórico. A chave
 * por código faz nota, contato, avisos e a decisão começada não passarem para o outro caso.
 */
export default function CasePage() {
  const { id } = useParams<{ id: string }>();
  return <CaseScreen key={id} id={id} />;
}

function CaseScreen({ id }: { id: string }) {
  const searchParams = useSearchParams();
  const valid = isCaseId(id);
  const query = useCase(id, valid);
  const listed = useListedCase(id);
  // A vizinha é guardada: se o caso sai da lista, o "Próximo caso" continua sabendo qual era.
  const nextRef = useRef<CaseListItem | null>(null);
  if (listed) nextRef.current = listed.next;

  const filters = filtersFromParams(searchParams);
  const backHref = `/casos${filtersToQuery(filters)}`;
  const caseHref = (caseId: string) =>
    `/casos/${encodeURIComponent(caseId)}${filtersToQuery(filters)}`;

  if (!valid || apiErrorOf(query.error).code === "CASE_NOT_FOUND") {
    return (
      <div className="space-y-2 p-4 text-sm text-[#1d1d1b]">
        <NotFoundTitle />
        <Link href={backHref} className={LINK_BUTTON}>
          Voltar para a lista
        </Link>
      </div>
    );
  }
  if (isCasesUnavailable(query.error)) {
    return (
      <div className="p-4">
        <CasesUnavailable />
      </div>
    );
  }
  if (!query.data && isUnreadableCase(query.error)) {
    return (
      <>
        <CasesError
          text="Não conseguimos ler este caso. Avise quem cuida do sistema."
          onRetry={() => void query.refetch()}
        />
        <Link href={backHref} className={`${LINK_BUTTON} px-4 text-sm`}>
          Voltar para a lista
        </Link>
      </>
    );
  }
  if (!query.data) {
    return query.isError ? (
      <CasesError
        text="Não conseguimos abrir o caso. Confira a conexão e toque em Tentar de novo."
        onRetry={() => void query.refetch()}
      />
    ) : (
      <CaseSkeleton item={listed?.item ?? null} />
    );
  }

  return (
    <CaseContent
      data={query.data}
      backHref={backHref}
      nextHref={nextRef.current ? caseHref(nextRef.current.id) : null}
      readAt={query.dataUpdatedAt}
      stale={query.isError}
      onRetry={() => void query.refetch()}
    />
  );
}

/** O título da tela de caso não achado: quem usa leitor de tela cai nele. */
function NotFoundTitle() {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, []);
  return (
    <>
      <h1 ref={title} tabIndex={-1} className={`rounded font-medium ${FOCUS}`}>
        Não achamos este caso, ou ele é de uma área que você não acessa.
      </h1>
      <p>Peça a quem mandou o link ou volte para a lista.</p>
    </>
  );
}

/** O molde do caso. Com a linha na lista, título, pessoa e empresa já aparecem dela. */
function CaseSkeleton({ item }: { item: CaseListItem | null }) {
  const block = "animate-pulse rounded bg-[#e5e5e5] motion-reduce:animate-none";
  return (
    <div role="status" aria-busy="true" aria-label="Carregando o caso" className="space-y-4 p-4">
      {item ? (
        <>
          <h1 className="text-xl font-bold [overflow-wrap:anywhere] text-[#1d1d1b]">
            {caseTitle(item)}
          </h1>
          <p className="text-sm text-[#525252]">{whoLabel(item)}</p>
        </>
      ) : (
        <div className={`h-6 w-3/4 ${block}`} />
      )}
      {[0, 1, 2].map((i) => (
        <div key={i} className={`h-20 ${block}`} />
      ))}
      <div className={`h-32 ${block}`} />
    </div>
  );
}

const SLOW_MS = 6 * 60_000;

/** A decisão que alguém está aplicando. Depois de 6 minutos, avisa que o sistema confere sozinho. */
function PendingNotice({ pending }: { pending: NonNullable<CaseDetail["pendingDecision"]> }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const left = new Date(pending.at).getTime() + SLOW_MS - Date.now();
    setSlow(left <= 0);
    if (left <= 0) return;
    const timer = setTimeout(() => setSlow(true), left);
    return () => clearTimeout(timer);
  }, [pending.at]);
  return (
    <Notice>
      Uma decisão está sendo aplicada desde {hourLabel(pending.at)}, por{" "}
      {pending.mine ? "você" : pending.byName}. Esta tela se atualiza sozinha.
      {slow && (
        <p>
          Está demorando mais que o normal. O sistema confere sozinho; não decida em outra tela
          enquanto isso.
        </p>
      )}
    </Notice>
  );
}

/** O que estava aberto e apareceu fechado na releitura. */
function useJustSolved(data: CaseDetail): string[] {
  const open = useRef<Set<string> | null>(null);
  const [solved, setSolved] = useState<string[]>([]);
  useEffect(() => {
    const signals = data.stages.flatMap((s) => s.signals);
    const closed = signals.filter((s) => s.state === "CLOSED" && open.current?.has(s.id));
    open.current = new Set(signals.filter((s) => s.state === "OPEN").map((s) => s.id));
    if (closed.length > 0) {
      setSolved(closed.map((s) => (s.outcomeLabel ? `Resolvido: ${s.outcomeLabel}.` : "Resolvido.")));
    }
  }, [data]);
  return solved;
}

/** A frase quando a Fila não ficou com quem pegou o caso, ou nulo se não há nada a fazer lá. */
function queueAssumeProblem(err: unknown): string | null {
  const { code, message } = apiErrorOf(err);
  // As "Ferramentas da vaga" já dizem que a Fila fechou esta parte ou está desligada.
  if (code === "SUPPORT_CASE_CLOSED" || code === "FEATURE_DISABLED") return null;
  // A Fila não troca de pessoa: "toque em Assumir" não daria em nada.
  if (code === "SUPPORT_CASE_ALREADY_ASSUMED") {
    const who = message ? ` ${message}` : "";
    return `Você pegou o caso, mas a vaga continua com outra pessoa.${who} Avise que agora é com você.`;
  }
  return "Você pegou o caso, mas a vaga não ficou no seu nome. Toque em Assumir esta vaga.";
}

/**
 * Pegar o caso também na Fila: a aba grava só nas tabelas dela, e a Fila continuaria dizendo que
 * ninguém assumiu. `problems` traz a frase de cada pendência em que não deu, e `sending`, as que
 * ainda esperam a resposta de "Pegar para mim", pelo código da Fila.
 */
function useQueueAssume(signals: CaseSignal[]) {
  const { mutateAsync } = useAssumeSupportCase();
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [sending, setSending] = useState<string[]>([]);
  const assume = async (sourceId: string) => {
    setProblems((old) => ({ ...old, [sourceId]: "" }));
    try {
      await mutateAsync(sourceId);
    } catch (err) {
      const text = queueAssumeProblem(err);
      if (text) setProblems((old) => ({ ...old, [sourceId]: text }));
    }
  };
  const assumeAll = () => {
    const ids = signals.map((s) => s.sourceId);
    setSending(ids);
    for (const id of ids) {
      void assume(id).then(() => setSending((old) => old.filter((other) => other !== id)));
    }
  };
  return { assume, assumeAll, problems, sending };
}

interface QueueAssumeNoticeProps {
  /** O código do caso na Fila. */
  queueCaseId: string;
  text: string;
  linkLabel: string;
  myAdminId: string | null;
}

/** Sai sozinho quando a Fila passa para a pessoa ou fecha a parte dela. */
function QueueAssumeNotice(props: QueueAssumeNoticeProps) {
  const { queueCaseId, text, linkLabel, myAdminId } = props;
  const { data } = useSupportCase(queueCaseId);
  const mine = !!myAdminId && data?.assignedTo?.adminId === myAdminId;
  if (mine || (data && !isActive(data))) return null;
  return (
    <Notice>
      <p>{text}</p>
      <NewTabLink
        href={`/fila-do-suporte?caso=${encodeURIComponent(queueCaseId)}`}
        label={linkLabel}
      />
    </Notice>
  );
}

/** O alto da etapa, com o foco: o caso aberto rola dentro do painel, e não a página. */
function goToStage(stage: CaseGroup) {
  const heading = document.getElementById(`etapa-${stage}`);
  heading?.scrollIntoView?.({ block: "start" });
  heading?.focus({ preventScroll: true });
}

/** Há resposta a dar nesta etapa agora: aqui, ou na tela que o link abre. */
function canGoDecide(data: CaseDetail): boolean {
  const { stage: current, tab } = data.case;
  const stage = data.stages.find((s) => s.stage === current);
  if (tab !== "TO_DO" || data.pendingDecision || stage?.state !== "OPEN") return false;
  return ["decide", "locked", "today"].includes(stageModeOf(stage));
}

interface ContentProps {
  data: CaseDetail;
  backHref: string;
  nextHref: string | null;
  /** A hora do que está na tela. */
  readAt: number;
  /** A releitura falhou. */
  stale: boolean;
  onRetry: () => void;
}

function CaseContent({ data, backHref, nextHref, readAt, stale, onRetry }: ContentProps) {
  const { user } = useAuth();
  const writes = useCaseWrites(data.case.id);
  const solved = useJustSolved(data);
  const queueSignals = useQueueSignals(data);
  const queueContact = useQueueContact(queueSignals);
  const queueAssume = useQueueAssume(queueSignals);
  const [seed, setSeed] = useState<NoteSeed | null>(null);
  // Decidi aqui: o "Pronto" da decisão já diz o resultado e tem o próprio "Próximo caso".
  const [decided, setDecided] = useState(false);
  // O resultado sobe para o alto do caso: embaixo, a etapa seguinte aparecia antes dele.
  const [resultSlot, setResultSlot] = useState<HTMLElement | null>(null);
  const item = data.case;
  const pending = data.pendingDecision;
  const mine = !!user && item.owner?.adminId === user.id;
  // Sem esperar a Fila: o caso já é da pessoa, e uma Fila lenta não pode segurar o botão.
  const assume = async (takeOver: boolean) => {
    const problem = await writes.assume(takeOver);
    if (!problem) queueAssume.assumeAll();
    return problem;
  };
  // O contato da Fila só dá dono lá. Sem dono aqui, o caso fica com quem ligou, como no contato do
  // próprio caso. Se falhar, o contato continua gravado e "Pegar para mim" continua na tela.
  const ownAfterContact = () => {
    if (!item.owner) void writes.assume(false);
  };
  const companyFilterHref = item.company
    ? `/casos${filtersToQuery({ ...DEFAULT_CASE_FILTERS, companyUserId: item.company.contractorUserId })}`
    : null;

  const facts = (
    <CaseFacts
      data={data}
      queueCaseId={queueContact.caseId}
      calledAbove={queueContact.sides}
      onContact={writes.contact}
      onQueueContact={ownAfterContact}
      onReload={writes.reload}
      onWriteNote={(text) => setSeed((old) => ({ text, key: (old?.key ?? 0) + 1 }))}
    />
  );
  const talk = item.stage === "CONVERSATION";

  return (
    <article className="mx-auto max-w-5xl break-words text-sm text-[#1d1d1b]">
      {stale && (
        <Notice>
          Não conseguimos atualizar. Você está vendo o caso de {hourLabel(readAt)}.{" "}
          <button type="button" className={LINK_BUTTON} onClick={onRetry}>
            Tentar de novo
          </button>
        </Notice>
      )}
      <CaseHeader
        data={data}
        myAdminId={user?.id ?? null}
        backHref={backHref}
        companyFilterHref={companyFilterHref}
        onGoDecide={canGoDecide(data) ? () => goToStage(item.stage) : null}
        onAssume={assume}
        onReload={writes.reload}
      />
      <div ref={setResultSlot} />
      <div role="status">
        {queueSignals
          .filter((s) => queueAssume.problems[s.sourceId])
          .map((s) => (
            <QueueAssumeNotice
              key={s.id}
              queueCaseId={s.sourceId}
              text={queueAssume.problems[s.sourceId]}
              linkLabel={queueSignals.length > 1 ? `${OLD_SCREEN}: ${s.label}` : OLD_SCREEN}
              myAdminId={user?.id ?? null}
            />
          ))}
      </div>
      <div role="status">
        {solved.length > 0 && !decided && (
          <div className="space-y-1 border-t border-[#e5e5e5] bg-[#f7f7f7] p-4">
            <p>{solved.join(" ")}</p>
            {item.tab === "CLOSED" && (
              <Link href={nextHref ?? backHref} className={LINK_BUTTON}>
                {nextHref ? "Próximo caso" : "Voltar para a lista"}
              </Link>
            )}
          </div>
        )}
      </div>
      <QueueTools
        signals={queueSignals}
        readAt={readAt}
        onAssume={mine ? queueAssume.assume : null}
        assuming={queueAssume.sending}
        onContact={ownAfterContact}
        onReload={writes.reload}
      />
      {/* Num pedido de suporte, a mensagem da pessoa vem primeiro. */}
      {!talk && facts}
      <SourceNotices sources={data.sources} now={new Date()} inCase />
      {pending && <PendingNotice pending={pending} />}
      {data.stages.map((stage) => (
        <CaseStage
          key={stage.stage}
          stage={stage}
          isCurrent={stage.stage === item.stage}
          deciding={pending !== null}
        >
          {stage.stage === "PENALTY" && <PersonHistory signals={stage.signals} />}
          <DecisionPanel
            caseId={item.id}
            version={item.version}
            stage={stage}
            pending={pending !== null}
            personName={item.person?.name ?? null}
            facts={data.facts}
            links={data.links}
            nextHref={nextHref}
            listHref={backHref}
            resultSlot={resultSlot}
            onDecided={() => setDecided(true)}
          />
        </CaseStage>
      ))}
      {talk && facts}
      <NoteForm caseId={item.id} onSubmit={writes.note} onReload={writes.reload} seed={seed} />
      <CaseTimeline items={data.timeline} truncated={data.timelineTruncated} />
    </article>
  );
}
