import type {
  VipDeleteResult,
  VipGroupDetails,
  VipGroupStatus,
  VipMemberSource,
  VipMemberWhatsappState,
  VipStoreSummary,
  VipSyncResult,
} from "../infrastructure/vip-groups-api";

/** Variantes aceitas pelo `Badge` do painel. */
export type VipBadgeVariant = "default" | "secondary" | "destructive" | "outline" | "success" | "warning";

export const VIP_GROUP_STATUS_LABELS: Record<VipGroupStatus, string> = {
  NONE: "Sem grupo",
  PENDING: "Pendente",
  ACTIVE: "Ativo",
  FAILED: "Falhou",
};

export function vipGroupStatusVariant(status: VipGroupStatus): VipBadgeVariant {
  if (status === "ACTIVE") return "success";
  if (status === "FAILED") return "destructive";
  if (status === "PENDING") return "warning";
  return "outline";
}

export const VIP_WHATSAPP_STATE_LABELS: Record<VipMemberWhatsappState, string> = {
  PENDING: "Fora do grupo",
  IN_GROUP: "No grupo",
  INVITED: "Convite enviado (ainda não entrou)",
  FAILED: "Falhou",
  REMOVE_PENDING: "Remover no WhatsApp",
};

export function vipWhatsappStateVariant(state: VipMemberWhatsappState): VipBadgeVariant {
  if (state === "IN_GROUP") return "success";
  if (state === "FAILED") return "destructive";
  return "warning";
}

export const VIP_SOURCE_LABELS: Record<VipMemberSource, string> = {
  FUNNEL: "Funil",
  TEAM: "Equipe",
};

export function vipStorePendingSummary(s: Pick<VipStoreSummary, "pendingAdd" | "pendingRemove">): string {
  const parts: string[] = [];
  if (s.pendingAdd > 0) parts.push(`${s.pendingAdd} fora do grupo`);
  if (s.pendingRemove > 0) parts.push(`${s.pendingRemove} para remover no WhatsApp`);
  return parts.length ? parts.join(" · ") : "Tudo em dia";
}

/** Spec §10: lista vazia = vaga pública — a equipe precisa ver isso. */
export const VIP_EMPTY_LIST_WARNING = "Lista vazia: as vagas desta loja estão públicas.";

export function vipEmptyListWarning(activeMembers: number): string | null {
  return activeMembers === 0 ? VIP_EMPTY_LIST_WARNING : null;
}

/** Rótulo do botão de criação do grupo; `null` = grupo ativo, sem botão. */
export function vipGroupActionLabel(status: VipGroupStatus): string | null {
  if (status === "NONE") return "Criar grupo";
  if (status === "FAILED" || status === "PENDING") return "Tentar criar de novo";
  return null;
}

/**
 * Quantos o "Adicionar pendentes ao grupo" vai tentar: fora do grupo
 * (PENDING/FAILED) e com cadastro ativo — o `syncMissing` da API pula o
 * freela banido (`providerActive: false`), então ele não entra na conta.
 */
export function vipMembersPendingAdd(
  members: Array<{ whatsappState: VipMemberWhatsappState; providerActive?: boolean }>,
): number {
  return members.filter(
    (m) => m.providerActive !== false && (m.whatsappState === "PENDING" || m.whatsappState === "FAILED"),
  ).length;
}

/**
 * Quantos já receberam o convite e ainda não entraram (`INVITED`, só com cadastro ativo). O botão "Conferir quem
 * entrou" depende deles: a reconferência roda dentro do `sync`, e sem PENDING/FAILED o botão antigo nem aparecia.
 */
export function vipMembersInvited(members: Array<{ whatsappState: VipMemberWhatsappState; providerActive?: boolean }>): number {
  return members.filter((m) => m.providerActive !== false && m.whatsappState === "INVITED").length;
}

export function vipEnsureResultMessage(group: { status: VipGroupStatus; lastError: string | null }): {
  ok: boolean;
  text: string;
} {
  if (group.status === "ACTIVE") return { ok: true, text: "Grupo VIP ativo." };
  return { ok: false, text: `Grupo não criado: ${group.lastError ?? "erro no WhatsApp"}` };
}

export function vipSyncResultMessage(r: VipSyncResult): string {
  const confirmed = r.confirmed ?? 0;
  const confirmedText = `${confirmed} ${confirmed === 1 ? "convidado entrou" : "convidados entraram"} no grupo.`;
  if (r.attempted === 0) {
    return confirmed > 0
      ? confirmedText
      : "Ninguém para adicionar agora. Quem foi convidado e ainda não entrou continua aguardando.";
  }
  const parts = [`${r.added} de ${r.attempted} adicionados ao grupo.`];
  if (confirmed > 0) parts.push(confirmedText);
  if (r.invited && r.invited > 0) {
    parts.push(`${r.invited} convidados ainda não entraram (o convite foi enviado; não convidamos de novo).`);
  }
  if (r.failed > 0) parts.push("Veja o erro de quem ficou de fora.");
  return parts.join(" ");
}

export function vipAddResultMessage(member: { whatsappState: VipMemberWhatsappState }): string {
  return member.whatsappState === "IN_GROUP"
    ? "VIP adicionado e colocado no grupo."
    : "VIP adicionado à lista (ainda fora do grupo do WhatsApp).";
}

export function vipRemoveResultMessage(member: { whatsappState: VipMemberWhatsappState }): string {
  return member.whatsappState === "REMOVE_PENDING"
    ? "Tirado da lista. Falta remover no grupo do WhatsApp e marcar “Feito”."
    : "Tirado da lista.";
}

/** Quebra o campo "Números admins" (vírgula, ponto e vírgula ou linha) em telefones só com dígitos. */
export function parseAdminPhonesInput(raw: string): string[] {
  return raw
    .split(/[\n,;]+/)
    .map((p) => p.replace(/\D/g, ""))
    .filter(Boolean);
}

/** Telefone de admin plausível: 10 ou 11 dígitos (com DDD), com ou sem 55 na frente. */
export function isValidAdminPhone(digits: string): boolean {
  const national = digits.startsWith("55") && digits.length >= 12 ? digits.slice(2) : digits;
  return national.length === 10 || national.length === 11;
}

/** Mensagem final do "Criar grupo": o grupo, a descrição e os admins. */
export function vipCreateResultMessage(
  group: { status: VipGroupStatus; lastError: string | null },
  details: VipGroupDetails | null,
): { ok: boolean; text: string; warnings: string[] } {
  const base = vipEnsureResultMessage(group);
  if (!base.ok) return { ...base, warnings: [] };
  const warnings = details?.warnings ?? [];
  return {
    ok: true,
    text: warnings.length > 0 ? "Grupo VIP criado, com avisos." : "Grupo VIP criado com descrição e admins.",
    warnings,
  };
}

/**
 * O que "Excluir grupo VIP" faz de verdade, em itens para o diálogo. O texto do grupo no WhatsApp espelha o
 * `DELETE_GROUP_EXPLAINER` da API (que ainda não o expõe por rota): o grupo CONTINUA no WhatsApp com quem
 * está nele; só o bot sai. A exclusão vale para o grupo inteiro, com todas as lojas dele.
 */
export function vipDeleteExplainerItems(storeNames: string[]): string[] {
  const scope =
    storeNames.length > 1
      ? `Vale para o grupo inteiro, com todas as lojas dele (${storeNames.join(", ")}): a lista VIP de todas elas é desativada.`
      : "A lista VIP desta loja é desativada: ninguém mais fica na frente na ordem dos candidatos.";
  return [
    scope,
    "As vagas abertas que eram só para os VIPs voltam a ser públicas.",
    "O grupo continua no WhatsApp com quem está nele (os freelas e a equipe). Só o bot sai; para encerrar o grupo, a equipe remove as pessoas pelo celular.",
    "Nada é apagado: o grupo só é desativado e o histórico fica guardado. Criar o grupo de novo gera outro grupo no WhatsApp, sem as pessoas de agora.",
  ];
}

/** Toast de sucesso da exclusão (o aviso do bot vai à parte, em `vipDeleteWarning`, para não sumir). */
export function vipDeleteResultMessage(r: VipDeleteResult): string {
  return r.removedMembers > 0
    ? `Grupo VIP excluído. ${r.removedMembers} ${r.removedMembers === 1 ? "pessoa saiu" : "pessoas saíram"} da lista e as vagas só VIP voltaram a ser públicas.`
    : "Grupo VIP excluído. As vagas só VIP voltaram a ser públicas.";
}

/** Aviso que fica na tela até a equipe fechar: o bot não saiu, ou o grupo segue ativo no WhatsApp. */
export function vipDeleteWarning(r: VipDeleteResult): string | null {
  return r.warning ?? null;
}

/** O nome digitado confere com o do grupo (sem diferença de maiúsculas ou espaços)? */
export function vipDeleteNameMatches(typed: string, groupName: string): boolean {
  const norm = (v: string) => v.replace(/\s+/g, " ").trim().toLowerCase();
  return norm(typed).length > 0 && norm(typed) === norm(groupName);
}

// ─── Grupo e ciclo de 1+ lojas ───────────────────────────────────────────────
/** Marca/desmarca uma loja mantendo a ORDEM de escolha: a primeira marcada é a principal. */
export function toggleStoreSelection(selected: string[], id: string): string[] {
  return selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
}

/** "Loja A, Loja B" das lojas de um grupo; sem grupo, o nome da própria linha. */
export function vipGroupStoresLabel(summary: {
  storeName: string;
  groupStores?: Array<{ storeName: string }>;
}): string {
  const names = summary.groupStores?.map((s) => s.storeName) ?? [];
  return names.length > 1 ? names.join(", ") : summary.storeName;
}

/**
 * A API devolve UMA LINHA POR LOJA; as lojas do mesmo grupo repetem o `groupId`, o estado e os membros.
 * Para a tela contar e listar GRUPOS, junta as linhas de mesmo `groupId` em uma só (a da loja principal,
 * a primeira de `groupStores`; sem ela, a primeira que apareceu). Linha sem `groupId` fica como está.
 */
export function vipDistinctGroupRows<
  T extends { contractorUserId: string; groupId?: string | null; groupStores?: Array<{ contractorUserId: string }> },
>(rows: T[]): T[] {
  const out: T[] = [];
  const indexOf = new Map<string, number>();
  for (const row of rows) {
    if (!row.groupId) {
      out.push(row);
      continue;
    }
    const at = indexOf.get(row.groupId);
    if (at === undefined) {
      indexOf.set(row.groupId, out.length);
      out.push(row);
    } else if (row.groupStores?.[0]?.contractorUserId === row.contractorUserId) {
      out[at] = row; // a principal representa o grupo
    }
  }
  return out;
}

/** Texto do resumo do que será criado ("1 loja" / "3 lojas: a primeira é a principal"). */
export function vipSelectionSummary(count: number): string {
  if (count === 0) return "Escolha pelo menos uma loja.";
  if (count === 1) return "Grupo de 1 loja.";
  return `Grupo de ${count} lojas. A primeira que você marcou é a principal; todos os VIPs do grupo recebem as vagas das ${count} lojas.`;
}

// ─── Mudar as lojas de um grupo já criado ────────────────────────────────────
export interface GroupStoreRow {
  id: string;
  name: string;
  /** A loja principal (a primeira do grupo). */
  isPrimary: boolean;
}

/**
 * Lojas do grupo, na ordem da API (principal primeiro), com o nome. O nome vem das linhas da lista de
 * grupos (`groupStores`); sem nome conhecido, mostra "Loja" para a tela não quebrar.
 */
export function vipGroupStoreRows(
  storeIds: string[],
  known: Array<{ contractorUserId: string; storeName: string }>,
): GroupStoreRow[] {
  const nameOf = new Map(known.map((s) => [s.contractorUserId, s.storeName]));
  return storeIds.map((id, i) => ({ id, name: nameOf.get(id) ?? "Loja", isPrimary: i === 0 }));
}

/** O grupo nunca fica sem loja: com uma só, o botão de tirar fica desligado. */
export function canRemoveGroupStore(storeCount: number): boolean {
  return storeCount > 1;
}

export function vipRemoveStoreConfirm(name: string, willBePrimaryChange: boolean): string {
  return (
    `Tirar ${name} deste grupo VIP?\n\n` +
    "A lista continua igual, mas quem está nela deixa de ficar na frente na ordem dos candidatos desta loja." +
    (willBePrimaryChange ? "\n\nEsta é a loja principal: a próxima loja da lista passa a ser a principal." : "")
  );
}
