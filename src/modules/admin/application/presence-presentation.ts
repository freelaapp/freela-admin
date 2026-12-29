import type { PresenceStage, VacancyOps } from "../infrastructure/vacancy-ops-api";

/**
 * Selo do sub-estado da presença (lote da reunião de 30/11, R7; telas.md b.3) no
 * quadro, na tabela e no detalhe da vaga. O texto vem pronto da API
 * (`ops.presence.label`, audiência do time): "Aguardando início", "Iniciado pelo
 * freelancer, 18h02", "Iniciado automaticamente, 18h15", "Turno acabou · falta a
 * empresa confirmar", "Em verificação pelo suporte", "Falta confirmada"…
 *
 * Aqui só se escolhe o ícone e o tom: todo estado tem ícone + texto, nunca só cor
 * (WCAG 1.4.1). Sem o bloco (`ops` ausente/`null`) ou sem serviço
 * (`presence: null`), não há selo — a tela fica como era.
 */

export type PresenceTone = "neutral" | "attention" | "progress" | "danger" | "done";

export interface PresenceBadgeView {
  stage: PresenceStage;
  text: string;
  /** Ícone em texto (com `aria-hidden` na tela): o significado está no `text`. */
  icon: string;
  tone: PresenceTone;
}

const ICON: Record<PresenceStage, string> = {
  SCHEDULED: "○",
  AWAITING_START: "○",
  NOT_ARRIVED_REPORTED: "✕",
  STARTED: "▶",
  SHIFT_ENDED_AWAITING_CONTRACTOR: "⚠",
  IN_SUPPORT_REVIEW: "⚠",
  NO_SHOW_CONFIRMED: "✕",
  ATTENDED: "✓",
};

const TONE: Record<PresenceStage, PresenceTone> = {
  SCHEDULED: "neutral",
  AWAITING_START: "attention",
  NOT_ARRIVED_REPORTED: "danger",
  STARTED: "progress",
  SHIFT_ENDED_AWAITING_CONTRACTOR: "attention",
  IN_SUPPORT_REVIEW: "danger",
  NO_SHOW_CONFIRMED: "danger",
  ATTENDED: "done",
};

/** Classes Tailwind por tom (contraste do texto ≥ 4,5:1 sobre o fundo claro). */
export const PRESENCE_TONE_CLASS: Record<PresenceTone, string> = {
  neutral: "border-slate-200 bg-slate-50 text-slate-700",
  attention: "border-amber-200 bg-amber-50 text-amber-900",
  progress: "border-teal-200 bg-teal-50 text-teal-900",
  danger: "border-red-200 bg-red-50 text-red-800",
  done: "border-emerald-200 bg-emerald-50 text-emerald-900",
};

/**
 * O freelancer não foi e a presença fechou como falta. A vaga fica `CLOSED` e o serviço `COMPLETED`
 * (só para sair de "Em andamento"): quem lê esses dois campos tem de olhar isto antes. Sem o bloco ou
 * sem presença, `false`: a tela é a de sempre.
 */
export function faltaConfirmada(
  ops: { presence?: { stage: string } | null } | null | undefined,
): boolean {
  return ops?.presence?.stage === "NO_SHOW_CONFIRMED";
}

export function presenceBadge(ops: VacancyOps | null | undefined): PresenceBadgeView | null {
  const p = ops?.presence;
  if (!p) return null;
  const text = p.label?.trim() || p.shortLabel?.trim();
  if (!text) return null;
  return { stage: p.stage, text, icon: ICON[p.stage] ?? "•", tone: TONE[p.stage] ?? "neutral" };
}
