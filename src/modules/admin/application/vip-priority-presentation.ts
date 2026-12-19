import { toWall, type VacancyShift } from "@/lib/vacancy-clock";
import type { VipPriorityConfig, VipWindowView } from "../infrastructure/vip-priority-api";

export const PRIORITY_WINDOW_MAX = 720;
export const RELEASE_BEFORE_START_MAX = 1440;

/** Inteiro de 0 até o limite; texto de erro em português simples. */
export function validateMinutes(raw: string, max: number): { value: number | null; error: string | null } {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return { value: null, error: `Digite só números, de 0 a ${max}.` };
  const n = Number(text);
  if (n > max) return { value: null, error: `O valor precisa ficar entre 0 e ${max} minutos.` };
  return { value: n, error: null };
}

export function vipPriorityConfigStatus(
  config: Pick<VipPriorityConfig, "enabled" | "persisted" | "priorityWindowMinutes">,
): string {
  if (!config.enabled) {
    return `Janela do grupo VIP desligada na API${config.persisted ? "" : " (valores padrão: 0 e 60 minutos)"}. Pode editar agora: vale quando a chave for ligada.`;
  }
  return config.priorityWindowMinutes > 0
    ? `O grupo VIP recebe a vaga ${config.priorityWindowMinutes} minutos antes dos outros.`
    : "A vaga sai junto em todos os grupos.";
}

/** Como a vaga sai quando não há janela (o padrão desde 15/12/2026). */
export const VIP_NO_WINDOW_EXPLANATION =
  "A vaga sai ao mesmo tempo no grupo VIP e nos grupos da cidade. Quem está no grupo VIP fica na frente na ordem dos candidatos. Para o grupo VIP receber antes, escreva quantos minutos a vaga fica só nele.";

/** A regra, com os dois números do rascunho, em uma frase que diz o que cada um é. */
export function vipPriorityExplanation(windowMinutes: number | null, beforeStartMinutes: number | null): string {
  if (windowMinutes === 0) return VIP_NO_WINDOW_EXPLANATION;
  const w = windowMinutes === null ? "N" : String(windowMinutes);
  const b = beforeStartMinutes === null ? "M" : String(beforeStartMinutes);
  return `A vaga fica ${w} minutos só no grupo VIP e depois sai para todos. Se faltarem menos de ${b} minutos para o início, ela sai antes: vale o que vier primeiro. Vaga preenchida não é liberada. Vaga publicada com menos de ${b} minutos de antecedência vai direto para todos.`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

const REASON_LABEL: Record<string, string> = {
  WINDOW_END: "fim da janela do grupo VIP",
  BEFORE_START: "faltavam poucos minutos para o início",
  ADMIN: "liberada pela equipe",
};

/**
 * Linha de situação da vaga: até quando só no VIP, ou quem/quando liberou. `null` = nada a mostrar.
 * As horas são instantes e saem no relógio da cidade da vaga (`shift`; sem ele, como antes).
 */
export function vipWindowLine(
  w: VipWindowView | null | undefined,
  now: Date = new Date(),
  shift?: VacancyShift,
): string | null {
  if (!w || !w.enabled) return null;
  if (w.releasedAt) {
    const why = REASON_LABEL[w.releaseReason ?? ""] ?? "liberada";
    const who = w.releaseReason === "ADMIN" && w.releasedByName ? ` por ${w.releasedByName}` : "";
    return `Liberada para todos em ${formatDateTime(toWall(w.releasedAt, shift))}${who} (${why}).`;
  }
  if (w.vipOnly) {
    // Vaga preenchida ou cancelada na janela nunca é solta (a varredura só solta vaga aberta): sem isto a ficha
    // diria "depois sai para todos" para sempre.
    if (w.status !== "OPEN") return "Ficou só no grupo VIP (preenchida ou encerrada antes de abrir para todos).";
    // Prazo vencido e ainda sem registro de liberação: a varredura está para soltar.
    if (w.vipUntil && new Date(w.vipUntil).getTime() <= now.getTime()) return "Saindo para todos…";
    return w.vipUntil
      ? `Só no grupo VIP até ${formatDateTime(toWall(w.vipUntil, shift))}; depois sai para todos.`
      : "Só no grupo VIP, sem prazo definido.";
  }
  return null;
}

export const VIP_RELEASE_CONFIRM =
  "Os grupos de WhatsApp da cidade e o aviso geral aos freelancers saem agora. Fica registrado quem liberou e quando. Não dá para voltar a vaga para o grupo VIP.";
