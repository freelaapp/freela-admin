"use client";

import { useEffect, useRef, useState } from "react";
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
import { useDecideNotArrivedReview } from "@/modules/admin/application/use-support-cases";
import {
  NOT_ARRIVED_NOTE_MAX,
  NOT_ARRIVED_NOTE_MIN,
  notArrivedDecisionCopy,
  notArrivedDecisionError,
  notArrivedDecisionResultText,
  notArrivedNote,
} from "@/modules/admin/application/not-arrived-review-presentation";
import { dayHourLabel } from "@/modules/admin/application/support-queue-presentation";
import type {
  NotArrivedDecision,
  SupportCaseItem,
} from "@/modules/admin/infrastructure/support-cases-api";

/**
 * A confirmação antes de enviar "Falta confirmada" ou "Não foi falta" (lote de 01/12, item 4):
 * o que acontece (a falta tira 5 do score de reputação, uma vez só; "Não foi falta" não registra
 * nada), a nota obrigatória (10 a 500 caracteres; fica no caso com o nome e a hora) e o botão que
 * envia. Os erros da API aparecem aqui, em português; quando o caso mudou (409), o botão sai e a
 * fila recarrega. Durante o envio nada fecha o diálogo (nem o X); se ele saiu da tela mesmo assim
 * (a pessoa mudou de página), o erro vira aviso (`toast.error`), para nunca sumir sem ninguém ver.
 */
export function NotArrivedDecisionDialog({
  item,
  decision,
  onClose,
}: {
  item: SupportCaseItem;
  decision: NotArrivedDecision;
  onClose: () => void;
}) {
  const decide = useDecideNotArrivedReview();
  const [raw, setRaw] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [stopped, setStopped] = useState(false);
  // O diálogo ainda está na tela? A resposta da API pode chegar depois de ele sair.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const review = item.notArrivedReview ?? null;
  const copy = notArrivedDecisionCopy(decision, review);
  const { note, valid } = notArrivedNote(raw);
  const canSubmit = !!review?.canDecide && valid && !decide.isPending && !stopped;
  const reported = review?.reportedAt
    ? ` · “Não chegou” ${dayHourLabel(new Date(review.reportedAt), new Date(), item.tzShiftMinutes)}`
    : "";
  const place = [item.vacancy.companyName, `${item.vacancy.dayLabel} ${item.vacancy.startLabel}`]
    .filter(Boolean)
    .join(" · ");

  async function submit() {
    if (!canSubmit) {
      if (!valid) {
        setNoteError(
          `Conte o que você conferiu: de ${NOT_ARRIVED_NOTE_MIN} a ${NOT_ARRIVED_NOTE_MAX} caracteres.`,
        );
      }
      return;
    }
    setNoteError(null);
    setFormError(null);
    try {
      const result = await decide.mutateAsync({ id: item.id, body: { decision, note } });
      const message = notArrivedDecisionResultText(
        result?.decision,
        result?.notArrivedReview ?? review,
      );
      if (message.kind === "info") toast.info(message.text);
      else toast.success(message.text);
      onClose();
    } catch (err) {
      const e = notArrivedDecisionError(err);
      if (!mounted.current) {
        // Ninguém mais vê o diálogo: o erro (inclusive o da nota) vai para o aviso.
        toast.error(e.text);
        return;
      }
      if (e.field === "note") {
        setNoteError(e.text);
        return;
      }
      setFormError(e.text);
      if (e.stop) setStopped(true);
    }
  }

  // Nada fecha durante o envio (X, fundo e "Voltar"): o resultado e o erro aparecem aqui.
  const closeIfIdle = () => {
    if (!decide.isPending) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && closeIfIdle()}>
      <DialogContent role="dialog" aria-label={copy.title}>
        <DialogClose onClick={closeIfIdle} />
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
        </DialogHeader>

        <div
          data-testid="nao-chegou-dialogo"
          className="max-h-[55vh] space-y-4 overflow-y-auto pr-1"
        >
          <p className="text-xs text-[#737373]">
            {item.vacancy.title}
            {place ? ` · ${place}` : ""}
            {reported}
          </p>

          <div className="rounded-md bg-[#f7f7f7] p-3 text-xs text-[#1d1d1b]">
            <p className="font-semibold">O que acontece:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {copy.consequences.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>

          <div>
            <label
              htmlFor="nao-chegou-nota"
              className="mb-1.5 block text-xs font-semibold text-[#1d1d1b]"
            >
              O que você conferiu (obrigatório)
            </label>
            <textarea
              id="nao-chegou-nota"
              rows={3}
              maxLength={NOT_ARRIVED_NOTE_MAX}
              value={raw}
              onChange={(e) => {
                setRaw(e.target.value);
                if (noteError) setNoteError(null);
              }}
              aria-invalid={noteError ? true : undefined}
              aria-describedby="nao-chegou-nota-ajuda"
              className="w-full rounded-md border border-[#e5e5e5] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#eca826]/30"
            />
            <p id="nao-chegou-nota-ajuda" className="mt-1 text-[11px] text-[#737373]">
              Ex.: liguei para a empresa e para o freelancer às 19h. De {NOT_ARRIVED_NOTE_MIN} a{" "}
              {NOT_ARRIVED_NOTE_MAX} caracteres ({note.length} agora).
            </p>
            {noteError && (
              <p role="alert" className="mt-1 text-xs text-red-600">
                {noteError}
              </p>
            )}
          </div>
        </div>

        {formError && (
          <p role="alert" className="mt-3 text-sm font-medium text-[#1d1d1b]">
            {formError}
          </p>
        )}

        <DialogFooter className="flex-col gap-2 sm:flex-row">
          <Button
            variant="outline"
            className="min-h-11 sm:min-h-0"
            onClick={onClose}
            disabled={decide.isPending}
          >
            {stopped ? "Fechar" : "Voltar"}
          </Button>
          {!stopped && (
            <Button
              variant={decision === "NO_SHOW_CONFIRMED" ? "destructive" : "default"}
              className="min-h-11 sm:min-h-0"
              onClick={submit}
              disabled={decide.isPending || !review?.canDecide}
            >
              {decide.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {copy.confirmLabel}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
