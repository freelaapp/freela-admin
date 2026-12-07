import type { OpsTone } from "@/modules/admin/application/vacancy-operations-presentation";
import type { PersonChip } from "@/modules/admin/application/who-works-chips";

/**
 * O selo de uma pessoa em "Quem vai trabalhar": ícone + texto + cor (a cor nunca vai sozinha,
 * WCAG 1.4.1). Texto -800/-900 sobre fundo -50: contraste de 7:1 ou mais (mínimo pedido: 4,5:1).
 */
const TONE_CLASS: Record<OpsTone, string> = {
  ok: "border-emerald-200 bg-emerald-50 text-emerald-900",
  wait: "border-amber-200 bg-amber-50 text-amber-900",
  alert: "border-amber-200 bg-amber-50 text-amber-900",
  progress: "border-teal-200 bg-teal-50 text-teal-900",
  bad: "border-red-200 bg-red-50 text-red-900",
  none: "border-[#e5e5e5] bg-[#f7f7f7] text-[#404040]",
};

export function PersonStateChip({ chip }: { chip: Pick<PersonChip, "kind" | "texto" | "icone" | "tone"> }) {
  return (
    <span
      data-testid="selo-pessoa"
      data-kind={chip.kind}
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${TONE_CLASS[chip.tone]}`}
    >
      <span aria-hidden className="shrink-0 font-bold">
        {chip.icone}
      </span>
      <span className="min-w-0 break-words">{chip.texto}</span>
    </span>
  );
}
