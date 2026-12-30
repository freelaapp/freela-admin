"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Clock, ExternalLink } from "lucide-react";

import { Button } from "@/components/ui/button";
import { plural } from "@/modules/admin/application/cases-presentation";
import type { BatchLine, BatchRun } from "@/modules/admin/application/use-case-batch";
import type { CaseBatchItem, CaseBatchKind } from "@/modules/admin/infrastructure/case-batch-api";
import { cn } from "@/lib/utils";

import { FOCUS, LINK_BUTTON, TOUCH } from "../../_components/case-states";

const nameOf = (item: CaseBatchItem) => item.personName ?? "Ninguém identificado";
const whereOf = (item: CaseBatchItem) =>
  [item.companyName, item.vacancyTitle, item.whenLabel].filter(Boolean).join(" · ");

/** Em outra aba: aqui se perderiam as marcas ou o resultado. */
function CaseLink({ item }: { item: CaseBatchItem }) {
  return (
    <Link
      href={`/casos/${encodeURIComponent(item.caseId)}`}
      target="_blank"
      rel="noopener"
      className={`${LINK_BUTTON} shrink-0 gap-1`}
    >
      Abrir<span className="sr-only"> o caso de {nameOf(item)} (abre em outra aba)</span>
      <ExternalLink className="h-4 w-4" aria-hidden="true" />
    </Link>
  );
}

export interface BatchListProps {
  items: CaseBatchItem[];
  total: number;
  /** Há mais do que `total`. */
  hasMore: boolean;
  /** As pendências marcadas (`signalId`). */
  marked: ReadonlySet<string>;
  onChange: (marked: Set<string>) => void;
}

/** Quem dá para resolver junto. Abre com nada marcado: entra só quem a pessoa marcar. */
export function BatchList({ items, total, hasMore, marked, onChange }: BatchListProps) {
  const all = marked.size === items.length;
  const toggle = (id: string) => {
    const next = new Set(marked);
    if (!next.delete(id)) next.add(id);
    onChange(next);
  };
  return (
    <div className="space-y-2">
      {(hasMore || total > items.length) && (
        <p className="text-[#525252]">
          {`Mostrando os ${items.length} mais antigos de ${total}${hasMore ? " ou mais" : ""}. `}
          Os outros aparecem depois que você resolver estes.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          variant="outline"
          className={TOUCH}
          onClick={() => onChange(new Set(all ? [] : items.map((i) => i.signalId)))}
        >
          {all ? "Desmarcar todos" : "Marcar todos desta lista"}
        </Button>
        <p aria-live="polite">{`${marked.size} de ${items.length} marcados`}</p>
      </div>
      <ul aria-label="Quem dá para resolver junto" className="space-y-2">
        {items.map((item) => (
          <li
            key={item.signalId}
            className="flex items-start gap-3 rounded-lg border border-[#e5e5e5] pr-3 has-[:checked]:border-[#1d1d1b]"
          >
            <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer gap-3 p-3">
              <input
                type="checkbox"
                className={cn("mt-1 h-4 w-4 shrink-0 accent-[#1d1d1b]", FOCUS)}
                checked={marked.has(item.signalId)}
                onChange={() => toggle(item.signalId)}
              />
              <span className="min-w-0">
                <span className="block font-semibold">{nameOf(item)}</span>
                <span className="block text-[#525252]">{whereOf(item)}</span>
                <span className="block">{item.waited}</span>
              </span>
            </label>
            <CaseLink item={item} />
          </li>
        ))}
      </ul>
    </div>
  );
}

const LINE_ICON = {
  waiting: { Icon: Clock, color: "text-[#525252]" },
  done: { Icon: CheckCircle2, color: "text-[#166534]" },
  failed: { Icon: AlertTriangle, color: "text-[#b91c1c]" },
} satisfies Record<BatchLine["state"], unknown>;

/** O que foi feito, e não "caso resolvido": o caso pode ter outra pendência aberta. */
const DONE: Record<CaseBatchKind, (n: number) => string> = {
  NO_CONTEST: (n) => plural(n, "falta decidida", "faltas decididas"),
  TALK_WAITED: (n) => plural(n, "suspensão tirada", "suspensões tiradas"),
};

export interface BatchResultProps {
  run: BatchRun;
  onRetry: () => void;
  /** Volta para a lista do lote, lida de novo. */
  onReload: () => void;
}

/** O envio, linha a linha. O que não deu certo sobe quando termina, com o motivo da API. */
export function BatchResult({ run, onRetry, onReload }: BatchResultProps) {
  const { lines, sending } = run;
  // O formulário sumiu, ou o botão: o foco vem para o título, que é o que mudou.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
  }, [sending]);

  const done = lines.filter((l) => l.state === "done").length;
  const all = DONE[run.kind](lines.length);
  let heading = done === lines.length ? `Pronto: ${all}.` : `${done} de ${all}.`;
  if (sending) heading = "Enviando…";
  const shown = sending
    ? lines
    : [...lines].sort((a, b) => Number(b.state === "failed") - Number(a.state === "failed"));

  return (
    <div className="space-y-3">
      <h2 ref={title} tabIndex={-1} className={`rounded text-lg font-semibold ${FOCUS}`}>
        {heading}
      </h2>
      <p aria-live="polite">{sending && `${run.sent} de ${run.total}`}</p>
      {sending && <p>Fique nesta tela até terminar. Se sair agora, os que faltam não são enviados.</p>}
      {!sending && run.kind === "TALK_WAITED" && done > 0 && (
        <p>Se a falta ainda não foi decidida, o caso continua em Punição.</p>
      )}
      {run.problem && (
        <p role="alert" className="text-[#b91c1c]">
          {run.problem}
        </p>
      )}
      {!sending && (
        <div className="flex flex-wrap gap-2">
          {lines.some((l) => l.canRetry) && (
            <Button variant="secondary" className={TOUCH} onClick={onRetry}>
              Tentar de novo os que falharam
            </Button>
          )}
          <Button variant="outline" className={TOUCH} onClick={onReload}>
            Ver o que falta
          </Button>
        </div>
      )}
      <ul aria-label="Resultado" className="divide-y divide-[#e5e5e5]">
        {shown.map(({ item, state, message }) => {
          const { Icon, color } = LINE_ICON[state];
          return (
            <li key={item.signalId} className="flex items-start gap-3 py-2">
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${color}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p>
                  <span className="font-semibold">{nameOf(item)}</span>{" "}
                  <span className="text-[#525252]">{whereOf(item)}</span>
                </p>
                <p className={state === "failed" ? color : "text-[#525252]"}>
                  {message ?? "Esperando a vez."}
                </p>
              </div>
              {/* No que deu certo também: é dentro do caso que se desfaz. */}
              {state !== "waiting" && <CaseLink item={item} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
