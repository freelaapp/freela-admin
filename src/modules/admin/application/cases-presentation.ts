import { ZodError } from "zod";

import { apiErrorOf } from "../infrastructure/api-error";
import type {
  CaseBand,
  CaseChoiceView,
  CaseCounts,
  CaseDetail,
  CaseFilters,
  CaseGroup,
  CaseListItem,
  CaseStageView,
  CaseTab,
  CaseTimelineItem,
  CaseTopic,
} from "../infrastructure/cases-api";

/** Textos e contas da lista e do caso aberto. Puro: sem React e sem rede. */

/** A resposta veio, mas fora do formato: não é a internet, e tentar de novo não resolve. */
export const isUnreadableCase = (err: unknown) => err instanceof ZodError;

/** Central desligada (`FEATURE_DISABLED`) ou API de antes, sem a rota. */
export function isCasesUnavailable(err: unknown): boolean {
  if (!err) return false;
  const { status, code } = apiErrorOf(err);
  return status === 404 && code !== "CASE_NOT_FOUND";
}

export const DEFAULT_CASE_FILTERS: CaseFilters = {
  tab: "TO_DO",
  group: null,
  topic: null,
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

/** As perguntas na ordem da tela. Cada uma é de um assunto só. */
export const CASE_TOPICS: Record<CaseTopic, { group: CaseGroup; label: string }> = {
  ATTENDANCE: { group: "PRESENCE", label: "Faltou ou não?" },
  COMPANY_COMPLAINT: { group: "PRESENCE", label: "A empresa reclamou" },
  OLD_SERVICE: { group: "PRESENCE", label: "Serviço sem fechar" },
  DISAGREES: { group: "PENALTY", label: "O freelancer discorda" },
  FAULT: { group: "PENALTY", label: "O que fazer com a falta?" },
  TALK: { group: "PENALTY", label: "Suspenso, falta conversar" },
  WITHDRAWAL: { group: "MONEY", label: "Saque com falha" },
  NOTE: { group: "MONEY", label: "Nota recusada" },
  REFUND: { group: "MONEY", label: "Devolução parada" },
};
/** As perguntas de um assunto. Sem assunto, em "Sem gente" e em "Conversas", nenhuma. */
export const topicsOf = (group: CaseGroup | null): CaseTopic[] =>
  (Object.keys(CASE_TOPICS) as CaseTopic[]).filter((topic) => CASE_TOPICS[topic].group === group);

export const BAND_LABELS: Record<CaseBand, string> = {
  NOW: "Agora",
  OVERDUE: "Passou do prazo",
  TODAY: "Vence hoje",
  LATER: "Depois",
  NO_DUE: "Sem prazo definido",
};

// ---------------------------------------------------------------------------
// Filtros ↔ endereço. A busca NÃO entra: nome e telefone ficariam no histórico do navegador.

type Param = "situacao" | "assunto" | "pergunta" | "dono" | "por";
const SLUGS: Record<Param, Record<string, string>> = {
  situacao: { WAITING: "esperando", WATCHING: "cuidando", CLOSED: "resolvidos" },
  assunto: {
    STAFFING: "sem-gente",
    PRESENCE: "presenca",
    PENALTY: "punicao",
    MONEY: "dinheiro",
    CONVERSATION: "conversas",
  },
  pergunta: {
    ATTENDANCE: "faltou",
    COMPANY_COMPLAINT: "reclamacao",
    OLD_SERVICE: "sem-fechar",
    DISAGREES: "discorda",
    FAULT: "falta",
    TALK: "conversa",
    WITHDRAWAL: "saque",
    NOTE: "nota",
    REFUND: "devolucao",
  },
  dono: { me: "eu", none: "ninguem" },
  por: { SYSTEM: "sistema", ADMIN: "equipe" },
};

const valueOf = <T extends string>(param: Param, slug: string | null): T | null =>
  (Object.keys(SLUGS[param]).find((key) => SLUGS[param][key] === slug) as T | undefined) ?? null;

export const isCaseId = (value: string | null | undefined): value is string =>
  !!value && /^[A-Za-z0-9-]{1,64}$/.test(value);
const idParam = (value: string | null) => (isCaseId(value) ? value : null);
/** `?caso=` e `?contestacao=` das telas de hoje. */
export const idFromSearch = (search: string, name: string) =>
  idParam(new URLSearchParams(search).get(name));
const textParam = (value: string | null) => {
  const text = value?.trim();
  return text && text.length <= 80 ? text : null;
};
function dayParam(value: string | null): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? value : null;
}

/**
 * Aplica a mudança e tira o que perdeu o sentido: "resolvido por" fora de Resolvidos e a pergunta
 * que não é do assunto aberto. Escolher um assunto, mesmo o que já está aberto, mostra ele inteiro.
 */
export function withFilters(current: CaseFilters, next: Partial<CaseFilters>): CaseFilters {
  const merged = { ...current, ...("group" in next && { topic: null }), ...next };
  const { tab, group, topic } = merged;
  return {
    ...merged,
    closedBy: tab === "CLOSED" ? merged.closedBy : null,
    topic: topic && CASE_TOPICS[topic].group === group ? topic : null,
  };
}

export function filtersFromParams(params: { get(name: string): string | null }): CaseFilters {
  return withFilters(DEFAULT_CASE_FILTERS, {
    tab: valueOf<CaseTab>("situacao", params.get("situacao")) ?? "TO_DO",
    group: valueOf<CaseGroup>("assunto", params.get("assunto")),
    topic: valueOf<CaseTopic>("pergunta", params.get("pergunta")),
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
  put("pergunta", filters.topic && SLUGS.pergunta[filters.topic]);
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

/** A pergunta não conta: é parte do assunto. */
export function activeFilterCount(filters: CaseFilters, search: string): number {
  const { group, owner, closedBy, companyUserId, cityId, from, to } = filters;
  return [group, owner, closedBy, companyUserId, cityId, from, to, search].filter(Boolean).length;
}

// ---------------------------------------------------------------------------
// Textos

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const casesLabel = (n: number) => plural(n, "caso", "casos");
export const newCasesLabel = (n: number) => plural(n, "caso novo", "casos novos");

/**
 * O número de cada situação, no recorte que está na tela: a aba inteira ou o assunto aberto. Sem a
 * conta daquele recorte (a API de antes, ou uma pergunta fora de "Para resolver"), nenhum número.
 */
export function tabNumbers(
  counts: CaseCounts,
  group: CaseGroup | null,
  topic: CaseTopic | null,
): Partial<Record<CaseTab, number>> {
  if (topic) return { TO_DO: counts.byTopic?.[topic] };
  if (group) {
    return {
      TO_DO: counts.byGroup[group],
      WAITING: counts.waitingByGroup?.[group],
      WATCHING: counts.watchingByGroup?.[group],
    };
  }
  return { TO_DO: counts.toDo, WAITING: counts.waiting, WATCHING: counts.watching };
}

/** O número de cada assunto na situação aberta. Nulo = esta situação não tem conta por assunto. */
export function subjectNumbers(
  counts: CaseCounts,
  { tab, legacy }: Pick<CaseFilters, "tab" | "legacy">,
): { total: number; byGroup: Record<CaseGroup, number> } | null {
  const of = (total: number, byGroup: Record<CaseGroup, number> | null) =>
    byGroup && { total, byGroup };
  if (legacy) return of(counts.legacy, counts.legacyByGroup);
  if (tab === "TO_DO") return of(counts.toDo, counts.byGroup);
  if (tab === "WAITING") return of(counts.waiting, counts.waitingByGroup);
  return tab === "WATCHING" ? of(counts.watching, counts.watchingByGroup) : null;
}

/** O assunto que a pessoa escreveu; sem ele, o título da API. */
export const caseTitle = (item: Pick<CaseListItem, "title" | "request">): string =>
  item.request?.subject ?? item.title;

/** O prazo; sem ele, há quanto tempo o caso espera (a API de antes não diz). */
export const dueLabel = (item: Pick<CaseListItem, "due" | "waited">): string =>
  item.due?.label ?? item.waited ?? "Sem prazo definido";

export function countsSummary(counts: CaseCounts): { urgent: string[]; system: string | null } {
  const urgent = [
    counts.now > 0 ? plural(counts.now, "é para agora", "são para agora") : null,
    counts.overdue > 0 ? plural(counts.overdue, "passou do prazo", "passaram do prazo") : null,
  ].filter((text): text is string => text !== null);
  const solved = counts.closedTodayBySystem ?? 0;
  return { urgent, system: solved > 0 ? `O sistema resolveu ${solved} hoje` : null };
}

const brasilia = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", ...options });
const HOUR = brasilia({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const DAY = brasilia({ day: "2-digit", month: "2-digit" });

/** "14h05", no horário de Brasília. */
export const hourLabel = (at: string | number) => HOUR.format(new Date(at)).replace(":", "h");
/** "27/12", no dia de Brasília. */
export const dayLabel = (at: string | number) => DAY.format(new Date(at));

/** Pessoa e empresa do caso, na lista e no topo do caso. Vazio se não há nenhuma das duas. */
export function whoLabel(
  item: Pick<CaseListItem, "stage" | "person" | "company" | "request">,
): string {
  if (item.request) {
    const { from, name } = item.request;
    const company = from === "COMPANY" ? item.company?.name : null;
    const parts = [from === "COMPANY" ? "Empresa" : "Freelancer", company, name];
    return [...new Set(parts.filter(Boolean))].join(" · ");
  }
  // Vaga sem gente não tem pessoa mesmo: dizer que não se sabe quem é faria procurar por ela.
  const nobody = item.stage === "STAFFING" ? null : "Ninguém identificado";
  return [item.person?.name ?? nobody, item.company?.name].filter(Boolean).join(" · ");
}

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

// ---------------------------------------------------------------------------
// O caso aberto

export const STAGE_STATE_LABELS: Record<CaseStageView["state"], string> = {
  OPEN: "Falta decidir",
  WAITING: "Esperando resposta",
  WATCHING: "O sistema está cuidando",
  DONE: "Resolvida",
};

export type StageMode = "done" | "forbidden" | "nothing" | "today" | "locked" | "decide";

/** A única conta que decide o que a etapa mostra. A ordem das linhas importa. */
export function stageModeOf(stage: CaseStageView): StageMode {
  if (stage.state === "DONE") return "done";
  if (!stage.canDecide) return "forbidden";
  if (!stage.signals.some((s) => s.state === "OPEN")) return "nothing";
  // A API manda as respostas mesmo assim; com o sistema procurando, não há o que perguntar.
  if (stage.stage === "STAFFING" && stage.state === "WATCHING") return "today";
  const choices = stage.choices.filter(
    (c) => c.choice !== "REOPEN" && c.choice !== "UNDO_PENALTY",
  );
  if (choices.length === 0) return "today";
  return choices.some((c) => c.enabled) ? "decide" : "locked";
}

const LEGENDS: Record<string, string> = {
  ATTENDED: "O freelancer foi?",
  NO_SHOW: "O freelancer foi?",
  NOT_ARRIVED_CONFIRMED: "O freelancer foi?",
  NOT_ARRIVED_DISMISSED: "O freelancer foi?",
  COMPANY_CONTEST_ANSWERED: "Já respondeu a reclamação da empresa?",
  EFFECT_REVIEWED: "Já conferiu?",
  TEAM_DONE: "Já conferiu?",
  CONTEST_DENIED: "O freelancer discorda. A punição fica?",
  CONTEST_ACCEPTED: "O freelancer discorda. A punição fica?",
  KEEP_SUSPENSION: "O que fazer com esta falta?",
  POINTS_ONLY: "O que fazer com esta falta?",
  WARNING: "O que fazer com esta falta?",
  SUSPEND: "O que fazer com esta falta?",
  NOT_A_FAULT: "O que fazer com esta falta?",
  TALK_DONE: "Já conversou com o freelancer?",
  LIFT_SUSPENSION: "Já conversou com o freelancer?",
  STAFFING_SOLVED: "A vaga foi resolvida?",
  STAFFING_NOT_SOLVED: "A vaga foi resolvida?",
  STAFFING_COMPANY_CANCELLED: "A vaga foi resolvida?",
  RETRY_WITHDRAWAL: "O que fazer com o saque?",
  REISSUE_NOTE: "O que fazer com a nota?",
  REQUEST_REPLY: "O que fazer com este pedido?",
  REQUEST_CLOSE: "O que fazer com este pedido?",
};

/** O nome que a API dá à resposta quando o caso é "o freelancer não disse se vai". */
const HE_GOES = "Ele vai";

/** A pergunta de um conjunto de respostas. */
export const legendOf = (choices: CaseChoiceView[]) =>
  choices.some((c) => c.choice === "STAFFING_SOLVED" && c.label === HE_GOES)
    ? "Ele vai trabalhar?"
    : (LEGENDS[choices[0]?.choice] ?? "Qual é a resposta?");

export interface SharedEffects {
  /** Este efeito é igual em todas: a resposta não o repete. */
  money: boolean;
  penalty: boolean;
  /** O que se diz uma vez, acima das respostas. */
  text: string | null;
}

const NO_MONEY = "Nada muda no dinheiro.";
const NO_PENALTY = ["Nenhuma.", "Nada muda nos pontos."];

/** O que é igual em todas as respostas de uma pergunta. Com uma resposta só, nada: ela diz tudo. */
export function sharedEffects(choices: CaseChoiceView[]): SharedEffects {
  const [first, ...rest] = choices.map((c) => c.effects);
  const same = (key: "money" | "penalty") =>
    rest.length > 0 && !!first[key] && rest.every((other) => other[key] === first[key]);
  const money = same("money");
  const penalty = same("penalty");
  const free = [
    money && first.money === NO_MONEY ? "dinheiro" : null,
    penalty && NO_PENALTY.includes(first.penalty) ? "punição" : null,
  ].filter((name) => name !== null);
  const lines = [
    free.length > 0 ? `Nenhuma resposta mexe em ${free.join(" ou ")}.` : null,
    money && first.money !== NO_MONEY ? `Em qualquer resposta, dinheiro: ${first.money}` : null,
    penalty && !NO_PENALTY.includes(first.penalty)
      ? `Em qualquer resposta, punição: ${first.penalty}`
      : null,
  ].filter((line) => line !== null);
  return { money, penalty, text: lines.join(" ") || null };
}

/**
 * A tela de hoje da pendência que a opção responde (`signalId` nulo = a única aberta). `null` = sem
 * link: não achou a pendência, ou não dá para saber se é seguro decidir lá.
 */
export function todayOf(signalId: string | null, signals: CaseStageView["signals"]) {
  const open = signals.filter((s) => s.state === "OPEN");
  const signal = signalId
    ? open.find((s) => s.id === signalId)
    : open.length === 1
      ? open[0]
      : undefined;
  return signal?.today && signal.today.warning !== undefined ? signal : null;
}

/** "14h05", "ontem, 14h05" ou "26/12, 14h05", sempre em Brasília. */
export function momentLabel(at: string, now: Date): string {
  const day = dayLabel(at);
  if (day === dayLabel(now.getTime())) return hourLabel(at);
  const yesterday = dayLabel(now.getTime() - 24 * 60 * 60 * 1000);
  return `${day === yesterday ? "ontem" : day}, ${hourLabel(at)}`;
}

/** Desde quando a pessoa está com o caso, pelo histórico (mais novo primeiro). */
export function ownerSince(timeline: CaseTimelineItem[], name: string): string | null {
  const taken = timeline.find(
    (t) => t.origin === "CASE" && t.who === name && t.text.startsWith("pegou o caso"),
  );
  return taken?.at ?? null;
}

/** Fechado ou sumido não se relê; decisão em andamento, de 5 em 5 s; senão, de minuto em minuto. */
export function caseRefetchMs(data: CaseDetail | undefined, error: unknown): number | false {
  if (error && apiErrorOf(error).status === 404) return false;
  if (data?.pendingDecision) return 5_000;
  return data?.case.tab === "CLOSED" ? false : 60_000;
}

/**
 * A linha continua na lista carregada? Assunto, pergunta, situação, "Antigos" e "Sem responsável".
 * `before` = a linha que estava lá: sem pergunta agora e com uma antes, o caso saiu dela; sem pergunta
 * nem antes, é a API que não a manda, e a linha fica.
 */
export function belongsToList(
  item: CaseListItem,
  filters: CaseFilters,
  before?: CaseListItem,
): boolean {
  if (filters.owner === "none" && item.owner) return false;
  if (filters.group && item.stage !== filters.group) return false;
  if (filters.topic && item.topic !== filters.topic && (item.topic || before?.topic)) return false;
  if (filters.legacy) return item.isLegacy && item.tab !== "CLOSED";
  if (item.tab !== filters.tab) return false;
  return filters.tab === "CLOSED" || !item.isLegacy;
}

// ---------------------------------------------------------------------------
// Erros, escolhidos pelo `code`

export type CaseProblemAction = "retry" | "reload" | "next" | "list" | "none";
export interface CaseProblem {
  code: string | null;
  text: string;
  actions: CaseProblemAction[];
  /** O código da decisão que vai na próxima tentativa. */
  decisionId: "keep" | "new";
  /** Sem resposta da API: não se sabe se valeu. */
  unknown: boolean;
  field: "note" | "contactResult" | "suspensionDays" | "liftReason" | "withdrawalNotSent" | null;
  /** Só no `CASE_ALREADY_ASSUMED`: quem está com o caso. */
  ownerName: string | null;
}

const KEPT = "O que você escreveu continua aqui.";
/** Estes mostram a frase da API e prometem que o texto fica. */
const KEEPS_TEXT = [
  "CASE_CHANGED",
  "CASE_CHOICE_BLOCKED",
  "CASE_AMOUNT_CHANGED",
  "CASE_OWNER_REFUSED",
];
const FIELDS = ["note", "contactResult", "suspensionDays", "liftReason", "withdrawalNotSent"];
/** A API chama o campo do saque pelo nome que o Financeiro usa. */
const API_FIELDS: Record<string, string> = { withdrawalNotSentConfirmed: "withdrawalNotSent" };

/**
 * `sent` = o pedido saiu do aparelho. "Nada foi enviado" só se diz quando não saiu: a API pode
 * aplicar mesmo sem a resposta chegar.
 */
export function caseProblemOf(
  err: unknown,
  sent: boolean,
  kind: "write" | "decision" = "write",
): CaseProblem {
  const { status, code, message, extra } = apiErrorOf(err);
  const problem = (
    text: string,
    actions: CaseProblemAction[],
    over: Partial<CaseProblem> = {},
  ): CaseProblem => ({
    code,
    text,
    actions,
    decisionId: "keep",
    unknown: false,
    field: null,
    ownerName: null,
    ...over,
  });

  if (!sent) return problem(`Você está sem internet. Nada foi enviado. ${KEPT}`, ["retry"]);
  if (status === null || status >= 500) {
    return kind === "decision"
      ? problem(
          "Não tivemos resposta. A decisão pode ter valido ou não. Toque em Tentar de novo: se já valeu, mostramos o resultado e nada é repetido.",
          ["retry"],
          { unknown: true },
        )
      : problem(
          "Não tivemos resposta. Confira no histórico se ficou registrado antes de tentar de novo.",
          ["reload"],
          { unknown: true },
        );
  }
  const fromApi = message ?? "Não deu para registrar.";
  if (code && KEEPS_TEXT.includes(code)) {
    return problem(`${fromApi} ${KEPT}`, ["reload"], {
      decisionId: code === "CASE_OWNER_REFUSED" ? "new" : "keep",
    });
  }
  switch (code) {
    case "CASE_NOT_FOUND":
      return problem("Não achamos este caso. Volte para a lista.", ["list"]);
    case "CASE_STAGE_FORBIDDEN":
      return problem(fromApi, []);
    case "CASE_STAGE_DECIDED":
      return problem(fromApi, ["reload", "next"]);
    case "CASE_DECISION_IN_PROGRESS":
      return problem(
        "Uma decisão deste caso está sendo aplicada agora. Esta tela se atualiza sozinha.",
        [],
      );
    case "CASE_ALREADY_ASSUMED":
      return problem(fromApi, [], {
        ownerName: typeof extra.ownerName === "string" ? extra.ownerName : null,
      });
    case "CASE_NOTE_REQUIRED":
    case "CASE_NOTE_TOO_LONG":
    case "CASE_FIELD_REQUIRED": {
      const sentAs = code === "CASE_FIELD_REQUIRED" ? String(extra.field) : "note";
      const field = API_FIELDS[sentAs] ?? sentAs;
      return problem(fromApi, [], {
        field: FIELDS.includes(field) ? (field as CaseProblem["field"]) : null,
      });
    }
    default:
      return problem(`Não deu para registrar. Atualize o caso e tente de novo. ${KEPT}`, [
        "reload",
      ]);
  }
}
