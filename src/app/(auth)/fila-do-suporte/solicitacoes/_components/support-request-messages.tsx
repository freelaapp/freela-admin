"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import type { SupportRequestDetail } from "@/modules/admin/infrastructure/support-requests-api";
import {
  messageAuthorLabel,
  momentLabel,
} from "@/modules/admin/application/support-requests-presentation";
import { SupportAttachmentList } from "./support-attachment-list";

/**
 * As mensagens de uma solicitação (a mais antiga em cima), usadas na tela da conversa e no caso da
 * Central. O texto é da pessoa e do atendente: sai como texto puro, com as quebras de linha.
 */
export function SupportRequestMessages({
  requestId,
  messages,
  requesterName,
  now,
}: {
  requestId: string;
  messages: SupportRequestDetail["messages"];
  requesterName: SupportRequestDetail["requester"]["name"];
  now: Date;
}) {
  const listRef = useRef<HTMLOListElement>(null);

  // Mensagem nova (minha ou da pessoa): a conversa rola até ela.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  return (
    <ol
      ref={listRef}
      aria-label="Mensagens"
      className="max-h-[55vh] space-y-3 overflow-y-auto rounded-lg border border-[#e5e5e5] bg-white p-3"
    >
      {messages.map((message) => {
        const fromSupport = message.senderKind === "SUPPORT";
        const when = momentLabel(message.createdAt, now);
        return (
          <li key={message.id} className={cn("flex", fromSupport ? "justify-end" : "justify-start")}>
            <div
              className={cn(
                "max-w-[85%] rounded-lg px-3 py-2",
                fromSupport ? "bg-[#fff4dd]" : "bg-[#f7f7f7]",
              )}
            >
              <p className="text-xs font-semibold text-[#1d1d1b]">
                {messageAuthorLabel(message, requesterName)}
                {fromSupport ? " (suporte)" : ""}
                {when && <span className="font-normal text-[#737373]"> · {when}</span>}
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[#1d1d1b]">
                {message.content}
              </p>
              <SupportAttachmentList requestId={requestId} attachments={message.attachments} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
