"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ExternalLink } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  caseTitle,
  dueLabel,
  momentLabel,
  ownerSince,
  whoLabel,
  type CaseProblem,
} from "@/modules/admin/application/cases-presentation";
import type { CaseDetail } from "@/modules/admin/infrastructure/cases-api";

import { FOCUS, LINK_BUTTON, ProblemNotice, TOUCH } from "../../_components/case-states";
import { useTabTitle } from "../../_components/use-tab-title";

export interface CaseHeaderProps {
  data: CaseDetail;
  myAdminId: string | null;
  backHref: string;
  companyFilterHref: string | null;
  /** Leva à etapa da decisão. Nulo quando não há o que decidir aqui agora. */
  onGoDecide: (() => void) | null;
  onAssume: (takeOver: boolean) => Promise<CaseProblem | null>;
  onReload: () => void;
}

const SECTION = "space-y-2 p-4";

/** Título, quem, o que fazer agora, a situação, o dono ("Pegar para mim") e os links do caso. */
export function CaseHeader(props: CaseHeaderProps) {
  const { data, myAdminId, backHref, companyFilterHref, onGoDecide, onAssume, onReload } = props;
  const item = data.case;
  const title = useRef<HTMLHeadingElement>(null);
  // Só ao abrir o caso: a releitura automática não pode tirar o foco de onde a pessoa está.
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, [item.id]);

  // Vários casos abertos em abas: cada aba do navegador diz qual é o seu.
  const heading = caseTitle(item);
  const tabTitle = [heading, item.person?.name ?? item.company?.name, "Casos"]
    .filter(Boolean)
    .join(" · ");
  useTabTitle(tabTitle);

  const [asking, setAsking] = useState(false);
  const [assuming, setAssuming] = useState(false);
  const [problem, setProblem] = useState<CaseProblem | null>(null);
  const [taken, setTaken] = useState(false);
  const busy = useRef(false);
  // O botão desligado perde o foco (e costuma sumir): ao terminar, ele vai para o título; na falha,
  // volta ao botão, se ainda existir. Se a pessoa já saiu dali, fica onde está.
  const clicked = useRef<HTMLButtonElement | null>(null);
  const succeeded = useRef(false);
  useEffect(() => {
    const button = clicked.current;
    if (assuming || !button) return;
    clicked.current = null;
    const active = document.activeElement;
    if (active !== document.body && active !== button) return;
    const target = !succeeded.current && button.isConnected ? button : title.current;
    target?.focus({ preventScroll: true });
  }, [assuming]);
  const assume = async (takeOver: boolean, button: HTMLButtonElement) => {
    if (busy.current) return;
    busy.current = true;
    clicked.current = button;
    setAssuming(true);
    const failed = await onAssume(takeOver);
    succeeded.current = !failed;
    busy.current = false;
    setAssuming(false);
    setProblem(failed);
    setAsking(false);
    setTaken(!failed);
  };

  const conflict = problem?.code === "CASE_ALREADY_ASSUMED" ? problem : null;
  const mine = !!item.owner && item.owner.adminId === myAdminId;
  const other = item.owner && !mine ? item.owner : null;
  const closed = item.tab === "CLOSED";
  const since = item.owner ? ownerSince(data.timeline, item.owner.name) : null;
  const sinceText = since ? ` desde ${momentLabel(since, new Date())}` : "";
  const owner = !item.owner
    ? "Sem responsável"
    : mine
      ? `Com você${sinceText}`
      : `Com ${item.owner.name}${sinceText}`;
  const situation =
    closed && item.closed
      ? item.closed.label
      : item.tab === "WAITING" && item.waiting
        ? item.waiting.label
        : dueLabel(item);
  const overdue = !closed && !!item.due?.overdue;
  const tags = [
    item.isLegacy ? "Antigo" : null,
    item.reopenCount === 1 ? "Reaberto" : null,
    item.reopenCount > 1 ? `Reaberto ${item.reopenCount} vezes` : null,
  ].filter((tag): tag is string => tag !== null);
  const who = whoLabel(item);
  const takeName = conflict?.ownerName ?? other?.name ?? "quem está com ele";

  return (
    <header className={SECTION}>
      <Link href={backHref} className={`${LINK_BUTTON} gap-1 xl:hidden`}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Voltar para a lista
      </Link>
      <h1
        ref={title}
        tabIndex={-1}
        className={`rounded text-xl font-bold [overflow-wrap:anywhere] ${FOCUS}`}
      >
        {heading}
      </h1>
      {who && <p className="text-[#525252]">{who}</p>}
      {!closed && item.nextAction && (
        <p className="flex gap-2 text-base font-semibold">
          <ArrowRight className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{item.nextAction}</span>
        </p>
      )}
      {!closed && item.also && <p>{item.also}</p>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p>
          <span className={overdue ? "text-[#b91c1c]" : undefined}>{situation}</span>
          {!(closed && !item.owner) && ` · ${owner}`}
        </p>
        {onGoDecide && (
          <Button variant="secondary" className={TOUCH} onClick={onGoDecide}>
            Ir para a decisão
          </Button>
        )}
        {!closed && !item.owner && !conflict && (
          <Button variant="outline" className={TOUCH} disabled={assuming} onClick={(event) => assume(false, event.currentTarget)}>
            {assuming ? "Registrando…" : "Pegar para mim"}
          </Button>
        )}
        {!closed && other && !asking && !conflict && (
          <Button variant="outline" className={TOUCH} onClick={() => setAsking(true)}>
            Pegar de {other.name}
          </Button>
        )}
      </div>
      {!mine && (asking || conflict) && (
        <div className="space-y-2 rounded-lg bg-[#f7f7f7] p-3">
          <p>
            {conflict?.text ?? `${takeName} está com este caso${sinceText}.`} Quem está com o caso
            não recebe aviso. A troca fica no histórico.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" className={TOUCH} disabled={assuming} onClick={(event) => assume(true, event.currentTarget)}>
              {assuming ? "Registrando…" : `Pegar de ${takeName}`}
            </Button>
            <Button
              variant="outline"
              className={TOUCH}
              onClick={() => {
                setAsking(false);
                setProblem(null);
              }}
            >
              Deixar como está
            </Button>
          </div>
        </div>
      )}
      <ProblemNotice problem={conflict ? null : problem} onReload={onReload} />
      <p role="status" className="sr-only">
        {taken ? "Este caso está com você." : ""}
      </p>
      {tags.length > 0 && (
        <p className="flex flex-wrap gap-1">
          {tags.map((tag) => (
            <span key={tag} className="rounded bg-[#e5e5e5] px-1.5">
              {tag}
            </span>
          ))}
        </p>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {data.links.map((link) => (
          <Link
            key={link.path}
            href={link.path}
            target="_blank"
            rel="noopener"
            className={`${LINK_BUTTON} gap-1`}
          >
            {link.label}
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only"> (abre em outra aba)</span>
          </Link>
        ))}
        {companyFilterHref && (
          <Link href={companyFilterHref} className={LINK_BUTTON}>
            Ver os casos desta empresa
          </Link>
        )}
      </div>
      {item.kind === "SHIFT" && !item.person && (
        <p className="rounded-lg bg-[#fffbeb] p-3">
          Não sabemos quem estava nesta vaga. Dá para ligar e anotar, mas não dá para decidir até o
          sistema achar a pessoa.
        </p>
      )}
    </header>
  );
}
