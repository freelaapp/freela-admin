"use client";

import { useState } from "react";

import { momentLabel } from "@/modules/admin/application/cases-presentation";
import type { CaseTimelineItem } from "@/modules/admin/infrastructure/cases-api";

import { LINK_BUTTON } from "../../_components/case-states";

const SHOWN = 10;
const ORIGIN: Record<CaseTimelineItem["origin"], string> = {
  CASE: "",
  QUEUE_CONTACT: "",
  CHECKLIST: " · no roteiro da vaga",
};

/** O histórico, o mais novo em cima. A nota é texto puro. */
export function CaseTimeline({
  items,
  truncated,
}: {
  items: CaseTimelineItem[];
  truncated: boolean;
}) {
  const [all, setAll] = useState(false);
  const now = new Date();
  const shown = all ? items : items.slice(0, SHOWN);

  return (
    <section aria-labelledby="case-history" className="space-y-3 border-t border-[#e5e5e5] p-4">
      <h2 id="case-history" className="text-base font-semibold">
        Histórico
      </h2>
      {items.length === 0 && <p className="text-[#525252]">Nada registrado ainda.</p>}
      <ol className="space-y-2">
        {shown.map((entry) => (
          <li key={entry.id}>
            <p>
              <span className="text-[#525252]">{momentLabel(entry.at, now)}</span> {entry.who}{" "}
              {entry.text}
              {ORIGIN[entry.origin]}
            </p>
            {entry.noteErased ? (
              <p className="text-[#525252]">Texto removido: conta excluída.</p>
            ) : (
              entry.note && (
                <p className="whitespace-pre-wrap text-[#525252] [overflow-wrap:anywhere]">
                  {`"${entry.note}"`}
                </p>
              )
            )}
          </li>
        ))}
      </ol>
      {!all && items.length > SHOWN && (
        <button type="button" className={LINK_BUTTON} onClick={() => setAll(true)}>
          Ver o histórico inteiro ({items.length})
        </button>
      )}
      {truncated && <p className="text-[#525252]">Mostrando os 200 registros mais novos.</p>}
    </section>
  );
}
