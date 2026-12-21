"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Lock, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { SupportRequestDetail } from "@/modules/admin/infrastructure/support-requests-api";
import {
  useCloseSupportRequest,
  useReplySupportRequest,
} from "@/modules/admin/application/use-support-requests";
import {
  CLOSE_NEEDS_REPLY_HINT,
  SUPPORT_REPLY_MAX_LENGTH,
  SUPPORT_REQUEST_MAX_MESSAGES,
  autoCloseLabel,
  canCloseSupportRequest,
  canReplySupportRequest,
  closedLabel,
  messageAuthorLabel,
  momentLabel,
  supportRequestWriteErrorMessage,
} from "@/modules/admin/application/support-requests-presentation";

/** Id deste envio (uuid v4): se o mesmo id chegar de novo, a API não duplica a mensagem. */
function newClientMessageId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * A conversa de um pedido: as mensagens (a mais antiga em cima), a caixa de resposta e o "Encerrar",
 * que só liga depois de responder. O texto das mensagens é da pessoa e do atendente: sai como texto
 * puro, com as quebras de linha. O rascunho da resposta fica aqui dentro: a atualização da conversa
 * a cada 15 s não mexe nele.
 */
export function SupportRequestThread({ detail, now }: { detail: SupportRequestDetail; now: Date }) {
  const { request, messages, requester } = detail;
  const reply = useReplySupportRequest(request.id);
  const close = useCloseSupportRequest(request.id);
  const [draft, setDraft] = useState("");
  const [confirmClose, setConfirmClose] = useState(false);
  // O id vale para um texto exato: tentar de novo o mesmo texto reusa o id (a API não duplica);
  // texto diferente é outra mensagem e ganha outro id.
  const sendId = useRef<{ text: string; id: string }>({ text: "", id: "" });
  const listRef = useRef<HTMLOListElement>(null);

  // Mensagem nova (minha ou da pessoa): a conversa rola até ela.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const closed = request.status === "CLOSED";
  const canReply = canReplySupportRequest(request);
  const canClose = canCloseSupportRequest(request.status);
  const autoClose = autoCloseLabel(request);
  const content = draft.trim();

  async function send() {
    if (!content || reply.isPending) return;
    if (sendId.current.text !== content) {
      sendId.current = { text: content, id: newClientMessageId() };
    }
    try {
      await reply.mutateAsync({ content, clientMessageId: sendId.current.id });
      setDraft("");
      sendId.current = { text: "", id: "" };
      toast.success("Resposta enviada.");
    } catch (err) {
      toast.error(
        supportRequestWriteErrorMessage(err, "Não foi possível enviar a resposta. Tente de novo."),
      );
    }
  }

  async function closeRequest() {
    try {
      await close.mutateAsync();
      toast.success("Solicitação encerrada.");
    } catch (err) {
      toast.error(
        supportRequestWriteErrorMessage(
          err,
          "Não foi possível encerrar a solicitação. Tente de novo.",
        ),
      );
    } finally {
      setConfirmClose(false);
    }
  }

  return (
    <section aria-label="Conversa com a pessoa" className="min-w-0">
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
                  {messageAuthorLabel(message, requester.name)}
                  {fromSupport ? " (suporte)" : ""}
                  {when && <span className="font-normal text-[#737373]"> · {when}</span>}
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[#1d1d1b]">
                  {message.content}
                </p>
              </div>
            </li>
          );
        })}
      </ol>

      {autoClose && (
        <p data-testid="support-request-auto-close" className="mt-2 text-xs text-[#737373]">
          {autoClose}
        </p>
      )}

      {closed ? (
        <p
          data-testid="support-request-closed"
          className="mt-3 rounded-lg bg-[#f7f7f7] p-3 text-sm text-[#737373]"
        >
          {closedLabel(request, now)}. Se ainda precisar de ajuda, a pessoa abre uma nova
          solicitação.
        </p>
      ) : (
        <form
          className="mt-3 rounded-lg border border-[#e5e5e5] bg-white p-3"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          {canReply ? (
            <>
              <label
                htmlFor="support-reply"
                className="mb-1.5 block text-xs font-semibold text-[#1d1d1b]"
              >
                Sua resposta
              </label>
              <textarea
                id="support-reply"
                rows={4}
                maxLength={SUPPORT_REPLY_MAX_LENGTH}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Escreva a resposta para a pessoa"
                className="w-full rounded-md border border-[#e5e5e5] px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-[#eca826]/30 sm:text-sm"
              />
              <p className="mt-1 flex flex-wrap justify-between gap-x-3 text-xs text-[#737373]">
                <span>A pessoa vê a resposta como “Suporte Freela”, sem o seu nome.</span>
                <span className="tabular-nums">
                  {draft.length}/{SUPPORT_REPLY_MAX_LENGTH}
                </span>
              </p>
            </>
          ) : (
            <p className="text-sm text-[#737373]">
              Esta conversa chegou ao limite de {SUPPORT_REQUEST_MAX_MESSAGES} mensagens. Encerre a
              solicitação; se ainda precisar de ajuda, a pessoa abre uma nova.
            </p>
          )}

          <div className="mt-3 flex flex-col gap-2 sm:flex-row-reverse sm:items-start sm:justify-between">
            {canReply && (
              <Button
                type="submit"
                className="w-full sm:w-auto"
                disabled={!content || reply.isPending}
              >
                {reply.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
                Enviar resposta
              </Button>
            )}
            <div>
              <Button
                type="button"
                variant="outline"
                className="w-full sm:w-auto"
                disabled={!canClose || close.isPending}
                aria-describedby={canClose ? undefined : "support-close-hint"}
                onClick={() => setConfirmClose(true)}
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                Encerrar solicitação
              </Button>
              {!canClose && (
                <p id="support-close-hint" className="mt-1 text-xs text-[#737373]">
                  {CLOSE_NEEDS_REPLY_HINT}
                </p>
              )}
            </div>
          </div>
        </form>
      )}

      {confirmClose && (
        <Dialog open onOpenChange={(open) => !open && setConfirmClose(false)}>
          <DialogContent role="dialog" aria-label="Encerrar esta solicitação?">
            <DialogClose onClick={() => setConfirmClose(false)} />
            <DialogHeader>
              <DialogTitle>Encerrar esta solicitação?</DialogTitle>
              <DialogDescription>
                Depois de encerrada, a pessoa não consegue mais responder por aqui. Se ainda
                precisar de ajuda, ela abre uma nova solicitação.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirmClose(false)}>
                Voltar
              </Button>
              <Button variant="secondary" onClick={closeRequest} disabled={close.isPending}>
                {close.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                Encerrar solicitação
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
