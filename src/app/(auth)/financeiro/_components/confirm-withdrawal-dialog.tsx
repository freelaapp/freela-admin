"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { confirmWithdrawalErrorOf } from "@/modules/admin/application/held-repasses-presentation";
import { formatBrl } from "@/modules/admin/application/invoice-presentation";
import { useConfirmWithdrawal } from "@/modules/admin/application/use-held-repasses";
import type { FailedWithdrawalItem } from "@/modules/admin/infrastructure/held-repasses-api";
import { ActionDialog, ReasonField, useReason } from "./invoice-action-dialogs";

const END_TO_END_ID = /^E[0-9A-Za-z]{31}$/;

/**
 * "O saque saiu": a Woovi não respondeu, o saque ficou como falho, mas o Pix caiu. Quem clica
 * cola o código E2E e a API confere na Woovi antes de fechar. Não envia dinheiro.
 */
export function ConfirmWithdrawalDialog({ item, onClose }: { item: FailedWithdrawalItem; onClose: () => void }) {
  const mutation = useConfirmWithdrawal();
  const { reason, setReason, valid } = useReason();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);
  const value = formatBrl(item.amountInCents);
  const who = item.freelancerName ?? "freelancer";
  const codeOk = END_TO_END_ID.test(code.trim());
  const canSubmit = valid && codeOk;

  const submit = async () => {
    if (!canSubmit || submitting.current) return;
    submitting.current = true;
    setError(null);
    try {
      await mutation.mutateAsync({ repasseId: item.repasseId, endToEndId: code.trim(), reason: reason.trim() });
      toast.success(`Conferido na Woovi: o Pix de ${value} de ${who} saiu. O pagamento foi fechado.`);
      onClose();
    } catch (err) {
      setError(confirmWithdrawalErrorOf(err));
    } finally {
      submitting.current = false;
    }
  };

  return (
    <ActionDialog
      title={`O saque de ${value} de ${who} saiu?`}
      description={
        <p>{`Vaga #${item.vacancyId.slice(0, 8)}. Nenhum dinheiro é enviado: o sistema só confere na Woovi e fecha o pagamento.`}</p>
      }
      submitLabel="Conferir e fechar"
      pendingLabel="Conferindo…"
      canSubmit={canSubmit}
      pending={mutation.isPending}
      error={error}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="space-y-1">
        <label htmlFor="withdrawal-e2e" className="text-sm font-medium text-[#1d1d1b]">
          Código E2E do Pix (obrigatório)
        </label>
        <input
          id="withdrawal-e2e"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          autoFocus
          aria-describedby="withdrawal-e2e-hint"
          className="min-h-11 w-full rounded-lg border border-[#d4d4d4] px-3 font-mono text-sm text-[#1d1d1b]"
        />
        <p id="withdrawal-e2e-hint" className="text-xs text-[#737373]">
          {code.trim() && !codeOk
            ? "O código tem 32 letras e números e começa com E."
            : "Está nos detalhes do saque, na Woovi. Só fecha se o valor e a chave que recebeu forem os deste pagamento."}
        </p>
      </div>
      <ReasonField
        value={reason}
        onChange={setReason}
        label="Motivo (obrigatório)"
        savedHint="Fica no histórico deste pagamento, com o seu nome."
      />
    </ActionDialog>
  );
}
