"use client";

import { useState } from "react";
import { AlertTriangle, OctagonAlert } from "lucide-react";
import {
  catalogLooksUnavailable,
  formatSince,
  metaFailureAction,
  metaFailureReason,
  refusalBanner,
} from "@/modules/admin/application/notification-events-presentation";
import type { MetaHealthView, NotificationEventView } from "@/modules/admin/infrastructure/notification-events-api";

const fmt = (n: number) => n.toLocaleString("pt-BR");

/**
 * Faixa vermelha (F7): a Meta recusa tudo. Só aparece com o campo `metaHealth` da API (API-1) em
 * `FAILING`; não pode ser fechada. No celular mostra o título e a primeira frase; o resto fica atrás
 * de "Ver o que fazer".
 */
function MetaFailingBanner({ health }: { health: MetaHealthView }) {
  const [open, setOpen] = useState(false);
  const { attempts, sent } = health.last24h;
  const title = health.since
    ? `O WhatsApp oficial está parado desde ${formatSince(health.since)}.`
    : "O WhatsApp oficial está parado.";
  const reason = metaFailureReason(health.lastError);
  return (
    <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-3 text-sm text-red-900">
      <p className="flex items-start gap-2 font-semibold">
        <OctagonAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>{title}</span>
      </p>
      <p className="mt-1 text-xs">
        A Meta está recusando todas as mensagens {reason}. Últimas 24 h: {fmt(sent)} de {fmt(attempts)} mensagens saíram.
      </p>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="mt-1 min-h-11 text-xs font-medium underline underline-offset-2 sm:hidden"
      >
        {open ? "Esconder" : "Ver o que fazer"}
      </button>
      <div className={open ? "block" : "hidden sm:block"}>
        <p className="mt-1 text-xs">Enquanto isso, as pessoas recebem o push e, se têm e-mail, o e-mail.</p>
        <p className="mt-1 text-xs">
          O que fazer: {metaFailureAction(health.lastError?.code)} Quando voltar, esta faixa some sozinha.
        </p>
      </div>
    </div>
  );
}

/**
 * Faixas amarelas da aba Mensagens, calculadas no front com os números que a API já manda:
 * a Meta recusando boa parte dos envios dos últimos 7 dias, e a consulta ao catálogo da Meta que
 * parece ter falhado (todas as linhas "Ainda não enviado"). Só avisam; nada fica travado.
 */
export function MetaHealthBanner({ rows, health }: { rows: NotificationEventView[]; health?: MetaHealthView }) {
  const failing = health?.state === "FAILING";
  const refusal = refusalBanner(rows);
  const unavailable = catalogLooksUnavailable(rows);
  if (!failing && !refusal.show && !unavailable) return null;
  return (
    <>
      {failing && health && <MetaFailingBanner health={health} />}
      <div className="mt-4 space-y-2">
        {refusal.show && !failing && (
          <p role="status" className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>
              Nos últimos 7 dias, a Meta recusou {fmt(refusal.failed)} de {fmt(refusal.attempts)} tentativas ({refusal.pct}%).
              Conta: recusadas ÷ (saíram + recusadas), somando as {rows.length} mensagens.
            </span>
          </p>
        )}
        {unavailable && (
          <p role="status" className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>
              Não conseguimos consultar a Meta agora: a situação dos modelos pode estar errada. Não envie modelos para
              aprovação até a faixa sumir.
            </span>
          </p>
        )}
      </div>
    </>
  );
}
