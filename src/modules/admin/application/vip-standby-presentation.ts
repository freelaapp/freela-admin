import type { VipMemberActivity, VipMemberActivityItem, VipStandbyConfig } from "../infrastructure/freela-vip-api";

/** Aviso de inatividade por freela (`providerGlobalId`); sem aviso quando a chave está desligada. */
export function vipActivityByProvider(activity: VipMemberActivity | undefined): Map<string, VipMemberActivityItem> {
  const out = new Map<string, VipMemberActivityItem>();
  if (!activity?.enabled) return out;
  for (const item of activity.items) out.set(item.providerGlobalId, item);
  return out;
}

/** Quantas pessoas da lista estão com o aviso (para o resumo no topo da lista). */
export function vipActivityNoticeCount(activity: VipMemberActivity | undefined): number {
  if (!activity?.enabled) return 0;
  return activity.items.filter((i) => i.showNotice).length;
}

export function vipActivitySummary(activity: VipMemberActivity | undefined): string | null {
  const n = vipActivityNoticeCount(activity);
  if (n === 0 || !activity?.thresholdDays) return null;
  return `${n} ${n === 1 ? "pessoa está" : "pessoas estão"} sem serviço há ${activity.thresholdDays} dias ou mais. É só um aviso: ninguém sai da lista sozinho.`;
}

/** "há 2 dias" / "hoje" na fila do stand-by. */
export function vipWaitingLabel(days: number): string {
  if (days <= 0) return "entrou hoje";
  return days === 1 ? "espera há 1 dia" : `espera há ${days} dias`;
}

export const STANDBY_NOT_APPROVE_CONFIRM =
  "A pessoa recebe um aviso neutro, sem motivo, e o cadastro dela continua igual. A nota abaixo é só interna.";

/** Valida o campo de dias do aviso: inteiro de 1 a 365. */
export function validateInactivityDays(raw: string): { value: number | null; error: string | null } {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return { value: null, error: "Digite só números, de 1 a 365." };
  const n = Number(text);
  if (n < 1 || n > 365) return { value: null, error: "Os dias precisam ficar entre 1 e 365." };
  return { value: n, error: null };
}

export function vipStandbyConfigStatus(config: Pick<VipStandbyConfig, "enabled" | "persisted">): string {
  return config.enabled
    ? "Stand-by e aviso ligados."
    : `Stand-by e aviso desligados na API${config.persisted ? "" : " (valor padrão: 30 dias)"}. Pode editar agora: vale quando a chave for ligada.`;
}
