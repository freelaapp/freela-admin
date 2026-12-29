"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { hourLabel } from "@/modules/admin/application/occurrences-presentation";
import { normalizeText } from "@/modules/admin/application/search-text";
import { dayLabel, shortDate } from "@/modules/admin/application/suspensions-presentation";
import {
  isContestReplyEnabled,
  useContestedInfractions,
  useResolveInfraction,
} from "@/modules/admin/application/use-contested-infractions";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import {
  CONTESTED_LIMIT,
  type ContestedInfraction,
  type InfractionDecision,
} from "@/modules/admin/infrastructure/infractions-api";

const NOTE_MIN = 10;
const NOTE_MAX = 1000;
const NO_ANSWER_TEXT =
  "Não tivemos resposta. Toque em Atualizar para ver se ficou registrado antes de tentar de novo.";
const BOX = "rounded-lg bg-[#f7f7f7] p-4 text-sm text-[#525252]";
const TOUCH = "min-h-11 lg:min-h-9";

const pointsText = (n: number) =>
  n === 0 ? "não perdeu pontos" : `perdeu ${n} ${n === 1 ? "ponto" : "pontos"}`;

const theNPoints = (n: number) => (n === 1 ? "o 1 ponto" : `os ${n} pontos`);

function matches(item: ContestedInfraction, q: string): boolean {
  const term = normalizeText(q);
  if (!term) return true;
  const hay = [
    item.name,
    item.email,
    item.vacancy?.companyName,
    item.vacancy?.title,
    item.justification,
  ];
  if (hay.some((v) => v && normalizeText(v).includes(term))) return true;
  const digits = term.replace(/\D/g, "");
  return digits.length >= 3 && Boolean(item.phone?.replace(/\D/g, "").includes(digits));
}

function vacancyText(vacancy: NonNullable<ContestedInfraction["vacancy"]>): string {
  const when = vacancy.startsAt
    ? `, ${dayLabel(vacancy.startsAt)}, ${hourLabel(vacancy.startsAt)}`
    : "";
  const company = vacancy.companyName ? ` · ${vacancy.companyName}` : "";
  return `${vacancy.title ?? "Serviço não identificado"}${when}${company}`;
}

/**
 * Aba "Contestações" de Ocorrências: as punições que o freelancer contestou, inclusive as que não
 * entram na fila de ocorrências. Funciona com a fila desligada. O "Responder" está pronto e
 * escondido (`isContestReplyEnabled`).
 */
export function ContestedTab({
  enabled,
  highlightId,
  search,
  onClearSearch,
}: {
  enabled: boolean;
  highlightId: string | null;
  search: string;
  onClearSearch: () => void;
}) {
  const list = useContestedInfractions(enabled);
  const canReply = isContestReplyEnabled();
  const [openId, setOpenId] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  if (list.isLoading) {
    return (
      <div className="space-y-2" aria-label="Carregando as contestações" aria-busy="true">
        <Skeleton className="h-24 w-full motion-reduce:animate-none" />
        <Skeleton className="h-24 w-full motion-reduce:animate-none" />
        <Skeleton className="h-24 w-full motion-reduce:animate-none" />
      </div>
    );
  }
  if (!list.data) {
    return (
      <div className={BOX}>
        <p>Não conseguimos carregar as contestações. Confira a conexão e toque em Tentar de novo.</p>
        <Button className={cn("mt-3", TOUCH)} size="sm" variant="outline" onClick={() => list.refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }

  const { items, total, unreadable, notifiesProvider } = list.data;
  const shown = items.filter((item) => matches(item, search));
  const missing = highlightId && !result && !items.some((i) => i.id === highlightId);

  return (
    <div className="space-y-3">
      <p className="text-sm text-[#525252]">
        O freelancer discordou da punição e espera resposta. A mais nova fica em cima.
        {!canReply && " Responder por aqui ainda não está ligado."}
      </p>
      {total !== null && total > CONTESTED_LIMIT && (
        <p className="text-sm text-[#525252]">
          {`Mostrando as ${items.length} mais novas de ${total}.`}
          {canReply && " Responda estas para as outras aparecerem."}
        </p>
      )}
      {list.isError && (
        <p role="status" className={BOX}>
          Não conseguimos atualizar. Você está vendo a lista de antes.
        </p>
      )}
      {result && (
        <p role="status" className="rounded-lg border border-[#e5e5e5] p-3 text-sm font-medium text-[#1d1d1b]">
          {result}
        </p>
      )}
      {missing && (
        <p role="status" className={BOX}>
          Esta contestação já foi respondida ou não está entre as 100 mais novas.
        </p>
      )}
      {unreadable > 0 && (
        <p role="status" className={BOX}>
          {unreadable === 1
            ? "1 contestação não pôde ser mostrada."
            : `${unreadable} contestações não puderam ser mostradas.`}{" "}
          Toque em Atualizar; se continuar, avise quem cuida do sistema.
        </p>
      )}

      {items.length === 0 ? (
        unreadable === 0 && <p className={BOX}>Nenhuma contestação esperando resposta.</p>
      ) : shown.length === 0 ? (
        <div className={BOX}>
          <p>Nenhuma contestação com essa busca.</p>
          <Button className={cn("mt-3", TOUCH)} size="sm" variant="outline" onClick={onClearSearch}>
            Limpar busca
          </Button>
        </div>
      ) : (
        <ul className="space-y-2">
          {shown.map((item) => (
            <ContestedRow
              key={item.id}
              item={item}
              highlighted={item.id === highlightId}
              canReply={canReply && item.inOccurrenceQueue === false}
              replying={openId === item.id}
              notifiesProvider={notifiesProvider}
              onReply={(open) => {
                setOpenId(open ? item.id : null);
                setResult(null);
              }}
              onDone={(message) => {
                setOpenId(null);
                setResult(message);
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function ContestedRow({
  item,
  highlighted,
  canReply,
  replying,
  notifiesProvider,
  onReply,
  onDone,
}: {
  item: ContestedInfraction;
  highlighted: boolean;
  canReply: boolean;
  replying: boolean;
  notifiesProvider: boolean | null;
  onReply: (open: boolean) => void;
  onDone: (message: string) => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!highlighted) return;
    ref.current?.scrollIntoView?.({ block: "center" });
    ref.current?.focus();
  }, [highlighted]);

  return (
    <li
      ref={ref}
      tabIndex={highlighted ? -1 : undefined}
      aria-current={highlighted ? "true" : undefined}
      className={cn(
        "rounded-lg border border-[#e5e5e5] p-3 text-sm text-[#1d1d1b]",
        highlighted && "border-l-4 border-l-[#1d1d1b] bg-[#f7f7f7]",
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="font-semibold">{item.name ?? item.email ?? "—"}</p>
        {item.contestedAt && (
          <p className="text-xs text-[#525252]">{`contestou em ${shortDate(item.contestedAt)}`}</p>
        )}
      </div>
      <p>{`${item.description?.trim() || "Punição sem descrição"} · ${pointsText(item.points)}`}</p>
      {item.vacancy !== undefined && (
        <p className="text-[#525252]">
          {item.vacancy
            ? vacancyText(item.vacancy)
            : "Esta punição não tem vaga de Empresas ligada a ela."}
        </p>
      )}
      <p className="mt-1 whitespace-pre-wrap break-words">
        {item.justification?.trim()
          ? `O que ele disse: “${item.justification.trim()}”`
          : "Ele não escreveu o motivo."}
      </p>
      {item.inOccurrenceQueue ? (
        <Link
          href={`/ocorrencias/${item.id}`}
          className="mt-2 inline-flex min-h-11 items-center font-semibold text-[#8a5300] underline lg:min-h-0"
        >
          Abrir a ocorrência
        </Link>
      ) : canReply && !replying ? (
        <Button className={cn("mt-2", TOUCH)} size="sm" variant="secondary" onClick={() => onReply(true)}>
          Responder
        </Button>
      ) : null}
      {canReply && replying && (
        <ReplyForm
          item={item}
          notifiesProvider={notifiesProvider}
          onCancel={() => onReply(false)}
          onDone={onDone}
        />
      )}
    </li>
  );
}

function ReplyForm({
  item,
  notifiesProvider,
  onCancel,
  onDone,
}: {
  item: ContestedInfraction;
  notifiesProvider: boolean | null;
  onCancel: () => void;
  onDone: (message: string) => void;
}) {
  const mutation = useResolveInfraction();
  const [decision, setDecision] = useState<InfractionDecision | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const n = item.points;
  const noteId = `resposta-${item.id}`;

  const options: Array<{ value: InfractionDecision; label: string; effect: string }> = [
    {
      value: "RESOLVED",
      label: "A punição fica",
      effect:
        n === 0
          ? "Nenhum ponto muda. Se há suspensão, ela continua."
          : `${n === 1 ? "O 1 ponto continua perdido" : `Os ${n} pontos continuam perdidos`}. Se há suspensão, ela continua.`,
    },
    {
      value: "ANNULLED",
      label: "Não foi falta dele",
      effect: `${n === 0 ? "" : `${n === 1 ? "O 1 ponto volta" : `Os ${n} pontos voltam`}. `}Se está suspenso por esta punição, a suspensão sai agora. O dinheiro não muda.`,
    },
  ];
  const action =
    decision === null
      ? "Escolha uma resposta"
      : decision === "RESOLVED"
        ? "Manter a punição"
        : n === 0
          ? "Aceitar a contestação"
          : `Devolver ${theNPoints(n)}`;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!decision || sending.current) return;
    if (note.trim().length < NOTE_MIN) {
      setError("Escreva o que você conferiu, com pelo menos 10 letras.");
      return;
    }
    sending.current = true;
    setError(null);
    try {
      const { status } = await mutation.mutateAsync({ id: item.id, decision, note: note.trim() });
      if (status === null) setError(NO_ANSWER_TEXT);
      else if (status !== decision) {
        onDone("Outra pessoa já respondeu esta contestação. A sua resposta não foi aplicada.");
      } else if (decision === "RESOLVED") onDone("Resposta registrada. A punição fica.");
      else {
        onDone(
          n === 0
            ? "Resposta registrada. A contestação foi aceita."
            : `Resposta registrada. ${n === 1 ? "O 1 ponto voltou" : `Os ${n} pontos voltaram`}.`,
        );
      }
    } catch (err) {
      const api = apiErrorOf(err);
      setError(
        api.status === null || api.status >= 500
          ? NO_ANSWER_TEXT
          : (api.message ?? "Não deu para registrar. Toque em Atualizar e tente de novo."),
      );
    } finally {
      sending.current = false;
    }
  };

  return (
    <form onSubmit={submit} className="mt-3 space-y-3 border-t border-[#e5e5e5] pt-3">
      <fieldset disabled={mutation.isPending} className="space-y-2">
        <legend className="mb-2 font-semibold">O freelancer discorda. A punição fica?</legend>
        {options.map((o) => (
          <label key={o.value} className="flex cursor-pointer gap-2 rounded-lg border border-[#e5e5e5] p-3">
            <input
              type="radio"
              name={`decisao-${item.id}`}
              checked={decision === o.value}
              onChange={() => setDecision(o.value)}
              className="mt-1"
            />
            <span>
              <span className="block font-semibold">{o.label}</span>
              <span className="block text-[#525252]">{o.effect}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {decision && (
        <div className="text-[#525252]">
          <p>
            {notifiesProvider === null
              ? "Aviso: o freelancer pode receber a resposta no app."
              : notifiesProvider
                ? "Aviso: o freelancer recebe a resposta no app."
                : "Aviso: o freelancer não recebe nada."}
          </p>
          {item.vacancy && <p>A empresa recebe “Análise concluída”.</p>}
          <p>Não tem volta.</p>
        </div>
      )}
      <div>
        <label htmlFor={noteId} className="block font-semibold">
          O que você conferiu?
        </label>
        <textarea
          id={noteId}
          value={note}
          maxLength={NOTE_MAX}
          rows={3}
          disabled={mutation.isPending}
          aria-describedby={`${noteId}-apoio`}
          onChange={(e) => setNote(e.target.value)}
          className="mt-1 w-full rounded-lg border border-[#e5e5e5] p-2 text-sm"
        />
        <p id={`${noteId}-apoio`} className="text-xs text-[#525252]">
          Pelo menos 10 letras. Fica no histórico, com o seu nome.
        </p>
      </div>
      {error && (
        <p role="alert" className="text-[#b91c1c]">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          type="submit"
          variant="secondary"
          className={cn("h-auto whitespace-normal", TOUCH)}
          disabled={!decision || mutation.isPending}
        >
          {mutation.isPending ? "Registrando…" : action}
        </Button>
        <Button type="button" variant="outline" className={TOUCH} disabled={mutation.isPending} onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
