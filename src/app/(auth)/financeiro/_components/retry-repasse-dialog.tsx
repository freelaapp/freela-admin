"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { retryRepasseErrorOf, retryRepasseOutcomeOf } from "@/modules/admin/application/held-repasses-presentation";
import { formatBrl } from "@/modules/admin/application/invoice-presentation";
import { useRetryRepasse } from "@/modules/admin/application/use-held-repasses";
import { ActionDialog, ReasonField, useReason } from "./invoice-action-dialogs";

export interface RetryRepasseTarget {
  vacancyId: string;
  amountInCents: number;
  freelancerName: string;
  service: string;
  failureReason: string | null;
}

/**
 * "Tentar pagar de novo" (22/12/2026): o crédito na subconta falhou, então o
 * dinheiro nem saiu da conta da Freela (diferente do "Reenviar saque"). Diz o que
 * acontece, pede o motivo e trava o clique duplo.
 */
export function RetryRepasseDialog({ target, onClose }: { target: RetryRepasseTarget; onClose: () => void }) {
  const mutation = useRetryRepasse();
  const { reason, setReason, valid } = useReason();
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);
  // R$ 0,00 = falhou antes da conta (sem chave Pix): o valor só sai no reenvio.
  const known = target.amountInCents > 0;
  const value = known ? formatBrl(target.amountInCents) : "o valor da vaga";
  const who = target.freelancerName;

  const submit = async () => {
    if (!valid || submitting.current) return;
    submitting.current = true;
    setError(null);
    try {
      const result = await mutation.mutateAsync({ vacancyId: target.vacancyId, reason: reason.trim() });
      const outcome = retryRepasseOutcomeOf(result, { name: who, amountInCents: target.amountInCents });
      toast[outcome.kind](outcome.text);
      onClose();
    } catch (err) {
      setError(retryRepasseErrorOf(err));
    } finally {
      submitting.current = false;
    }
  };

  return (
    <ActionDialog
      title={`Pagar ${value} para ${who}?`}
      description={<p>{`${target.service} · Vaga #${target.vacancyId.slice(0, 8)}`}</p>}
      submitLabel={`Pagar ${value}`}
      pendingLabel="Enviando…"
      canSubmit={valid}
      pending={mutation.isPending}
      error={error}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="rounded-lg bg-[#f7f7f7] p-3 text-sm text-[#1d1d1b]">
        <p className="font-medium">O que acontece:</p>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-[#525252]">
          <li>{`O dinheiro sai da conta da Freela na Woovi e vai por Pix para a chave cadastrada de ${who}.`}</li>
          <li>
            {known
              ? "O sistema recalcula o valor na hora. Ele pode mudar se a vaga mudou ou se houver bônus pendente."
              : `A tentativa parou antes da conta, por isso a lista mostra R$ 0,00. O sistema calcula na hora o que ${who} tem a receber por esta vaga.`}
          </li>
          {target.failureReason && <li className="break-words">{`A tentativa anterior falhou: ${target.failureReason}`}</li>}
        </ul>
      </div>
      <p className="rounded-lg border border-[#fcd34d] bg-[#fffbeb] p-3 text-sm text-[#1d1d1b]">
        {`Se alguém já pagou ${who} por fora, não continue: use "Marcar como pago por fora".`}
      </p>
      <ReasonField
        value={reason}
        onChange={setReason}
        label="Por que pagar de novo? (obrigatório)"
        savedHint="Fica no histórico deste pagamento, com o seu nome."
        autoFocus
      />
    </ActionDialog>
  );
}
