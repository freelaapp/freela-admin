"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

export const REASON_MAX = 300;
const REASON_REQUIRED = "Escreva o motivo da troca.";

/**
 * Confirmação da troca de plano de empresa da tabela nova. A API exige o motivo;
 * descer espera o fim do ciclo, salvo se a equipe escolher "Agora". O que foi
 * digitado fica enquanto a confirmação estiver aberta, mesmo com recusa.
 */
export function OfferChangeConfirm({
  planCode,
  planLabel,
  upgrade,
  undo = false,
  busy,
  onConfirm,
  onCancel,
}: {
  planCode: string;
  planLabel: string;
  upgrade: boolean;
  /** `planCode` é o plano de hoje: confirmar só desfaz a troca agendada. */
  undo?: boolean;
  busy: boolean;
  onConfirm: (immediate: boolean, reason: string, onRefused: (message: string, ofReason: boolean) => void) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = React.useState("");
  // Guardado por plano: escolher outro plano volta ao padrão e tira o erro antigo.
  const [nowFor, setNowFor] = React.useState<string | null>(null);
  const [error, setError] = React.useState<{ planCode: string; text: string; ofReason: boolean } | null>(null);
  const now = nowFor === planCode;
  const shown = error?.planCode === planCode ? error : null;
  // Desfazer vai como agendamento: se o ciclo virou com a janela aberta, nada é trocado na hora.
  const immediate = !undo && (upgrade || now);

  const confirm = () => {
    const text = reason.trim();
    if (!text) return setError({ planCode, text: REASON_REQUIRED, ofReason: true });
    setError(null);
    onConfirm(immediate, text, (message, ofReason) =>
      setError({ planCode, text: message, ofReason }),
    );
  };

  const choice = (value: boolean, title: string, detail: string) => (
    <label className="flex cursor-pointer items-start gap-2">
      <input
        type="radio"
        name="quando-trocar"
        className="mt-1 accent-[#1d1d1b]"
        checked={now === value}
        disabled={busy}
        onChange={() => setNowFor(value ? planCode : null)}
      />
      <span>
        <span className="font-medium">{title}</span>
        <span className="block text-neutral-600">{detail}</span>
      </span>
    </label>
  );

  return (
    <div className="space-y-3 rounded-lg border border-neutral-300 p-3 text-sm">
      {undo ? (
        <p>Desfazer a troca? A empresa segue no {planLabel}.</p>
      ) : upgrade ? (
        <p>Trocar para {planLabel}? Vale na hora, sem Pix.</p>
      ) : (
        <fieldset className="space-y-2">
          <legend className="mb-2">Mudar para {planLabel}. Quando?</legend>
          {choice(false, "No fim do ciclo", "A empresa fica no plano atual até o ciclo acabar.")}
          {choice(true, "Agora", "Vale na hora, sem Pix: a empresa perde o plano atual no meio do ciclo.")}
        </fieldset>
      )}
      <div className="space-y-1">
        <Label htmlFor="motivo-troca">Motivo da troca</Label>
        <textarea
          id="motivo-troca"
          rows={2}
          maxLength={REASON_MAX}
          value={reason}
          disabled={busy}
          aria-invalid={shown?.ofReason ? true : undefined}
          aria-describedby={shown ? "motivo-troca-erro" : undefined}
          onChange={(e) => {
            setReason(e.target.value);
            setError(null);
          }}
          className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-[#eca826]/30 disabled:opacity-50 sm:text-sm aria-[invalid=true]:border-red-500"
        />
        {shown && (
          <p id="motivo-troca-erro" role="alert" className="text-red-600">
            {shown.text}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button className="h-11 sm:h-9" disabled={busy} onClick={confirm}>
          {undo ? "Desfazer a troca" : immediate ? "Trocar agora" : "Agendar troca"}
        </Button>
        <Button className="h-11 sm:h-9" variant="ghost" disabled={busy} onClick={onCancel}>
          Voltar
        </Button>
      </div>
    </div>
  );
}
