"use client";

import { useState } from "react";
import { Loader2, Paperclip } from "lucide-react";
import { toast } from "sonner";
import {
  type SupportAttachment,
  getSupportAttachmentUrl,
} from "@/modules/admin/infrastructure/support-requests-api";
import {
  SUPPORT_ATTACHMENT_TAB_BLOCKED,
  attachmentLabel,
  supportAttachmentOpenErrorMessage,
} from "@/modules/admin/application/support-attachments-presentation";

/**
 * Os anexos de uma mensagem, embaixo do texto: "Foto 1 · 240 KB". Sem miniatura nesta entrega.
 * Tocar abre a foto numa aba nova, por um link de 5 minutos pedido na hora. O link não passa pelo
 * cache de consultas e nunca aparece na tela, em aviso nem em registro. A falha só avisa: não mexe
 * na conversa (um 404 de anexo não é "solicitações desligadas").
 *
 * A aba é aberta no próprio clique e só depois recebe o endereço: navegador que barra aba aberta
 * depois de esperar uma resposta (o Safari do iPhone, por exemplo) deixa passar assim.
 */
export function SupportAttachmentList({
  requestId,
  attachments,
}: {
  requestId: string;
  attachments: SupportAttachment[];
}) {
  const [opening, setOpening] = useState<string | null>(null);

  if (attachments.length === 0) return null;

  async function open(attachmentId: string) {
    if (opening) return;
    const tab = window.open("", "_blank");
    if (!tab) {
      toast.error(SUPPORT_ATTACHMENT_TAB_BLOCKED);
      return;
    }
    setOpening(attachmentId);
    try {
      const { url } = await getSupportAttachmentUrl(requestId, attachmentId);
      // Quem fechou a aba antes do link chegar desistiu de abrir.
      if (tab.closed) return;
      tab.opener = null;
      tab.location.href = url;
    } catch (err) {
      tab.close();
      toast.error(supportAttachmentOpenErrorMessage(err));
    } finally {
      setOpening(null);
    }
  }

  return (
    <ul aria-label="Anexos" className="mt-2 flex flex-wrap gap-2">
      {attachments.map((attachment, index) => (
        <li key={attachment.id}>
          <button
            type="button"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[#e5e5e5] bg-white px-2.5 text-xs font-semibold text-[#1d1d1b] hover:bg-[#f7f7f7] disabled:opacity-60"
            onClick={() => void open(attachment.id)}
            disabled={opening !== null}
            aria-busy={opening === attachment.id || undefined}
          >
            {opening === attachment.id ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {attachmentLabel(attachment, index)}
            <span className="sr-only"> (abre em outra aba)</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
