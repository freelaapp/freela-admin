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
} from "@/modules/admin/application/cases-presentation";
import { useCase, useCaseWrites, useListedCase } from "@/modules/admin/application/use-cases";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import type { CaseDetail, CaseListItem } from "@/modules/admin/infrastructure/cases-api";
import { useAuth } from "@/modules/auth/application/use-auth";

import {
  CasesError,
  CasesUnavailable,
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
import { QueueTools, useQueueContact, useQueueSignals } from "./_components/queue-tools";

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
    <h1 ref={title} tabIndex={-1} className="font-medium focus:outline-none">
      Não achamos este caso.
    </h1>
  );
}

/** O molde do caso. Com a linha na lista, título, pessoa e empresa já aparecem dela. */
function CaseSkeleton({ item }: { item: CaseListItem | null }) {
  const block = "animate-pulse rounded bg-[#e5e5e5] motion-reduce:animate-none";
  return (
    <div role="status" aria-busy="true" aria-label="Carregando o caso" className="space-y-4 p-4">
      {item ? (
        <>
          <h1 className="text-xl font-bold text-[#1d1d1b]">{item.title}</h1>
          <p className="text-sm text-[#525252]">
            {[item.person?.name, item.company?.name].filter(Boolean).join(" · ")}
          </p>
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
  const queueCaseId = useQueueContact(queueSignals);
  const [seed, setSeed] = useState<NoteSeed | null>(null);
  // Decidi aqui: o "Pronto" da decisão já diz o resultado e tem o próprio "Próximo caso".
  const [decided, setDecided] = useState(false);
  const item = data.case;
  const pending = data.pendingDecision;
  const companyFilterHref = item.company
    ? `/casos${filtersToQuery({ ...DEFAULT_CASE_FILTERS, companyUserId: item.company.contractorUserId })}`
    : null;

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
        onAssume={writes.assume}
        onReload={writes.reload}
      />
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
      <QueueTools signals={queueSignals} readAt={readAt} onReload={writes.reload} />
      <CaseFacts
        data={data}
        queueCaseId={queueCaseId}
        onContact={writes.contact}
        onReload={writes.reload}
        onWriteNote={(text) => setSeed((old) => ({ text, key: (old?.key ?? 0) + 1 }))}
      />
      <SourceNotices sources={data.sources} />
      {pending && <PendingNotice pending={pending} />}
      {data.stages.map((stage) => (
        <CaseStage
          key={stage.stage}
          stage={stage}
          isCurrent={stage.stage === item.stage}
          deciding={pending !== null}
        >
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
            onDecided={() => setDecided(true)}
          />
        </CaseStage>
      ))}
      <NoteForm caseId={item.id} onSubmit={writes.note} onReload={writes.reload} seed={seed} />
      <CaseTimeline items={data.timeline} truncated={data.timelineTruncated} />
    </article>
  );
}
