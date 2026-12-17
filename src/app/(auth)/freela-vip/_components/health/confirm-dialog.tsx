"use client";

import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * Confirmação de ação que mexe com pessoas ou com o WhatsApp. O botão diz o verbo e quantas pessoas (nunca "Sim/Não");
 * o texto é limitado em altura para caber no celular.
 */
export function ConfirmDialog({
  title,
  text,
  confirmLabel,
  pending = false,
  disabledReason,
  onConfirm,
  onClose,
}: {
  title: string;
  text: string;
  confirmLabel: string;
  pending?: boolean;
  /** Motivo (visível) de o botão estar desligado. */
  disabledReason?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(v) => { if (!v && !pending) onClose(); }}>
      <DialogContent role="dialog" aria-modal="true" aria-labelledby="confirm-title">
        <DialogHeader>
          <DialogTitle id="confirm-title">{title}</DialogTitle>
          <DialogDescription>{" "}</DialogDescription>
        </DialogHeader>
        <p className="max-h-[55vh] overflow-y-auto whitespace-pre-line text-sm text-[#1d1d1b]">{text}</p>
        {disabledReason && <p role="note" className="mt-3 text-[12.5px] text-red-700">{disabledReason}</p>}
        <DialogFooter>
          <Button variant="outline" className="h-11 md:h-9" disabled={pending} onClick={onClose}>Voltar</Button>
          <Button className="h-11 md:h-9" disabled={pending || !!disabledReason} onClick={onConfirm}>
            {pending && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
