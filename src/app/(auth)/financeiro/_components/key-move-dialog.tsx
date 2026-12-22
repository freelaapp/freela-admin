"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { keyMoveErrorOf } from "@/modules/admin/application/held-repasses-presentation";
import { formatBrl } from "@/modules/admin/application/invoice-presentation";
import { useKeyMovePreview, useMoveToNewKey } from "@/modules/admin/application/use-held-repasses";
import type { FailedWithdrawalItem } from "@/modules/admin/infrastructure/held-repasses-api";
import { ActionDialog, ReasonField, useReason } from "./invoice-action-dialogs";

/**
 * "Levar para a chave nova" (22/12/2026): o valor ficou na subconta de uma chave Pix
 * errada e a chave do cadastro já foi corrigida. Mostra o titular da chave nova antes de
 * confirmar. Se o pedido anterior ficou sem resposta, o clique só confere os saldos.
 */
export function KeyMoveDialog({ item, onClose }: { item: FailedWithdrawalItem; onClose: () => void }) {
  const preview = useKeyMovePreview(item.repasseId);
  const mutation = useMoveToNewKey();
  const { reason, setReason, valid } = useReason();
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);
  const value = formatBrl(item.amountInCents);
  const who = item.freelancerName ?? "o freelancer";
  const data = preview.data;
  const checking = data?.awaitingCheck ?? item.movingToNewKey;

  const submit = async () => {
    if (!valid || !data || submitting.current) return;
    submitting.current = true;
    setError(null);
    try {
      const result = await mutation.mutateAsync({ repasseId: item.repasseId, reason: reason.trim() });
      if (result.withdrawalStatus === "PENDING" || result.withdrawalStatus === "COMPLETED") {
        toast.success(`${value} na chave nova e saque pedido. O Pix de ${who} cai em alguns minutos.`);
      } else {
        toast.warning(`O Pix para ${who} não saiu: ${result.failureReason ?? "motivo não informado"}`);
      }
      onClose();
    } catch (err) {
      setError(keyMoveErrorOf(err));
    } finally {
      submitting.current = false;
    }
  };

  return (
    <ActionDialog
      title={checking ? `Conferir a mudança de ${value} de ${who}?` : `Levar ${value} para a chave nova de ${who}?`}
      description={<p>{`Vaga #${item.vacancyId.slice(0, 8)}`}</p>}
      submitLabel={checking ? "Conferir" : `Enviar ${value}`}
      pendingLabel={checking ? "Conferindo…" : "Enviando…"}
      canSubmit={valid && !!data}
      pending={mutation.isPending}
      error={error ?? (preview.isError ? keyMoveErrorOf(preview.error) : null)}
      onSubmit={submit}
      onClose={onClose}
    >
      {preview.isPending && <p className="text-sm text-[#525252]">Consultando a chave nova na Woovi…</p>}
      {data && (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg bg-[#f7f7f7] p-3 text-sm text-[#1d1d1b]">
            <dt className="text-[#525252]">Titular da chave nova</dt>
            <dd className="min-w-0 break-words font-semibold">{data.holderName ?? "a Woovi não informou"}</dd>
            {data.bankName && (
              <>
                <dt className="text-[#525252]">Banco</dt>
                <dd className="min-w-0 break-words">{data.bankName}</dd>
              </>
            )}
            <dt className="text-[#525252]">Chave nova</dt>
            <dd className="min-w-0 break-words">{data.toKeyMasked ?? "—"}</dd>
            <dt className="text-[#525252]">Chave antiga</dt>
            <dd className="min-w-0 break-words">{data.fromKeyMasked ?? "—"}</dd>
          </dl>
          <p className="rounded-lg border border-[#fcd34d] bg-[#fffbeb] p-3 text-sm text-[#1d1d1b]">
            {checking
              ? "O pedido anterior ficou sem resposta. Agora o sistema só confere os saldos na Woovi: se o valor passou, pede o Pix; se não passou, devolve para a lista. Ele não transfere de novo."
              : `Confira se o titular é ${who}. Depois do Pix, não dá para desfazer.`}
          </p>
          <ReasonField
            value={reason}
            onChange={setReason}
            label={checking ? "Motivo (obrigatório)" : "Por que levar para a chave nova? (obrigatório)"}
            savedHint="Fica no histórico deste pagamento, com o seu nome."
            autoFocus
          />
        </>
      )}
    </ActionDialog>
  );
}
