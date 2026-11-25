import { FileText } from "lucide-react";

export const RECORD_ONLY_TEXT = "Só registro, sem pontos";

/**
 * Selo cinza da ocorrência só de registro (risco trabalhista F4, ajuste 4; A2; `ux-f3-f4.md` §4.3):
 * ícone e texto (a cor nunca é a única pista). Só aparece quando a API manda `recordOnly: true`, o que
 * só acontece com `REPUTATION_FAULT_ONLY_ENABLED`.
 */
export function RecordOnlyBadge({ recordOnly }: { recordOnly?: boolean | null }) {
  if (recordOnly !== true) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#f0f0f0] px-2 py-0.5 text-xs font-semibold text-[#525252]">
      <FileText className="h-3.5 w-3.5" aria-hidden />
      {RECORD_ONLY_TEXT}
    </span>
  );
}
