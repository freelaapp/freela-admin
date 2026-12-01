import {
  PRESENCE_TONE_CLASS,
  presenceBadge,
} from "@/modules/admin/application/presence-presentation";
import type { VacancyOps } from "@/modules/admin/infrastructure/vacancy-ops-api";

/**
 * Selo do sub-estado da presença (R7): ícone + o texto pronto da API. Sem o bloco
 * operacional ou sem serviço, não desenha nada (a tela fica como era).
 */
export function PresenceStageBadge({
  ops,
  className = "",
}: {
  ops: VacancyOps | null | undefined;
  className?: string;
}) {
  const badge = presenceBadge(ops);
  if (!badge) return null;
  return (
    <span
      data-testid="presence-stage"
      data-stage={badge.stage}
      className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-tight ${PRESENCE_TONE_CLASS[badge.tone]} ${className}`.trim()}
    >
      <span aria-hidden>{badge.icon}</span>
      <span className="min-w-0 truncate" title={badge.text}>
        {badge.text}
      </span>
    </span>
  );
}
