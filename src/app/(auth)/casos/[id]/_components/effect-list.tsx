import { AlertTriangle, CheckCircle2 } from "lucide-react";

import type { CaseEffectLine } from "@/modules/admin/infrastructure/cases-api";

/** O que a API conferiu depois do clique. Ícone e texto: a cor nunca vai sozinha. */
export function EffectList({ effects }: { effects: CaseEffectLine[] }) {
  if (effects.length === 0) return null;
  return (
    <ul className="space-y-1">
      {effects.map((effect) => {
        const Icon = effect.ok ? CheckCircle2 : AlertTriangle;
        return (
          <li key={effect.text} className="flex gap-2">
            <Icon
              className={`mt-0.5 h-4 w-4 shrink-0 ${effect.ok ? "text-[#166534]" : "text-[#b91c1c]"}`}
              aria-hidden="true"
            />
            <span>{effect.text}</span>
          </li>
        );
      })}
    </ul>
  );
}
