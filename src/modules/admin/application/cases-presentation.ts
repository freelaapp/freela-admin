import { apiErrorOf } from "../infrastructure/api-error";
import type {
  CaseBand,
  CaseCounts,
  CaseFilters,
  CaseGroup,
  CaseListItem,
  CaseTab,
} from "../infrastructure/cases-api";

/** Textos e contas da lista de casos. Puro: sem React e sem rede. */

/** Central desligada (`FEATURE_DISABLED`) ou API de antes, sem a rota. */
export function isCasesUnavailable(err: unknown): boolean {
  if (!err) return false;
  const { status, code } = apiErrorOf(err);
  return status === 404 && code !== "CASE_NOT_FOUND";
}

export const DEFAULT_CASE_FILTERS: CaseFilters = {
  tab: "TO_DO",
  group: null,
  owner: null,
  legacy: false,
  closedBy: null,
  companyUserId: null,
  cityId: null,
  from: null,
  to: null,
};

export const TAB_LABELS: Record<CaseTab, string> = {
  TO_DO: "Para resolver",
  WAITING: "Esperando resposta",
  WATCHING: "Sistema cuidando",
  CLOSED: "Resolvidos",
};
export const GROUP_LABELS: Record<CaseGroup, string> = {
  STAFFING: "Sem gente",
  PRESENCE: "Presença",
  PENALTY: "Punição",
  MONEY: "Dinheiro",
  CONVERSATION: "Conversas",
};
export const BAND_LABELS: Record<CaseBand, string> = {
  NOW: "Agora",
  OVERDUE: "Passou do prazo",
  TODAY: "Vence hoje",
  LATER: "Depois",
  NO_DUE: "Sem prazo definido",
};

// ---------------------------------------------------------------------------
// Filtros ↔ endereço. A busca NÃO entra: nome e telefone ficariam no histórico do navegador.

type Param = "situacao" | "assunto" | "dono" | "por";
const SLUGS: Record<Param, Record<string, string>> = {
  situacao: { WAITING: "esperando", WATCHING: "cuidando", CLOSED: "resolvidos" },
  assunto: {
    STAFFING: "sem-gente",
    PRESENCE: "presenca",
    PENALTY: "punicao",
    MONEY: "dinheiro",
    CONVERSATION: "conversas",
  },
  dono: { me: "eu", none: "ninguem" },
  por: { SYSTEM: "sistema", ADMIN: "equipe" },
};

const valueOf = <T extends string>(param: Param, slug: string | null): T | null =>
  (Object.keys(SLUGS[param]).find((key) => SLUGS[param][key] === slug) as T | undefined) ?? null;

const idParam = (value: string | null) =>
  value && /^[A-Za-z0-9-]{1,64}$/.test(value) ? value : null;
const textParam = (value: string | null) => {
  const text = value?.trim();
  return text && text.length <= 80 ? text : null;
};
function dayParam(value: string | null): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? value : null;
}

/** Aplica a mudança e mantém o que só vale em uma situação. */
export function withFilters(current: CaseFilters, next: Partial<CaseFilters>): CaseFilters {
  const merged = { ...current, ...next };
  return merged.tab === "CLOSED" ? merged : { ...merged, closedBy: null };
}

export function filtersFromParams(params: { get(name: string): string | null }): CaseFilters {
  return withFilters(DEFAULT_CASE_FILTERS, {
    tab: valueOf<CaseTab>("situacao", params.get("situacao")) ?? "TO_DO",
    group: valueOf<CaseGroup>("assunto", params.get("assunto")),
    owner: valueOf<"me" | "none">("dono", params.get("dono")),
    legacy: params.get("antigos") === "1",
    closedBy: valueOf<"SYSTEM" | "ADMIN">("por", params.get("por")),
    companyUserId: idParam(params.get("empresa")),
    cityId: textParam(params.get("cidade")),
    from: dayParam(params.get("de")),
    to: dayParam(params.get("ate")),
  });
}

/** `?situacao=…` só com o que foge do padrão; vazio no padrão. */
export function filtersToQuery(filters: CaseFilters): string {
  const params = new URLSearchParams();
  const put = (name: string, value: string | null | undefined) => {
    if (value) params.set(name, value);
  };
  put("situacao", SLUGS.situacao[filters.tab]);
  put("assunto", filters.group && SLUGS.assunto[filters.group]);
  put("dono", filters.owner && SLUGS.dono[filters.owner]);
  put("antigos", filters.legacy ? "1" : null);
  put("por", filters.closedBy && SLUGS.por[filters.closedBy]);
  put("empresa", filters.companyUserId);
  put("cidade", filters.cityId);
  put("de", filters.from);
  put("ate", filters.to);
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function activeFilterCount(filters: CaseFilters, search: string): number {
  const { group, owner, closedBy, companyUserId, cityId, from, to } = filters;
  return [group, owner, closedBy, companyUserId, cityId, from, to, search].filter(Boolean).length;
}

// ---------------------------------------------------------------------------
// Textos

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const casesLabel = (n: number) => plural(n, "caso", "casos");
export const newCasesLabel = (n: number) => plural(n, "caso novo", "casos novos");

export function countsSummary(counts: CaseCounts): { urgent: string[]; system: string | null } {
  const urgent = [
    counts.now > 0 ? plural(counts.now, "é para agora", "são para agora") : null,
    counts.overdue > 0 ? plural(counts.overdue, "passou do prazo", "passaram do prazo") : null,
  ].filter((text): text is string => text !== null);
  const solved = counts.closedTodayBySystem ?? 0;
  return { urgent, system: solved > 0 ? `o sistema resolveu ${solved} hoje` : null };
}

const brasilia = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", ...options });
const HOUR = brasilia({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const DAY = brasilia({ day: "2-digit", month: "2-digit" });

/** "14h05", no horário de Brasília. */
export const hourLabel = (at: string | number) => HOUR.format(new Date(at)).replace(":", "h");
/** "27/12", no dia de Brasília. */
export const dayLabel = (at: string | number) => DAY.format(new Date(at));

/** Uma faixa nova sempre que `band` muda. Nunca reordena: a ordem é da API. */
export function bandGroups(items: CaseListItem[]): { band: CaseBand; items: CaseListItem[] }[] {
  const groups: { band: CaseBand; items: CaseListItem[] }[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last?.band === item.band) last.items.push(item);
    else groups.push({ band: item.band, items: [item] });
  }
  return groups;
}
