import { formatInstantDateTime } from "@/lib/date.utils";
import type { GroupSummary, MemberAdhesion, MemberState, Num, VipAutoRemove, VipOverview, VipResendAll } from "../infrastructure/vip-health-api";

/**
 * Apresentação da tela nova do Freela VIP. A regra "o que fazer agora" (tabela da §5 da spec) mora na API:
 * `nextAction` chega pronto e aqui só se traduz em selo, botão e texto. Nada é recalculado.
 */

export type HealthBadge = "STOPPED" | "ACTION" | "OK" | "PAUSED";

export const HEALTH_BADGE_META: Record<HealthBadge, { icon: string; label: string; variant: "destructive" | "warning" | "success" | "muted"; rank: number }> = {
  STOPPED: { icon: "✗", label: "Parado", variant: "destructive", rank: 0 },
  ACTION: { icon: "!", label: "Precisa de ação", variant: "warning", rank: 1 },
  OK: { icon: "✓", label: "Em dia", variant: "success", rank: 2 },
  PAUSED: { icon: "⏸", label: "Pausado", variant: "muted", rank: 3 },
};

const STOPPED_CODES = new Set(["RECONNECT_WHATSAPP", "CREATE_GROUP", "RETRY_GROUP", "BOT_OUT", "APPLY_DETAILS"]);

/** Selo a partir do código (§5): ✗ Parado, ! Precisa de ação, ✓ Em dia. Código desconhecido = "Precisa de ação". */
export function badgeForCode(code: string): HealthBadge {
  if (code === "UP_TO_DATE") return "OK";
  if (code === "PAUSED") return "PAUSED";
  return STOPPED_CODES.has(code) ? "STOPPED" : "ACTION";
}

export type VipSection = "lojas" | "membros" | "chamar" | "whatsapp" | "config" | "historico";
export const VIP_SECTIONS: Array<{ id: VipSection; label: string }> = [
  { id: "lojas", label: "Lojas" },
  { id: "membros", label: "Membros" },
  { id: "chamar", label: "Chamar os mais próximos" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "config", label: "Configuração" },
  { id: "historico", label: "Histórico" },
];

export function parseSection(value: string | null | undefined): VipSection | null {
  return VIP_SECTIONS.find((s) => s.id === value)?.id ?? null;
}

/** Seção para onde o botão principal aponta; sem ela, abre Membros (§2.2). */
export function sectionForCode(code: string): VipSection {
  switch (code) {
    case "CALL_NEAREST":
    case "WAIT_TOMORROW":
      return "chamar";
    case "CHOOSE_ROLES":
    case "WIDEN_RADIUS":
      return "config";
    case "PAUSED":
      return "lojas"; // lá aparece quais lojas estão fora do Premium
    case "REMOVE_PENDING":
    case "UP_TO_DATE":
      return "membros";
    case "BOT_OUT":
    case "APPLY_DETAILS":
    case "ADD_DEFAULT_PHONES":
    case "SYNC_GROUP":
    case "RETRY_GROUP":
    case "CREATE_GROUP":
    case "RECONNECT_WHATSAPP":
    case "CHECK_WHATSAPP":
      return "whatsapp";
    default:
      return "membros";
  }
}

export type PrimaryKind =
  | "reconnect" // abre o diálogo com os passos
  | "check" // conferir o WhatsApp de novo (refaz a leitura)
  | "create" // criar / tentar criar de novo (confirma)
  | "apply" // aplicar descrição e admins (confirma)
  | "sync" // ler o grupo (não manda mensagem)
  | "goto" // só abre a seção
  | "none"; // sem botão: texto

export interface PrimaryAction {
  code: string;
  kind: PrimaryKind;
  label: string;
  section: VipSection;
  /** Filtro de Membros ao abrir (ex.: gente a tirar no WhatsApp). */
  memberFilter?: MemberState;
}

/**
 * Traduz o `nextAction` da API em botão. O texto vem da API; a única troca é a de "Chamar os mais próximos"
 * por "Ver os mais próximos" enquanto o envio estiver desligado no servidor (§5, linha 9).
 */
export function primaryActionFor(code: string, label: string, autoCallEnabled: boolean): PrimaryAction {
  const section = sectionForCode(code);
  switch (code) {
    case "RECONNECT_WHATSAPP":
      return { code, kind: "reconnect", label, section };
    case "CHECK_WHATSAPP":
      return { code, kind: "check", label, section };
    case "CREATE_GROUP":
    case "RETRY_GROUP":
      return { code, kind: "create", label, section };
    case "APPLY_DETAILS":
    case "ADD_DEFAULT_PHONES":
      return { code, kind: "apply", label, section };
    case "SYNC_GROUP":
      return { code, kind: "sync", label, section };
    case "WAIT_TOMORROW":
    case "UP_TO_DATE":
    case "PAUSED":
      return { code, kind: "none", label, section };
    case "CALL_NEAREST":
      return { code, kind: "goto", label: autoCallEnabled ? label : "Ver os mais próximos", section };
    case "REMOVE_PENDING":
      return { code, kind: "goto", label, section, memberFilter: "REMOVE_PENDING" };
    default:
      return { code, kind: "goto", label, section };
  }
}

/** Mais urgente primeiro (✗ → ! → ✓); empate mantém a ordem da API. */
export function sortGroupsByHealth(groups: GroupSummary[]): GroupSummary[] {
  return groups
    .map((g, i) => ({ g, i }))
    .sort((a, b) => HEALTH_BADGE_META[badgeForCode(a.g.nextAction.code)].rank - HEALTH_BADGE_META[badgeForCode(b.g.nextAction.code)].rank || a.i - b.i)
    .map((x) => x.g);
}

export interface HealthTotals {
  groups: number;
  stopped: number;
  action: number;
  ok: number;
  paused: number;
}

/** Lojas sem grupo contam como "parado" (linha 3 da §5); WhatsApp fora conta todas como paradas. */
export function healthTotals(overview: VipOverview): HealthTotals {
  const whatsappDown = overview.whatsapp.connected === false;
  let stopped = 0;
  let action = 0;
  let ok = 0;
  let paused = 0;
  for (const g of overview.groups) {
    // Pausado ganha de WhatsApp fora: não há o que consertar até uma loja voltar ao Premium.
    const b = isGroupPaused(g) ? "PAUSED" : whatsappDown ? "STOPPED" : badgeForCode(g.nextAction.code);
    if (b === "PAUSED") paused++;
    else if (b === "STOPPED") stopped++;
    else if (b === "ACTION") action++;
    else ok++;
  }
  stopped += overview.premiumStoresWithoutGroup.length;
  return { groups: overview.groups.length + overview.premiumStoresWithoutGroup.length, stopped, action, ok, paused };
}

export function totalsLabel(t: HealthTotals): string {
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return [
    plural(t.groups, "grupo", "grupos"),
    plural(t.stopped, "parado", "parados"),
    t.action === 1 ? "1 precisa de ação" : `${t.action} precisam de ação`,
    `${t.ok} em dia`,
    ...(t.paused > 0 ? [t.paused === 1 ? "1 pausado" : `${t.paused} pausados`] : []),
  ].join(" · ");
}

/** Loja Premium sem grupo: a API não manda `nextAction` para ela, então só aqui "WhatsApp fora" ganha de "Criar grupo". */
export function noGroupAction(whatsappConnected: boolean | null): { code: string; label: string } {
  if (whatsappConnected === false) return { code: "RECONNECT_WHATSAPP", label: "Reconectar o WhatsApp (QR)" };
  if (whatsappConnected === null) return { code: "CHECK_WHATSAPP", label: "Conferir de novo" };
  return { code: "CREATE_GROUP", label: "Criar grupo" };
}

/** Quando o WhatsApp principal está fora, ele ganha de qualquer outra linha: uma correção vale para todos os grupos. */
export function effectiveNextAction(group: GroupSummary, whatsappConnected: boolean | null): { code: string; label: string } {
  if (isGroupPaused(group)) return { code: "PAUSED", label: group.nextAction.code === "PAUSED" ? group.nextAction.label : PAUSED_LABEL };
  if (whatsappConnected === false) return { code: "RECONNECT_WHATSAPP", label: "Reconectar o WhatsApp (QR)" };
  return { code: group.nextAction.code, label: group.nextAction.label };
}

// ---------- grupo pausado (loja fora do Premium) ----------

export const PAUSED_LABEL = "Pausado: loja fora do Premium";

/** Dica dos botões desligados enquanto o grupo está pausado (a API responderia 409 STORE_NOT_ENTERPRISE). */
export const PAUSED_HINT = "Indisponível: o grupo está pausado porque nenhuma loja dele está no Premium.";

/** Pausado quando a API manda `paused` ou a próxima ação `PAUSED`. API antiga (sem os campos) nunca pausa. */
export function isGroupPaused(g: Pick<GroupSummary, "paused" | "nextAction">): boolean {
  return g.paused === true || g.nextAction.code === "PAUSED";
}

/** Texto da faixa: "Pausado: loja fora do Premium (desde 14/12 20:05)", em horário de Brasília; sem data se a API não sabe. */
export function pausedBannerText(pausedSince: string | null | undefined): string {
  const since = pausedSince ? formatBrasilia(pausedSince) : "—";
  if (since === "—") return PAUSED_LABEL;
  // "14/12/2026 20:05" -> "14/12 20:05"
  const [date, time] = since.split(/,?\s+/);
  return `${PAUSED_LABEL} (desde ${date.slice(0, 5)} ${time})`;
}

// ---------- números ----------

export interface NumHelpText {
  how: string;
  source: string;
}

/** Texto de "como contamos" de um `Num` da API (vem pronto; o front só mostra). */
export function numHelp(n: Num): NumHelpText {
  return { how: n.how, source: n.source };
}

/** "0 de 18 (0%)" a partir de numerador/denominador; sem eles, só o valor. */
export function numRatioText(n: Num, asPercent = true): string {
  if (n.numerator !== undefined && n.denominator !== undefined) {
    const pct = asPercent ? ` (${Math.round(n.denominator === 0 ? 0 : (n.numerator / n.denominator) * 100)}%)` : "";
    return `${n.numerator} de ${n.denominator}${pct}`;
  }
  return asPercent && n.value <= 1 ? `${Math.round(n.value * 100)}%` : String(n.value);
}

export function vacanciesText(n: Num): string {
  return `${n.value} ${n.value === 1 ? "vaga" : "vagas"} em 30 dias`;
}

/** Números que a API manda como inteiro puro (não `Num`): a explicação segue o texto da §4 da spec. */
export function plainNumberHelp(kind: "inGroup" | "invited" | "candidates", g: GroupSummary): NumHelpText {
  const last = g.wa.lastSyncAt ? formatBrasilia(g.wa.lastSyncAt) : "nunca lido";
  switch (kind) {
    case "inGroup":
      return {
        how: `Pessoas que estavam no grupo do WhatsApp na última leitura (${last}), achadas pelo telefone do cadastro. ${g.target} é a meta do grupo (Configuração).`,
        source: "leitura do grupo no WhatsApp",
      };
    case "invited":
      return {
        how: "Receberam o convite (notificação no app + WhatsApp com o link) e não estavam no grupo na última leitura.",
        source: "convites enviados e leitura do grupo",
      };
    case "candidates":
      return {
        how: "Freelas que passam agora no filtro do grupo (raio, funções, nota mínima, ativos, sem bloqueio) e que ainda não foram chamados para este grupo.",
        source: "cadastro dos freelas e Configuração do grupo",
      };
  }
}

// ---------- datas e textos ----------

/** Data e hora de Brasília ("07/12/2026 14:10"), sempre no fuso de São Paulo. */
export function formatBrasilia(iso: string | null | undefined): string {
  if (!iso) return "—";
  return formatInstantDateTime(iso);
}

/** "há 3 dias", em dias corridos entre dois instantes. */
export function daysAgoText(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const days = Math.floor((now.getTime() - d.getTime()) / 86_400_000);
  if (days <= 0) return "hoje";
  return days === 1 ? "há 1 dia" : `há ${days} dias`;
}

export function distanceText(km: number | null, store: string | null): string {
  if (km === null) return "—";
  const n = km.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return store ? `${n} km · ${store}` : `${n} km`;
}

export function ratingText(rating: number | null, count?: number): string {
  if (rating === null) return "sem nota";
  const r = rating.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return count === undefined ? `★ ${r}` : `★ ${r} (${count})`;
}

export const MEMBER_STATE_LABELS: Record<MemberState, string> = {
  IN_GROUP: "No grupo",
  INVITED: "Convidado",
  LEFT: "Saiu",
  REMOVE_PENDING: "Tirar no WhatsApp",
  REMOVED: "Removido",
  FAILED: "Com problema",
  PENDING: "Na fila",
};

export const MEMBER_FILTERS: Array<{ id: "ALL" | MemberState; label: string; states: MemberState[] | null }> = [
  { id: "ALL", label: "Todos", states: null },
  { id: "IN_GROUP", label: "No grupo", states: ["IN_GROUP"] },
  { id: "INVITED", label: "Convidados", states: ["INVITED"] },
  { id: "LEFT", label: "Saíram", states: ["LEFT"] },
  { id: "REMOVE_PENDING", label: "Tirar no WhatsApp", states: ["REMOVE_PENDING"] },
  { id: "REMOVED", label: "Removidos", states: ["REMOVED"] },
  { id: "FAILED", label: "Com problema", states: ["FAILED", "PENDING"] },
];

export function countMembers(members: Array<{ state: MemberState }>, states: MemberState[] | null): number {
  return states === null ? members.length : members.filter((m) => states.includes(m.state)).length;
}

// ---------- Adesão ao VIP ----------

export type MemberOrder = "ENTRY" | "MOST_APPLIED" | "LEAST_APPLIED";
export const MEMBER_ORDERS: Array<{ id: MemberOrder; label: string }> = [
  { id: "ENTRY", label: "Como entraram" },
  { id: "MOST_APPLIED", label: "Mais candidaturas" },
  { id: "LEAST_APPLIED", label: "Menos candidaturas" },
];

/** Proporção de vagas do grupo a que a pessoa se candidatou; `null` = sem número ou sem vaga no grupo para comparar. */
function appliedRatio(a: MemberAdhesion | null | undefined): number | null {
  return a && a.posted > 0 ? a.applied / a.posted : null;
}

/**
 * Ordena a lista pela candidatura (candidatou ÷ vagas no grupo). Empate: mais vagas vistas primeiro; quem não tem
 * número vai para o fim nas duas direções. "Como entraram" mantém a ordem que veio da API.
 */
export function sortMembersByAdhesion<T extends { adhesion?: MemberAdhesion | null }>(members: T[], order: MemberOrder): T[] {
  if (order === "ENTRY") return members;
  const dir = order === "MOST_APPLIED" ? -1 : 1;
  return [...members].sort((a, b) => {
    const ra = appliedRatio(a.adhesion);
    const rb = appliedRatio(b.adhesion);
    if (ra === null || rb === null) return ra === rb ? 0 : ra === null ? 1 : -1;
    if (ra !== rb) return (ra - rb) * dir;
    return (b.adhesion?.posted ?? 0) - (a.adhesion?.posted ?? 0);
  });
}

/** "N de M pessoas (X%)": quem se candidatou a 1+ vaga entre quem viu 1+ vaga do grupo. Sem a conta, só o valor. */
export function adhesionPeopleText(n: Num): string {
  if (n.numerator === undefined || n.denominator === undefined) return String(n.value);
  const pct = n.denominator === 0 ? 0 : Math.round((n.numerator / n.denominator) * 100);
  return `${n.numerator} de ${n.denominator} ${n.denominator === 1 ? "pessoa" : "pessoas"} (${pct}%)`;
}

export const HISTORY_ACTION_LABELS: Record<string, string> = {
  CALL_NEAREST: "Chamou os mais próximos",
  CONFIG_UPDATED: "Mudou a configuração",
  SYNC: "Leu o grupo",
  ENSURE_GROUP: "Criou o grupo",
  APPLY_DETAILS: "Aplicou descrição e admins",
  ADD_MEMBER: "Adicionou uma pessoa",
  REMOVE_MEMBER: "Tirou uma pessoa do VIP",
  AUTO_REMOVE: "Saiu pela regra de falta ou nota",
  RESEND_INVITE: "Reenviou o convite",
  RESEND_ALL: "Ligou o reenvio do convite para todos",
  RESEND_ALL_STOP: "Parou o reenvio do convite para todos",
  RESEND_ALL_DONE: "Reenvio do convite para todos terminou",
  PLAN_LOST: "Saiu do Premium",
  PLAN_REGAINED: "Voltou ao Premium",
};

export function historyActionLabel(action: string): string {
  return HISTORY_ACTION_LABELS[action] ?? action;
}

// ---------- Saída automática (falta ou nota) ----------

const people = (n: number) => `${n} ${n === 1 ? "pessoa" : "pessoas"}`;

/** "4,5"; sem nota mínima no grupo (0), a regra olha só a falta. */
function autoRemoveRule(minRating: number): string {
  if (minRating <= 0) return "falta a uma vaga";
  const cut = minRating.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  return `falta a uma vaga ou fica com a média de avaliação abaixo de ${cut} (a nota mínima do grupo)`;
}

export function autoRemoveNotice(a: VipAutoRemove, minRating: number): { title: string; text: string } {
  const rule = autoRemoveRule(minRating);
  const n = a.leaving?.length ?? 0;
  if (a.enabled) {
    const now = a.leaving === null ? " Não deu para ver quem se enquadra agora." : n > 0 ? " Saem na próxima conferência:" : " Ninguém se enquadra agora.";
    return { title: "Saída automática ligada", text: `Quem ${rule} sai sozinho do grupo. O sistema confere a cada 10 minutos.${now}` };
  }
  const now =
    a.leaving === null
      ? " Não deu para ver quem sairia agora."
      : n > 0
        ? ` Se ligar, ${people(n)} ${n === 1 ? "sai" : "saem"} agora:`
        : " Se ligar, ninguém sai agora.";
  return { title: "Saída automática desligada", text: `Ninguém sai sozinho. A regra tira do grupo quem ${rule}.${now}` };
}

/** Linha da tela inicial, somando os grupos. `null` = nada a dizer (API antiga, ou ligada e sem ninguém). */
export function autoRemoveHomeLine(a: VipOverview["autoRemove"]): string | null {
  if (!a) return null;
  if (a.enabled) return a.leavingNow ? `Saída automática ligada: ${people(a.leavingNow)} ${a.leavingNow === 1 ? "sai" : "saem"} na próxima conferência.` : null;
  if (a.leavingNow === null) return "Saída automática desligada.";
  const who = a.leavingNow === 0 ? "ninguém sairia" : a.leavingNow === 1 ? "1 pessoa sairia" : `${a.leavingNow} pessoas sairiam`;
  return `Saída automática desligada: por falta ou nota, ${who} agora. Os nomes estão em Membros, dentro de cada grupo.`;
}

/** O que fazer com quem saiu da lista e ainda está no grupo do WhatsApp. */
export function removePendingText(m: { removalReason?: string | null }, autoRemoveOn: boolean): string {
  return m.removalReason && autoRemoveOn
    ? "O sistema tira esta pessoa do WhatsApp sozinho, com o número principal conectado. Se preferir, tire pelo celular e toque em Feito."
    : "Tire esta pessoa no WhatsApp pelo celular e depois toque em Feito.";
}

// ---------- Reenviar convite ----------

export function resendConfirmText(name: string, groupName: string): string {
  return `${name} recebe agora uma mensagem no WhatsApp com o link do grupo ${groupName} e uma notificação no app. A mensagem é paga, conta no limite de convites de hoje e não dá para desfazer. Cada pessoa recebe no máximo 1 convite por dia.`;
}

// ---------- Reenviar convite para todos ----------

const pluralPeople = (n: number) => `${n} ${n === 1 ? "pessoa" : "pessoas"}`;
const dayCount = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;

/** Quem fica de fora e por quê; só as linhas com número maior que zero. */
export function resendAllLeftOut(r: Pick<VipResendAll, "tooRecent" | "maxedOut" | "blocked" | "minDays" | "maxInvites">): string[] {
  const lines: string[] = [];
  if (r.tooRecent > 0) lines.push(`${pluralPeople(r.tooRecent)} ${r.tooRecent === 1 ? "convidada" : "convidadas"} há menos de ${dayCount(r.minDays)}`);
  if (r.maxedOut > 0) lines.push(`${pluralPeople(r.maxedOut)} que ${r.maxedOut === 1 ? "já recebeu" : "já receberam"} ${r.maxInvites} convites`);
  if (r.blocked > 0) {
    lines.push(`${pluralPeople(r.blocked)} que ${r.blocked === 1 ? "não pode receber" : "não podem receber"} (sem telefone, suspensa, bloqueada, com nota baixa ou que pediu para não receber)`);
  }
  return lines;
}

export function resendAllPace(r: Pick<VipResendAll, "perHour" | "dailyCap">): string {
  return `até ${r.perHour} por hora e ${r.dailyCap} por dia neste grupo, das 8h às 22h`;
}

export function resendAllConfirmText(r: VipResendAll): string {
  const out = resendAllLeftOut(r);
  return [
    `Vão receber o convite: ${pluralPeople(r.eligible)}. Cada mensagem é paga e não dá para desfazer.`,
    `Para o número do WhatsApp não ser bloqueado, os envios saem aos poucos: ${resendAllPace(r)}. Para terminar leva ${dayCount(r.daysNeeded)}.`,
    "Enquanto isso, o grupo não chama gente nova.",
    ...(out.length > 0 ? ["Ficam de fora:", ...out.map((l) => `• ${l}`)] : []),
  ].join("\n");
}

/** Sem ninguém para reenviar agora, mas com gente de fora: uma linha com o porquê. `null` = nada a dizer. */
export function resendAllNobodyText(r: VipResendAll): string | null {
  const out = resendAllLeftOut(r);
  if (r.eligible > 0 || out.length === 0) return null;
  return `Ninguém para reenviar agora: ${out.join("; ")}.`;
}

export function resendAllRunningText(r: VipResendAll): string {
  const sent = r.running?.sent ?? 0;
  const left = `${r.eligible === 1 ? "falta" : "faltam"} ${r.eligible}`;
  return `Reenvio em andamento: ${sent} ${sent === 1 ? "enviado" : "enviados"}, ${left}.`;
}

export function resendAllStartedText(s: { sentNow: number; remaining: number; daysNeeded: number }): string {
  const now = `${s.sentNow} ${s.sentNow === 1 ? "convite saiu" : "convites saíram"} agora`;
  if (s.remaining === 0) return `${now}. Ninguém falta.`;
  return `${now}. ${s.remaining === 1 ? "Falta 1, que sai" : `Faltam ${s.remaining}, que saem`} aos poucos em até ${dayCount(s.daysNeeded)}.`;
}

export const RESEND_ALL_STOP_TEXT =
  "Quem já recebeu continua com o convite. Quem ainda não recebeu não recebe. Dá para ligar de novo depois.";

// ---------- Chamar os mais próximos ----------

/** Por que o botão de envio não funciona agora (o envio inteiro é bloqueado só com `connected === false`; `null` não é fora do ar). */
export function sendBlockReason(args: { connected: boolean | null; selected: number }): string | null {
  if (args.connected === false) {
    return "Os convites saem pelo WhatsApp principal, que está desconectado. Reconecte e tente de novo. Sua seleção continua aqui.";
  }
  if (args.selected === 0) return "Marque pelo menos uma pessoa para enviar.";
  return null;
}

/** Convites que ainda cabem hoje depois de enviar `selected`. */
export function remainingAfterSend(wave: { dailyCap: number; sentToday: number }, selected: number): number {
  return Math.max(0, wave.dailyCap - wave.sentToday - selected);
}

export function inviteConfirmTitle(n: number): string {
  return `Enviar convite para ${n} ${n === 1 ? "pessoa" : "pessoas"}?`;
}

export function inviteConfirmText(groupName: string, remaining: number): string {
  const rest = remaining === 0 ? "hoje não cabe mais nenhum convite" : remaining === 1 ? "hoje ainda cabe 1 convite" : `hoje ainda cabem ${remaining} convites`;
  return `Cada pessoa recebe agora uma notificação no app e uma mensagem no WhatsApp do número principal com o link do grupo ${groupName}. As mensagens saem na hora e não dá para desfazer. Depois deste envio, ${rest}.`;
}

export function inviteSendLabel(n: number): string {
  return `Enviar ${n} ${n === 1 ? "convite" : "convites"}`;
}

export function inviteResultText(invited: number, skipped: number): string {
  const base = `${invited} ${invited === 1 ? "convite saiu" : "convites saíram"}.`;
  const sk = skipped > 0 ? ` ${skipped} ${skipped === 1 ? "pessoa foi pulada" : "pessoas foram puladas"} (veja o histórico).` : "";
  return `${base}${sk} Quem entrar no grupo aparece em Membros na próxima leitura.`;
}

export function inviteErrorText(code: string | null, fallback = "Não foi possível enviar os convites."): string {
  if (code === "ZAPI_DISCONNECTED") return "O WhatsApp principal está desconectado, então nenhum convite saiu. Reconecte e tente de novo.";
  if (code === "VIP_KEY_OFF") return "O envio de convites ainda não está ligado no servidor. Nenhum convite saiu.";
  return fallback;
}

/** Linha de WhatsApp do cartão: descreve o que a API mediu (não decide a ação, que vem em `nextAction`). */
export function whatsappLine(g: GroupSummary, whatsappConnected: boolean | null): string {
  if (whatsappConnected === false) return "WhatsApp principal desconectado";
  const issues: string[] = [];
  if (g.status === "FAILED") issues.push("grupo com falha");
  else if (g.status === "PENDING") issues.push("grupo ainda sendo criado");
  if (g.wa.botInGroup === false) issues.push("o número principal saiu do grupo");
  else if (g.wa.botIsAdmin === false) issues.push("o número principal não é admin");
  if ((g.wa.defaultPhonesMissing ?? 0) > 0) issues.push(`${g.wa.defaultPhonesMissing} número(s) padrão fora do grupo`);
  if (issues.length > 0) return `WhatsApp: ${issues.join("; ")}`;
  return g.wa.lastSyncAt ? `WhatsApp: tudo certo (lido ${formatBrasilia(g.wa.lastSyncAt)})` : "WhatsApp: tudo certo (grupo ainda não lido)";
}

/** Resultado de "Colocar os números padrão que faltam", em uma frase. */
export function defaultPhonesResultText(r: { added: number; notAdded: string[]; error?: string | null }): string {
  const partes: string[] = [];
  if (r.added > 0) partes.push(`${r.added} ${r.added === 1 ? "número entrou" : "números entraram"} no grupo.`);
  if (r.notAdded.length > 0)
    partes.push(
      `${r.notAdded.length === 1 ? "Este ainda não aparece" : "Estes ainda não aparecem"} no grupo (pode ter recebido só o convite): ${r.notAdded.join(", ")}.`,
    );
  if (r.error) partes.push(`O WhatsApp respondeu: ${r.error}`);
  if (partes.length === 0) partes.push("Nenhum número padrão estava faltando.");
  return partes.join(" ");
}
