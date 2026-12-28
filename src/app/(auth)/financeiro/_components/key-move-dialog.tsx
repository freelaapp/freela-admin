"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { keyMoveErrorOf } from "@/modules/admin/application/held-repasses-presentation";
import { formatBrl } from "@/modules/admin/application/invoice-presentation";
import { useKeyMovePreview, useMoveToNewKey } from "@/modules/admin/application/use-held-repasses";
import type { FailedWithdrawalItem, KeyMoveOutcome } from "@/modules/admin/infrastructure/held-repasses-api";
import { ActionDialog, ReasonField, useReason } from "./invoice-action-dialogs";
import { WithdrawalNotSentCheck } from "./withdrawal-not-sent-check";

const brl = (cents: number | null) => (cents === null ? "a Woovi não informou" : formatBrl(cents));

const OUTCOMES: Array<{ value: KeyMoveOutcome; label: string }> = [
  { value: "MOVED", label: "Passou: o valor está na chave nova. Pedir o Pix." },
  { value: "NOT_MOVED", label: "Não passou: o valor continua na chave antiga. Devolver para a lista." },
];

/**
 * "Levar para a chave nova" (22/12/2026): o valor ficou na subconta de uma chave Pix
 * errada e a chave do cadastro já foi corrigida. Mostra o titular da chave nova antes de
 * confirmar. Se o pedido anterior ficou sem resposta, mostra os
 * saldos e pergunta se o valor passou; nada é transferido de novo.
 */
export function KeyMoveDialog({ item, onClose }: { item: FailedWithdrawalItem; onClose: () => void }) {
  const preview = useKeyMovePreview(item.repasseId);
  const mutation = useMoveToNewKey();
  const { reason, setReason, valid } = useReason();
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<KeyMoveOutcome | null>(null);
  const [notSent, setNotSent] = useState(false);
  const [holderConfirmed, setHolderConfirmed] = useState(false);
  const submitting = useRef(false);
  const value = formatBrl(item.amountInCents);
  const who = item.freelancerName ?? "o freelancer";
  const data = preview.data;
  const check = data?.check ?? null;
  const checking = data ? check !== null : item.movingToNewKey;
  const askHolder = !checking && !!data?.holderUnavailable;
  const holderOk = askHolder ? holderConfirmed : !!data?.holderName;
  const answered = checking ? outcome !== null : holderOk && (!item.withdrawalUnknown || notSent);
  const canSubmit = valid && !!data && answered;

  const submit = async () => {
    if (!canSubmit || !data || submitting.current) return;
    submitting.current = true;
    setError(null);
    try {
      const result = await mutation.mutateAsync({
        repasseId: item.repasseId,
        reason: reason.trim(),
        expectedKeyRef: data.toKeyRef,
        ...(checking && outcome ? { outcome } : {}),
        ...(notSent ? { withdrawalNotSentConfirmed: true } : {}),
        ...(askHolder && holderConfirmed ? { holderConfirmedManually: true } : {}),
      });
      if (result.withdrawalStatus === "PENDING" || result.withdrawalStatus === "COMPLETED") {
        toast.success(`${value} na chave nova e saque pedido. O Pix de ${who} cai em alguns minutos.`);
      } else if (result.moved) {
        toast.warning(
          `${value} já está na chave nova, mas o Pix de ${who} ainda não foi confirmado: ${result.failureReason ?? "motivo não informado"}. Continue pelo "Reenviar saque".`,
        );
      } else {
        toast.warning(`${value} continua na chave antiga de ${who}: ${result.failureReason ?? "motivo não informado"}`);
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
      submitLabel={!checking ? `Enviar ${value}` : outcome === "MOVED" ? `Pedir o Pix de ${value}` : "Confirmar"}
      pendingLabel="Enviando…"
      canSubmit={canSubmit}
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
              ? "O pedido anterior ficou sem resposta. O sistema não transfere de novo: olhe os saldos abaixo e o extrato na Woovi e diga se o valor passou. Outros pagamentos da mesma pessoa também mudam esses saldos."
              : askHolder
                ? `A Woovi não deixou conferir o titular. Abra o cadastro, leia a chave inteira para ${who} e pergunte se ela está registrada como Pix no banco, no próprio nome. Um número ou letra errada manda o dinheiro para outra pessoa. Depois do Pix, não dá para desfazer.`
                : `Confira se o titular é ${who}. Depois do Pix, não dá para desfazer.`}
          </p>
          {check && (
            <>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg bg-[#f7f7f7] p-3 text-sm text-[#1d1d1b]">
                <dt className="text-[#525252]">Saldo da chave antiga</dt>
                <dd>{`antes ${brl(check.fromBefore)} · agora ${brl(check.fromNow)}`}</dd>
                <dt className="text-[#525252]">Saldo da chave nova</dt>
                <dd>{`antes ${brl(check.toBefore)} · agora ${brl(check.toNow)}`}</dd>
              </dl>
              <fieldset className="space-y-1">
                <legend className="text-sm font-medium text-[#1d1d1b]">{`Os ${value} passaram para a chave nova?`}</legend>
                {OUTCOMES.map((option) => (
                  <label key={option.value} className="flex min-h-11 items-center gap-2 text-sm text-[#1d1d1b]">
                    <input
                      type="radio"
                      name="key-move-outcome"
                      className="h-5 w-5 shrink-0"
                      checked={outcome === option.value}
                      onChange={() => setOutcome(option.value)}
                    />
                    {option.label}
                  </label>
                ))}
              </fieldset>
            </>
          )}
          {askHolder && (
            <label className="flex min-h-11 items-start gap-2 rounded-lg border border-[#fecaca] bg-[#fef2f2] p-3 text-sm text-[#1d1d1b]">
              <input
                type="checkbox"
                className="mt-0.5 h-5 w-5 shrink-0"
                checked={holderConfirmed}
                onChange={(event) => setHolderConfirmed(event.target.checked)}
              />
              <span>{`Li a chave inteira para ${who}, que confirmou a chave e o nome do titular.`}</span>
            </label>
          )}
          {!checking && item.withdrawalUnknown && <WithdrawalNotSentCheck checked={notSent} onChange={setNotSent} />}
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
