"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import {
  useAssumeContestation,
  useCloseContestation,
} from "@/modules/admin/application/use-vacancy-contestations";
import {
  CLOSE_NOTE_MIN,
  CONTESTATION_PAYMENT_NOTE,
  contestationStatusLabel,
  contestationTitle,
  contestationWindowText,
  dateTimeBr,
} from "@/modules/admin/application/decisoes-presentation";
import type { ContestationItem } from "@/modules/admin/infrastructure/vacancy-contestations-api";

/**
 * Uma contestação aberta: a vaga, a empresa, o motivo e o texto dela, o prazo com a conta, e as
 * duas ações do suporte: assumir e marcar como resolvida (com nota). O corpo rola dentro de
 * `max-h-[55vh]` para o botão nunca sair da tela.
 */
export function ContestationDialog({
  item,
  onClose,
}: {
  item: ContestationItem;
  onClose: () => void;
}) {
  const assume = useAssumeContestation();
  const close = useCloseContestation();
  const [note, setNote] = useState("");
  const closed = item.status === "CLOSED";
  const noteTooShort = note.trim().length < CLOSE_NOTE_MIN;

  async function doAssume() {
    try {
      await assume.mutateAsync(item.id);
      toast.success("Contestação assumida.");
      onClose();
    } catch (err) {
      toast.error(apiErrorOf(err).message ?? "Não foi possível assumir agora.");
    }
  }

  async function doClose() {
    if (noteTooShort) return;
    try {
      await close.mutateAsync({ id: item.id, note: note.trim() });
      toast.success("Contestação marcada como resolvida.");
      onClose();
    } catch (err) {
      toast.error(apiErrorOf(err).message ?? "Não foi possível resolver agora.");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent role="dialog" aria-label="Contestação da empresa">
        <DialogClose onClick={onClose} />
        <DialogHeader>
          <DialogTitle>{contestationTitle(item)}</DialogTitle>
        </DialogHeader>
        <div className="max-h-[55vh] space-y-4 overflow-y-auto pr-1 text-sm text-[#1d1d1b]">
          <p className="rounded-md bg-[#f7f7f7] p-3 text-xs text-[#737373]">
            {CONTESTATION_PAYMENT_NOTE}
          </p>

          <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold text-[#737373]">Situação</dt>
              <dd>{contestationStatusLabel(item.status)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#737373]">Motivo</dt>
              <dd>{item.reasonLabel}</dd>
            </div>
            {item.vacancy?.contactName || item.vacancy?.contactPhone ? (
              <div className="sm:col-span-2">
                <dt className="text-xs font-semibold text-[#737373]">Contato da empresa</dt>
                <dd>
                  {[item.vacancy?.contactName, item.vacancy?.contactPhone]
                    .filter(Boolean)
                    .join(", ")}
                </dd>
              </div>
            ) : null}
          </dl>

          <div>
            <p className="mb-1 text-xs font-semibold text-[#737373]">O que a empresa escreveu</p>
            <p className="whitespace-pre-wrap rounded-md border border-[#e5e5e5] p-3">
              {item.note}
            </p>
          </div>

          <p className="text-xs text-[#737373]">{contestationWindowText(item)}</p>

          {item.assignedAt && (
            <p className="text-xs text-[#737373]">
              Assumida em {dateTimeBr(item.assignedAt)}.
            </p>
          )}

          {closed ? (
            <div>
              <p className="mb-1 text-xs font-semibold text-[#737373]">
                Nota do suporte ({dateTimeBr(item.closedAt)})
              </p>
              <p className="whitespace-pre-wrap rounded-md border border-[#e5e5e5] p-3">
                {item.closeNote}
              </p>
            </div>
          ) : (
            <div>
              <label
                htmlFor="contestation-note"
                className="mb-1.5 block text-xs font-semibold text-[#1d1d1b]"
              >
                {`Nota para marcar como resolvida (obrigatória, ao menos ${CLOSE_NOTE_MIN} letras)`}
              </label>
              <textarea
                id="contestation-note"
                rows={3}
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full rounded-md border border-[#e5e5e5] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#eca826]/30"
              />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Voltar
          </Button>
          {!closed && item.status === "OPEN" && (
            <Button variant="outline" onClick={doAssume} disabled={assume.isPending}>
              {assume.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Assumir
            </Button>
          )}
          {!closed && (
            <Button
              variant="secondary"
              onClick={doClose}
              disabled={close.isPending || noteTooShort}
            >
              {close.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Marcar como resolvida
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
