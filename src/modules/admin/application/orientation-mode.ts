import { formatInstantDate } from "@/lib/date.utils";
import type { OrientationGateMode, OrientationSummary } from "../infrastructure/orientation-api";
import { formatCount } from "./orientation-presentation";

export interface ModeCard {
  mode: OrientationGateMode;
  title: string;
  effect: string;
  /** Quantos freelancers ativos veem vagas neste modo. */
  seeing: number;
  /** Quantos ficam sem ver vagas neste modo (`blockedByMode`). */
  blocked: number;
  calc: string;
  isCurrent: boolean;
}

export type CardView = Omit<ModeCard, "seeing" | "blocked"> & { seeing: number | null; blocked: number | null };

export interface ModeChangeDialog {
  title: string;
  lines: string[];
  confirmLabel: string;
  requiresTyping: "TODOS" | null;
  /** Quantos passam a NÃO ver vagas com a mudança (0 = ninguém perde). */
  losing: number;
}

export const MODE_TITLES: Record<OrientationGateMode, string> = {
  OFF: "Desligado",
  NEW_ONLY: "Só cadastros novos",
  ALL: "Todos",
};

const COUNT_UNAVAILABLE = "Não consegui contar quem perde as vagas agora. Tente de novo.";

function people(n: number): string {
  return `${formatCount(n)} ${n === 1 ? "pessoa" : "pessoas"}`;
}

const OFF_EFFECT = "Todos veem vagas, menos os não liberados.";
const OFF_EFFECT_NOT_WIRED = "Ninguém é barrado: o resultado da orientação só fica registrado.";

export function modeCards(summary: OrientationSummary, current: OrientationGateMode, gateWired = true): ModeCard[] {
  const { active, approved, rejected, pendingSinceCutoff } = summary.freelancers;
  const blocked = summary.blockedByMode;
  const a = formatCount(active);
  return [
    {
      mode: "OFF",
      title: MODE_TITLES.OFF,
      effect: gateWired ? OFF_EFFECT : OFF_EFFECT_NOT_WIRED,
      seeing: active - blocked.OFF,
      blocked: blocked.OFF,
      calc: `${a} ativos − ${formatCount(rejected)} não liberados`,
      isCurrent: current === "OFF",
    },
    {
      mode: "NEW_ONLY",
      title: MODE_TITLES.NEW_ONLY,
      effect: `Quem virar freelancer a partir de ${formatInstantDate(summary.cutoff)} precisa da orientação.`,
      seeing: active - blocked.NEW_ONLY,
      blocked: blocked.NEW_ONLY,
      calc: `${a} ativos − ${formatCount(rejected)} não liberados − ${formatCount(pendingSinceCutoff)} cadastros novos sem aprovação`,
      isCurrent: current === "NEW_ONLY",
    },
    {
      mode: "ALL",
      title: MODE_TITLES.ALL,
      effect: "Só os liberados veem vagas.",
      seeing: approved,
      blocked: blocked.ALL,
      calc: `${formatCount(approved)} liberados de ${a} ativos`,
      isCurrent: current === "ALL",
    },
  ];
}

/** Cartões sem números (a contagem falhou ou ainda carrega): só título e efeito. */
export function modeCardsWithoutNumbers(
  current: OrientationGateMode,
  cutoff: string | null,
  gateWired = true,
): CardView[] {
  const when = cutoff ? formatInstantDate(cutoff) : "a data de corte";
  return [
    { mode: "OFF", title: MODE_TITLES.OFF, effect: gateWired ? OFF_EFFECT : OFF_EFFECT_NOT_WIRED, seeing: null, blocked: null, calc: "", isCurrent: current === "OFF" },
    { mode: "NEW_ONLY", title: MODE_TITLES.NEW_ONLY, effect: `Quem virar freelancer a partir de ${when} precisa da orientação.`, seeing: null, blocked: null, calc: "", isCurrent: current === "NEW_ONLY" },
    { mode: "ALL", title: MODE_TITLES.ALL, effect: "Só os liberados veem vagas.", seeing: null, blocked: null, calc: "", isCurrent: current === "ALL" },
  ];
}

/** Fonte dos números dos cartões (mostrada em todos). */
export function summarySource(summary: OrientationSummary): string {
  const time = new Date(summary.generatedAt).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "America/Sao_Paulo",
  });
  return `Freelancers ativos do Empresa (perfil e conta ativos) e situação da orientação; contado às ${time}.`;
}

/**
 * O que a mudança de modo causa. Desligar é a saída de emergência e nunca
 * depende dos números; ligar exige a contagem (senão a consequência seria inventada).
 */
export function modeChangeDialog(
  from: OrientationGateMode,
  to: OrientationGateMode,
  summary: OrientationSummary | null,
  today: Date,
): ModeChangeDialog | { blocked: string } {
  if (to === "OFF") {
    const back = summary ? summary.blockedByMode[from] - summary.blockedByMode.OFF : null;
    return {
      title: "Desligar o bloqueio das vagas?",
      lines: [
        back === null || back <= 0
          ? "Voltam a ver vagas em até 1 minuto."
          : `Voltam a ver vagas em até 1 minuto: ${people(back)}.`,
      ],
      confirmLabel: "Desligar o bloqueio",
      requiresTyping: null,
      losing: 0,
    };
  }
  if (!summary) return { blocked: COUNT_UNAVAILABLE };

  const delta = summary.blockedByMode[to] - summary.blockedByMode[from];
  const losing = Math.max(0, delta);
  const lines: string[] = [];
  if (delta > 0) {
    lines.push(
      `Deixam de ver vagas em até 1 minuto: ${people(delta)} (${formatCount(summary.blockedByMode[to])} no total, contra ${formatCount(summary.blockedByMode[from])} hoje).`,
    );
  } else if (delta < 0) {
    lines.push(`Voltam a ver vagas em até 1 minuto: ${people(-delta)}.`);
  } else {
    lines.push("Ninguém muda de situação com essa troca.");
  }
  if (!summary.cutoffStamped) {
    lines.push(`A data de corte será hoje, ${formatInstantDate(today)}, e não muda depois.`);
  } else {
    lines.push(`A data de corte continua ${formatInstantDate(summary.cutoff)}.`);
  }
  if (from === "OFF" && to === "NEW_ONLY") {
    lines.push("A partir de agora, todo cadastro novo só vê vagas depois da orientação.");
  }
  if (to === "ALL") {
    lines.push("Antes de ligar, confira: o app mínimo já é 1.0.50 e há liberados nas cidades com vaga aberta.");
  }
  const target = MODE_TITLES[to].toLowerCase();
  return {
    title: `Mudar para "${MODE_TITLES[to]}"?`,
    lines,
    confirmLabel:
      losing > 0
        ? `Esconder vagas de ${people(losing)}`
        : to === "ALL"
          ? "Ligar para Todos — ninguém perde vagas agora"
          : `Mudar para ${target}`,
    requiresTyping: to === "ALL" ? "TODOS" : null,
    losing,
  };
}
