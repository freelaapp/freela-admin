"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cardStopWarning } from "@/modules/admin/domain/plan-card";

/** A ação que espera a confirmação: o título do diálogo e o que fazer ao confirmar. */
export interface CardGuardedAction {
  title: string;
  run: () => void;
}

/**
 * Aviso antes de trocar de plano, dar cortesia ou estender o ciclo de uma loja
 * com cartão ligado (ou link do cartão esperando o cadastro): a ação desliga o
 * cartão (seção 4.12 do desenho do cartão, pontos 1 a 5).
 */
export function CardStopConfirmDialog({
  action,
  cardStatus,
  onClose,
}: {
  action: CardGuardedAction | null;
  cardStatus: "ACTIVE" | "PENDING_SETUP";
  onClose: () => void;
}) {
  return (
    <Dialog open={!!action} onOpenChange={(open) => !open && onClose()}>
      <DialogContent role="alertdialog" aria-labelledby="card-stop-title">
        <DialogHeader>
          <DialogTitle id="card-stop-title">{action?.title}</DialogTitle>
          <DialogDescription>{cardStopWarning(cardStatus)}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" className="h-11 w-full sm:h-9 sm:w-auto" onClick={onClose}>
            Voltar
          </Button>
          <Button
            className="h-11 w-full sm:h-9 sm:w-auto"
            onClick={() => {
              action?.run();
              onClose();
            }}
          >
            Confirmar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
