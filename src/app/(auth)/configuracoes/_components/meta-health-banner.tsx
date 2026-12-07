"use client";

import { AlertTriangle } from "lucide-react";
import {
  catalogLooksUnavailable,
  refusalBanner,
} from "@/modules/admin/application/notification-events-presentation";
import type { NotificationEventView } from "@/modules/admin/infrastructure/notification-events-api";

const fmt = (n: number) => n.toLocaleString("pt-BR");

/**
 * Faixas amarelas da aba Mensagens, calculadas no front com os números que a API já manda:
 * a Meta recusando boa parte dos envios dos últimos 7 dias, e a consulta ao catálogo da Meta que
 * parece ter falhado (todas as linhas "Ainda não enviado"). Só avisam; nada fica travado.
 */
export function MetaHealthBanner({ rows }: { rows: NotificationEventView[] }) {
  const refusal = refusalBanner(rows);
  const unavailable = catalogLooksUnavailable(rows);
  if (!refusal.show && !unavailable) return null;
  return (
    <div className="mt-4 space-y-2">
      {refusal.show && (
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
  );
}
