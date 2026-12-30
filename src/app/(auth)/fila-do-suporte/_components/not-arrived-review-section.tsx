"use client";

import { CalendarClock } from "lucide-react";
import type { SupportCaseItem } from "@/modules/admin/infrastructure/support-cases-api";
import { useNotArrivedVacancyOperations } from "@/modules/admin/application/use-support-cases";
import {
  absenceAlreadyConfirmed,
  alreadyConfirmedText,
  notArrivedDueLabel,
  notArrivedFacts,
  notArrivedOutcomeText,
  type NotArrivedTone,
} from "@/modules/admin/application/not-arrived-review-presentation";
import {
  NOT_ARRIVED_REVIEW_CLOSE_HINT,
  isActive,
} from "@/modules/admin/application/support-queue-presentation";

/** A cor de cada fato, também em Casos. */
export const NOT_ARRIVED_TONE: Record<NotArrivedTone, string> = {
  neutral: "text-[#1d1d1b]",
  bad: "text-red-700",
  ok: "text-emerald-700",
  alert: "text-[#8a5a00]",
};

/**
 * O que o suporte precisa para decidir um "Não chegou" (lote de 01/12, item 4), dentro do cartão
 * da Fila: quem, quando a empresa disse "Não chegou", se o suplente foi chamado e o sinal de
 * chegada (só quando a API manda o detalhe operacional da vaga), o serviço, a falta que já existe e
 * até quando o caso fica sem subir. Caso decidido ou fechado sozinho: como terminou.
 */
export function NotArrivedReviewSection({
  item,
  now,
}: {
  item: SupportCaseItem;
  now: Date;
}) {
  const review = item.notArrivedReview ?? null;
  const active = isActive(item);
  const confirmed = absenceAlreadyConfirmed(item);
  const pending = active && review?.state === "PENDING";
  // O detalhe da vaga (suplente chamado, sinal de chegada) só enquanto há o que decidir.
  const operations = useNotArrivedVacancyOperations(item.vacancyId, pending);

  if (confirmed === "closed") {
    return (
      <p className="mt-1 text-xs text-[#1d1d1b]" data-testid="nao-chegou-desfecho">
        {alreadyConfirmedText(confirmed, review)}
      </p>
    );
  }

  if (!review) {
    if (!active) return null;
    return (
      <p className="mt-1 text-xs text-[#737373]" data-testid="nao-chegou-sem-bloco">
        Não achamos o “Não chegou” desta vaga. Toque em Atualizar; se continuar, abra a vaga.
      </p>
    );
  }

  const outcome = notArrivedOutcomeText(review, now, item.tzShiftMinutes);
  if (outcome) {
    return (
      <p className="mt-1 text-xs text-[#1d1d1b]" data-testid="nao-chegou-desfecho">
        {outcome}
        {active ? " O caso fecha sozinho em instantes." : ""}
      </p>
    );
  }

  const facts = notArrivedFacts(review, pending ? operations.data : null, now, item.tzShiftMinutes);
  // Com a falta já confirmada não há "se ninguém decidir, a falta não é registrada".
  const due = confirmed ? null : notArrivedDueLabel(review, now, item.tzShiftMinutes);
  return (
    <div className="mt-2 space-y-1" data-testid="nao-chegou-fatos">
      {confirmed && (
        <p className="text-xs font-semibold text-[#8a5a00]" data-testid="nao-chegou-ja-confirmada">
          {alreadyConfirmedText(confirmed, review)}
        </p>
      )}
      <ul className="space-y-0.5 text-xs">
        {facts.map((f) => (
          <li key={f.key} className={NOT_ARRIVED_TONE[f.tone]}>
            {f.text}
          </li>
        ))}
      </ul>
      {due && (
        <p className="inline-flex items-start gap-1 text-xs text-[#737373]">
          <CalendarClock className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {due}
        </p>
      )}
      {active && <p className="text-xs text-[#737373]">{NOT_ARRIVED_REVIEW_CLOSE_HINT}</p>}
    </div>
  );
}
