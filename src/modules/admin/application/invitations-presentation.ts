import type { InvitationItem } from "@/modules/admin/infrastructure/invitations-api";

/**
 * Textos do registro de convites e respostas (risco trabalhista F4, A1; `ux-f3-f4.md` §4.5). Funções
 * puras: o resumo (a conta e a fonte), o tipo e o resultado de cada linha vêm prontos da API; aqui só
 * se monta a linha em horário de Brasília.
 */

const SP_TZ = "America/Sao_Paulo";

export const INVITATIONS_DISABLED_TEXT = "O registro de convites ainda não está ligado.";
export const INVITATIONS_EMPTY_TEXT = "Nenhum convite neste período.";
export const INVITATIONS_ERROR_TEXT = "Não foi possível carregar os convites.";

export const INVITATION_PERIODS = [
  { days: 30, label: "Últimos 30 dias" },
  { days: 90, label: "Últimos 90 dias" },
  { days: 365, label: "Últimos 12 meses" },
] as const;

export type InvitationPeriodDays = (typeof INVITATION_PERIODS)[number]["days"];

const CHANNEL_LABELS: Record<string, string> = {
  WHATSAPP: "WhatsApp",
  PAGE: "página do link",
  SITE: "site",
  APP: "app",
  PUSH: "push",
  ADMIN: "suporte",
  SYSTEM: "sistema",
  OTHER: "outro",
};

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

interface BrParts {
  y: string;
  m: string;
  d: string;
  hh: string;
  mm: string;
  weekday: number;
}

function brParts(iso: string): BrParts | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: SP_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const y = get("year");
  const m = get("month");
  const d = get("day");
  // Dia da semana do dia civil de Brasília (meio-dia UTC do mesmo dia não muda de data).
  const weekday = new Date(`${y}-${m}-${d}T12:00:00.000Z`).getUTCDay();
  return { y, m, d, hh: get("hour"), mm: get("minute"), weekday };
}

/** "14h05" em Brasília. */
export function hourBr(iso: string | null | undefined): string {
  const p = iso ? brParts(iso) : null;
  return p ? `${p.hh}h${p.mm}` : "—";
}

/** "22/11 14h05" em Brasília. */
export function dayHourBr(iso: string | null | undefined): string {
  const p = iso ? brParts(iso) : null;
  return p ? `${p.d}/${p.m} ${p.hh}h${p.mm}` : "—";
}

function sameBrDay(a: string, b: string): boolean {
  const pa = brParts(a);
  const pb = brParts(b);
  return !!pa && !!pb && pa.y === pb.y && pa.m === pb.m && pa.d === pb.d;
}

/** Dia de hoje em Brasília, AAAA-MM-DD. */
export function brasiliaDay(now: Date = new Date()): string {
  const p = brParts(now.toISOString());
  return p ? `${p.y}-${p.m}-${p.d}` : now.toISOString().slice(0, 10);
}

/** O período "últimos N dias", contando hoje (dias civis de Brasília). */
export function periodOfLastDays(days: number, now: Date = new Date()): { from: string; to: string } {
  const to = brasiliaDay(now);
  const [y, m, d] = to.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, d - (days - 1)));
  return { from: start.toISOString().slice(0, 10), to };
}

export function channelLabel(channel: string | null | undefined): string | null {
  if (!channel) return null;
  return CHANNEL_LABELS[channel] ?? channel.toLowerCase();
}

/** "22/11 14h05 · Bar do Zé · Garçom" (quando foi o convite, a empresa e o cargo). */
export function invitationHeadLine(item: InvitationItem): string {
  const when = item.sentAt ? dayHourBr(item.sentAt) : "Sem data de envio";
  return [when, item.contractor.name, item.vacancy.title ?? "Vaga sem título"].join(" · ");
}

/** "turno sáb 29/11, 18h" (a hora em Brasília; minuto só quando não é hora cheia). */
export function invitationShiftLine(item: InvitationItem): string | null {
  const p = item.vacancy.startTime ? brParts(item.vacancy.startTime) : null;
  if (!p) return null;
  const hour = p.mm === "00" ? `${Number(p.hh)}h` : `${Number(p.hh)}h${p.mm}`;
  return `turno ${WEEKDAYS[p.weekday]} ${p.d}/${p.m}, ${hour}`;
}

/** 'Pré-seleção ("Ainda pode ir?") · WhatsApp'. */
export function invitationTypeLine(item: InvitationItem): string {
  const ch = channelLabel(item.channel);
  return ch ? `${item.typeLabel} · ${ch}` : item.typeLabel;
}

/** Resultados em que a hora entra logo depois do verbo: "Recusou às 14h20 ("Não posso")". */
const VERB_FIRST = new Set(["ACCEPTED", "DECLINED", "CONFIRMED", "APPLIED"]);

/**
 * A resposta da linha. O rótulo vem da API (com a conta dos pontos); aqui entra a hora em Brasília.
 * - "Recusou às 14h20 ("Não posso")" · "Aceitou às 14h20" (no mesmo dia do convite);
 * - "Recusou em 23/11 às 09h10 ("Não posso")" (em outro dia);
 * - os outros rótulos ("Não respondeu (prazo 14h30)", "Saiu depois de aceitar (30 h antes, sem
 *   pontos)", "Saiu pelo limite de turnos"…) ficam como vieram, com "· 23/11 09h10" quando há hora.
 * - sem resposta ainda (antes do prazo): "Aguardando resposta (prazo 14h30)".
 */
export function invitationResultLine(item: InvitationItem): string {
  const r = item.result;
  if (!r) {
    return item.deadlineAt
      ? `Aguardando resposta (prazo ${hourBr(item.deadlineAt)})`
      : "Aguardando resposta";
  }
  if (r.outcome === "NO_RESPONSE") return r.label;
  if (VERB_FIRST.has(r.outcome)) {
    const at = item.sentAt && sameBrDay(item.sentAt, r.at) ? `às ${hourBr(r.at)}` : `em ${dayHourBr(r.at).replace(" ", " às ")}`;
    const space = r.label.indexOf(" ");
    return space < 0 ? `${r.label} ${at}` : `${r.label.slice(0, space)} ${at}${r.label.slice(space)}`;
  }
  return r.at ? `${r.label} · ${dayHourBr(r.at)}` : r.label;
}

/** As empresas (ou freelancers) que aparecem nas linhas, para o filtro, sem repetir. */
export function filterOptionsOf(
  items: InvitationItem[],
  by: "contractor" | "provider",
): Array<{ id: string; name: string }> {
  const seen = new Map<string, string>();
  for (const it of items) {
    if (by === "contractor") {
      if (!seen.has(it.contractor.id)) seen.set(it.contractor.id, it.contractor.name);
    } else if (it.provider.providerGlobalId && !seen.has(it.provider.providerGlobalId)) {
      seen.set(it.provider.providerGlobalId, it.provider.name);
    }
  }
  return [...seen.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
