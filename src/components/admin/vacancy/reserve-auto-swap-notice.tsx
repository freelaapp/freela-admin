"use client";

import { useId } from "react";
import { Repeat } from "lucide-react";

import {
  RESERVE_AUTO_SWAP_BODY,
  RESERVE_AUTO_SWAP_EXTRA,
  RESERVE_AUTO_SWAP_TITLE,
} from "@/modules/admin/domain/reserve-auto-swap";

/**
 * "Troca automática entre os suplentes", perto da lista e do botão de confirmar do suporte (texto em
 * terceira pessoa: o suporte age em nome da empresa). Ícone + texto, nunca só cor.
 */
export function ReserveAutoSwapNotice({
  approvalActive = false,
  className = "",
}: {
  /** A API devolveu `approvalRequests` (chave da F2 ligada): acrescenta o complemento. */
  approvalActive?: boolean;
  className?: string;
}) {
  const titleId = useId();
  return (
    <section
      role="note"
      aria-labelledby={titleId}
      data-testid="reserve-auto-swap-notice"
      className={`flex gap-2 rounded-md border border-[#e5e5e5] bg-[#f7f7f7] p-2.5 text-xs text-[#1d1d1b] ${className}`.trim()}
    >
      <Repeat className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#737373]" aria-hidden />
      <div className="min-w-0 space-y-1">
        <p id={titleId} className="font-semibold">
          {RESERVE_AUTO_SWAP_TITLE}
        </p>
        <p>{RESERVE_AUTO_SWAP_BODY}</p>
        {approvalActive && <p className="text-[#737373]">{RESERVE_AUTO_SWAP_EXTRA}</p>}
      </div>
    </section>
  );
}
