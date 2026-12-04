"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { MonthlyGoalRequestItem } from "@/modules/admin/infrastructure/monthly-goal-api";
import {
  REFUSE_REASON_MAX,
  blockRangeLabel,
  concentrationSignal,
  formatBrl,
  formatCompetenceMonth,
  monthlyGoalErrorMessage,
  refuseReasonError,
} from "@/modules/admin/application/monthly-goal-presentation";

const TEXTAREA_CLASS =
  "mt-1 flex w-full rounded-md border border-[#e5e5e5] bg-white px-3 py-2 text-sm text-[#1d1d1b] shadow-sm placeholder:text-[#a3a3a3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#eca826] disabled:cursor-not-allowed disabled:opacity-50";

function freelancerName(item: MonthlyGoalRequestItem): string {
  return item.freelancer.name ?? item.freelancer.email ?? item.freelancer.phone ?? "Freelancer sem nome";
}

/** Confirmação do "Aprovar e pagar": o dinheiro sai na hora pela subconta Woovi. */
export function ApproveDialog({
  item,
  onClose,
  submit,
}: {
  item: MonthlyGoalRequestItem;
  onClose: () => void;
  submit: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signal = concentrationSignal(item);

  const handle = async () => {
    setBusy(true);
    setError(null);
    try {
      await submit();
      onClose();
    } catch (err) {
      setError(monthlyGoalErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !busy && !open && onClose()}>
      <DialogContent role="dialog" aria-modal="true" aria-labelledby="approve-monthly-goal-title">
        <DialogHeader>
          <DialogTitle>
            <span id="approve-monthly-goal-title">Aprovar e pagar {formatBrl(item.amountInCents)}?</span>
          </DialogTitle>
          <DialogDescription>
            {freelancerName(item)}, {formatCompetenceMonth(item.competenceMonth)}: {blockRangeLabel(item)}.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1 text-sm text-[#1d1d1b]">
          <p>
            O Pix sai agora pela subconta Woovi para a chave {item.pixKeyMasked ?? "cadastrada do freelancer"}. Depois de
            pago, não tem volta.
          </p>
          <p className="text-xs text-[#737373]">
            Hoje contam {item.current.countedServices} serviços; o sistema confere de novo antes de pagar.
          </p>
          {signal.level === "alta" && (
            <p role="note" className="rounded-md bg-[#fff7e6] px-3 py-2 text-xs text-[#8a5a00]">
              Atenção: {signal.text} Confira se não é combinação antes de pagar.
            </p>
          )}
        </div>
        {error && (
          <p role="alert" className="mt-3 text-xs text-red-600">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Voltar
          </Button>
          <Button onClick={() => void handle()} disabled={busy}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Aprovar e pagar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Recusa com motivo. Final: o bloco não volta a gerar pedido. */
export function RefuseDialog({
  item,
  onClose,
  submit,
}: {
  item: MonthlyGoalRequestItem;
  onClose: () => void;
  submit: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const invalid = refuseReasonError(reason);

  const handle = async () => {
    if (invalid) return;
    setBusy(true);
    setError(null);
    try {
      await submit(reason.trim());
      onClose();
    } catch (err) {
      setError(monthlyGoalErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !busy && !open && onClose()}>
      <DialogContent role="dialog" aria-modal="true" aria-labelledby="refuse-monthly-goal-title">
        <DialogHeader>
          <DialogTitle>
            <span id="refuse-monthly-goal-title">Recusar o bônus de {formatBrl(item.amountInCents)}?</span>
          </DialogTitle>
          <DialogDescription>
            {freelancerName(item)}, {formatCompetenceMonth(item.competenceMonth)}: {blockRangeLabel(item)}.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1 text-sm">
          <p role="note" className="rounded-md bg-[#fff7e6] px-3 py-2 text-xs text-[#8a5a00]">
            Recusar é final: este bloco não volta a gerar pedido. Se a contagem só caiu (nota trocada, estorno), deixe
            o pedido esperar em vez de recusar.
          </p>
          <div className="space-y-1">
            <Label htmlFor="refuse-monthly-goal-reason">Motivo (obrigatório)</Label>
            <textarea
              id="refuse-monthly-goal-reason"
              rows={3}
              maxLength={REFUSE_REASON_MAX}
              value={reason}
              disabled={busy}
              aria-describedby="refuse-monthly-goal-hint"
              onChange={(event) => setReason(event.target.value)}
              className={TEXTAREA_CLASS}
            />
            <p id="refuse-monthly-goal-hint" className="text-xs text-red-600">
              {reason.trim() && invalid ? invalid : null}
            </p>
          </div>
        </div>
        {error && (
          <p role="alert" className="mt-3 text-xs text-red-600">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Voltar
          </Button>
          <Button variant="destructive" onClick={() => void handle()} disabled={Boolean(invalid) || busy}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Recusar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
