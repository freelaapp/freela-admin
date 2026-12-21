"use client";

import Link from "next/link";
import { ChevronRight, Clock, UserRoundCheck } from "lucide-react";
import type { SupportRequestItem } from "@/modules/admin/infrastructure/support-requests-api";
import {
  assignedLabel,
  autoCloseLabel,
  closedLabel,
  lastMessageLine,
  messageCountLabel,
  momentLabel,
  requesterCapacityLabel,
  requesterKindLabel,
  requesterNameLabel,
  supportRequestStatusLabel,
  waitingLabel,
} from "@/modules/admin/application/support-requests-presentation";

/** Onde a conversa de um pedido abre. */
export function supportRequestHref(id: string): string {
  return `/fila-do-suporte/solicitacoes/${encodeURIComponent(id)}`;
}

/**
 * Um pedido da lista: quem pediu, o assunto, o começo da última mensagem, há quanto tempo a pessoa
 * espera e com quem está. Pedido de empresa (fatia 3): "Empresa · {loja}" e em que condição a pessoa
 * abriu ("Usuário da loja"). O cartão inteiro leva à conversa (alvo grande para o dedo no celular).
 * Assunto e mensagem são texto da pessoa: saem como texto puro.
 */
export function SupportRequestCard({ item, now }: { item: SupportRequestItem; now: Date }) {
  const name = requesterNameLabel(item.requesterName);
  const waiting = item.status === "OPEN" ? waitingLabel(item.waitingSince, now) : null;
  const preview = lastMessageLine(item);
  const assigned = assignedLabel(item);
  const closed = closedLabel(item, now);
  const autoClose = autoCloseLabel(item);
  const lastAt = momentLabel(item.lastMessageAt, now);
  const capacity = requesterCapacityLabel(item.requesterCapacity);

  return (
    <Link
      href={supportRequestHref(item.id)}
      className="block rounded-lg border border-[#e5e5e5] bg-white p-3 transition-colors hover:border-[#eca826] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#eca826]"
    >
      <article aria-label={`${name} · ${item.subject}`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-semibold text-[#1d1d1b]">
            <span className="break-words">{name}</span>
            <span className="break-words rounded bg-[#f7f7f7] px-2 py-0.5 text-xs font-semibold text-[#525252]">
              {requesterKindLabel(item.requesterRole, item.companyName)}
            </span>
            {capacity && (
              <span className="text-xs font-normal text-[#737373]">{capacity}</span>
            )}
          </p>
          {waiting ? (
            <span className="inline-flex items-center gap-1 rounded bg-[#fff4dd] px-2 py-0.5 text-xs font-semibold text-[#8a5a00]">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {waiting}
            </span>
          ) : (
            <span className="rounded bg-[#f7f7f7] px-2 py-0.5 text-xs font-semibold text-[#1d1d1b]">
              {supportRequestStatusLabel(item.status)}
            </span>
          )}
        </div>

        <p className="mt-1 break-words text-sm font-semibold text-[#1d1d1b]">{item.subject}</p>

        {preview && (
          <p className="mt-0.5 line-clamp-2 break-words text-sm text-[#737373]">{preview}</p>
        )}

        {autoClose && (
          <p data-testid="support-request-auto-close" className="mt-1 text-xs text-[#737373]">
            {autoClose}
          </p>
        )}

        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-[#737373]">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {assigned && (
              <span className="inline-flex items-center gap-1 font-semibold text-[#1d1d1b]">
                <UserRoundCheck className="h-3 w-3" aria-hidden="true" />
                {assigned}
              </span>
            )}
            <span>{messageCountLabel(item.messageCount)}</span>
            {closed ? <span>{closed}</span> : lastAt && <span>Última mensagem {lastAt}</span>}
          </p>
          <span className="inline-flex items-center gap-0.5 font-semibold text-[#c97b0e]">
            Abrir a conversa
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>
      </article>
    </Link>
  );
}
