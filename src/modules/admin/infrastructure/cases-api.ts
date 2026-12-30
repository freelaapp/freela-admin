import { z } from "zod";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

import type { OccurrenceContactResult } from "./occurrences-api";
import type { SuspensionLiftReason } from "./suspensions-api";

/**
 * Central de casos: a lista (`GET /v1/bars-restaurants/admin/cases`), os números (`/cases/counts`),
 * o caso aberto (`/cases/:id`) e as gravações (pegar, contato, nota e decisão).
 * Com `CASES_MODE` diferente de `ON` (ou com a API de antes) tudo responde 404.
 *
 * Validado com Zod na fronteira. Campo que não muda dinheiro e falta vira `null`. Um item da lista
 * que não passa não some calado: é contado em `unreadable`, e a tela diz quantos são.
 */
const casesApi = createAuthedClient("/v1/bars-restaurants/admin");

export const CASE_PAGE_SIZE = 50;

const groupSchema = z.enum(["STAFFING", "PRESENCE", "PENALTY", "MONEY", "CONVERSATION"]);
/** A pergunta dentro do assunto. "Sem gente" e "Conversas" não têm. */
const topicSchema = z.enum([
  "ATTENDANCE",
  "COMPANY_COMPLAINT",
  "OLD_SERVICE",
  "DISAGREES",
  "FAULT",
  "TALK",
  "WITHDRAWAL",
  "NOTE",
  "REFUND",
]);
const tabSchema = z.enum(["TO_DO", "WAITING", "WATCHING", "CLOSED"]);
const bandSchema = z.enum(["NOW", "OVERDUE", "TODAY", "LATER", "NO_DUE"]);

const itemSchema = z.object({
  id: z.string().min(1),
  version: z.number(),
  kind: z.string(),
  stage: groupSchema,
  tab: tabSchema,
  band: bandSchema,
  title: z.string(),
  reason: z.string(),
  /** Nulos com a API de antes; `nextAction` só vem em "Para resolver". */
  topic: topicSchema.nullable().catch(null),
  nextAction: z.string().min(1).nullable().catch(null),
  /** A segunda pergunta aberta do caso ("Também espera conversa"). */
  also: z.string().min(1).nullable().catch(null),
  /** "Esperando há 10 dias"; nulo no caso fechado. */
  waited: z.string().min(1).nullable().catch(null),
  /** Só na conversa: o assunto que a pessoa escreveu e de que lado ela é. */
  request: z
    .object({
      subject: z.string().min(1),
      from: z.enum(["COMPANY", "PROVIDER"]),
      name: z.string(),
    })
    .nullable()
    .catch(null),
  isLegacy: z.boolean(),
  person: z.object({ providerGlobalId: z.string(), name: z.string() }).nullable(),
  company: z.object({ contractorUserId: z.string(), name: z.string() }).nullable(),
  vacancy: z
    .object({
      id: z.string(),
      title: z.string(),
      startsAt: z.string(),
      endsAt: z.string(),
      whenLabel: z.string(),
    })
    .nullable()
    .catch(null),
  due: z.object({ at: z.string(), label: z.string(), overdue: z.boolean() }).nullable(),
  waiting: z
    .object({
      on: z.enum(["PROVIDER", "COMPANY", "REQUESTER"]),
      until: z.string().nullable(),
      label: z.string(),
    })
    .nullable()
    .catch(null),
  owner: z.object({ adminId: z.string(), name: z.string() }).nullable(),
  openedAt: z.string(),
  reopenCount: z.number().catch(0),
  closed: z
    .object({
      at: z.string(),
      by: z.enum(["SYSTEM", "ADMIN"]),
      adminName: z.string().nullable(),
      label: z.string(),
    })
    .nullable()
    .catch(null),
});

const sourceSchema = z.object({
  source: z.string(),
  /** Estado que esta tela não conhece conta como parado; o aviso é o `label` da API. */
  state: z.enum(["OK", "STALE", "OFF"]).catch("STALE"),
  lastOkAt: z.string().nullable(),
  label: z.string().nullable(),
});

/** Fonte por fonte: uma que não passa não apaga o aviso das outras. */
const sourcesSchema = z
  .array(z.unknown())
  .transform((all) =>
    all.flatMap((raw) => {
      const parsed = sourceSchema.safeParse(raw);
      return parsed.success ? [parsed.data] : [];
    }),
  )
  .catch([]);

const listSchema = z.object({
  items: z.array(z.unknown()),
  meta: z.object({
    nextCursor: z.string().nullable(),
    limit: z.number(),
    total: z.number(),
    readAt: z.string(),
  }),
  sources: sourcesSchema,
});

const byGroupSchema = z.object({
  STAFFING: z.number(),
  PRESENCE: z.number(),
  PENALTY: z.number(),
  MONEY: z.number(),
  CONVERSATION: z.number(),
});

const countsSchema = z.object({
  toDo: z.number(),
  now: z.number(),
  overdue: z.number(),
  waiting: z.number(),
  watching: z.number(),
  legacy: z.number(),
  mine: z.number(),
  unassigned: z.number(),
  byGroup: byGroupSchema,
  /** Nulo daqui até `visibleGroups` = a API de antes, sem o número. Nunca é zero. */
  byTopic: z
    .object({
      ATTENDANCE: z.number(),
      COMPANY_COMPLAINT: z.number(),
      OLD_SERVICE: z.number(),
      DISAGREES: z.number(),
      FAULT: z.number(),
      TALK: z.number(),
      WITHDRAWAL: z.number(),
      NOTE: z.number(),
      REFUND: z.number(),
    })
    .nullable()
    .catch(null),
  /** Os urgentes de cada assunto: para agora ou com o prazo vencido, cada caso uma vez. */
  lateByGroup: byGroupSchema.nullable().catch(null),
  /** As outras situações, por assunto. */
  waitingByGroup: byGroupSchema.nullable().catch(null),
  watchingByGroup: byGroupSchema.nullable().catch(null),
  legacyByGroup: byGroupSchema.nullable().catch(null),
  /** Os assuntos que esta pessoa vê; nulo = todos. */
  visibleGroups: z
    .array(z.unknown())
    .transform((all) =>
      all.flatMap((raw) => {
        const parsed = groupSchema.safeParse(raw);
        return parsed.success ? [parsed.data] : [];
      }),
    )
    .nullable()
    .catch(null),
  newSince: z.number().nullable().catch(null),
  closedTodayBySystem: z.number().nullable().catch(null),
  calculatedAt: z.string(),
  howItCounts: z.string(),
});

export type CaseGroup = z.infer<typeof groupSchema>;
export type CaseTopic = z.infer<typeof topicSchema>;
export type CaseTab = z.infer<typeof tabSchema>;
export type CaseBand = z.infer<typeof bandSchema>;
export type CaseListItem = z.infer<typeof itemSchema>;
export type CaseSourceHealth = z.infer<typeof sourceSchema>;
export type CaseCounts = z.infer<typeof countsSchema>;

export interface CaseFilters {
  tab: CaseTab;
  group: CaseGroup | null;
  /** Só vale com o assunto dela em `group`. */
  topic: CaseTopic | null;
  owner: "me" | "none" | null;
  legacy: boolean;
  closedBy: "SYSTEM" | "ADMIN" | null;
  companyUserId: string | null;
  /** O NOME da cidade: é o que a API guarda na vaga. */
  cityId: string | null;
  from: string | null;
  to: string | null;
}

export interface CaseListPage {
  items: CaseListItem[];
  unreadable: number;
  meta: z.infer<typeof listSchema>["meta"];
  sources: CaseSourceHealth[];
  /** Relógio deste aparelho, para o "Atualizado há 20 s". */
  fetchedAt: number;
}

export async function listCases(
  input: { filters: CaseFilters; q: string; cursor: string | null },
  signal?: AbortSignal,
): Promise<CaseListPage> {
  const { filters, q, cursor } = input;
  // A busca procura em tudo: mandar filtro junto esconderia resultado.
  const chosen: Record<string, string | null> = q
    ? { q }
    : {
        tab: filters.tab,
        group: filters.group,
        topic: filters.topic,
        owner: filters.owner,
        legacy: filters.legacy ? "true" : null,
        closedBy: filters.closedBy,
        companyUserId: filters.companyUserId,
        cityId: filters.cityId,
        from: filters.from,
        to: filters.to,
      };
  const params = Object.fromEntries(
    Object.entries({ ...chosen, cursor }).filter(([, value]) => value !== null),
  );
  const res = await casesApi.get("/cases", {
    params: { ...params, limit: CASE_PAGE_SIZE },
    signal,
  });
  const body = listSchema.parse(res.data?.data);
  const items = body.items.flatMap((raw) => {
    const parsed = itemSchema.safeParse(raw);
    return parsed.success ? [parsed.data] : [];
  });
  return {
    items,
    unreadable: body.items.length - items.length,
    meta: body.meta,
    sources: body.sources,
    fetchedAt: Date.now(),
  };
}

export async function getCaseCounts(
  query: { since?: string | null; group?: CaseGroup | null; topic?: CaseTopic | null } = {},
  signal?: AbortSignal,
): Promise<CaseCounts> {
  const params = Object.fromEntries(Object.entries(query).filter(([, value]) => !!value));
  const res = await casesApi.get("/cases/counts", { params, signal });
  return countsSchema.parse(res.data?.data);
}

// ---------------------------------------------------------------------------
// O caso aberto

/** Só endereço do próprio Admin vira link. */
const internalPath = z.string().regex(/^\/(?![\/\\])/);
const linkSchema = z.object({ label: z.string(), path: internalPath });

/**
 * `warning` tem três estados e os três mudam a tela: texto (avisa antes do link), `null` (só o link)
 * e AUSENTE (sem link). Por isso não há valor padrão nele.
 */
const todaySchema = linkSchema.extend({
  warning: z.string().nullable().optional().catch(undefined),
});

const signalSchema = z.object({
  id: z.string(),
  source: z.string(),
  sourceId: z.string(),
  label: z.string(),
  openedAt: z.string(),
  state: z.enum(["OPEN", "CLOSED"]),
  outcomeLabel: z.string().nullable().catch(null),
  today: todaySchema.nullable().catch(null),
});

const NO_CALC = "Não conseguimos calcular o que acontece. Atualize o caso.";
const NOT_HERE = "Esta resposta ainda não se decide por aqui.";

/** Os textos do efeito vêm prontos da API: a tela não monta frase nem calcula valor. */
const choiceSchema = z.object({
  choice: z.string(),
  signalId: z.string().nullable(),
  label: z.string(),
  confirmLabel: z.string().min(1),
  enabled: z.boolean(),
  disabledReason: z.string().nullable(),
  disabledPath: internalPath.nullable().catch(null),
  needsNote: z.boolean(),
  fields: z.array(z.string()),
  /** Um por prazo permitido, com a data já escrita: a tela não faz conta de dia. */
  suspensionOptions: z
    .array(
      z.object({
        days: z.number().int().positive(),
        label: z.string().min(1),
        penalty: z.string().min(1),
        confirmLabel: z.string().min(1),
      }),
    )
    .catch([]),
  amountInCents: z.number().int().nullable(),
  effects: z.object({
    money: z.string(),
    penalty: z.string(),
    notice: z.string(),
    undo: z.string(),
  }),
});

/** Campos que a tela sabe perguntar. Qualquer outro trava a opção. */
const KNOWN_FIELDS = [
  "SUSPENSION_DAYS",
  "CONTACT_RESULT",
  "PROVIDER_SAID",
  "LIFT_REASON",
  "WITHDRAWAL_NOT_SENT",
];

const textOf = (raw: unknown, key: string): string | null => {
  const value = (raw as Record<string, unknown> | null)?.[key];
  return typeof value === "string" ? value : null;
};

const lock = (option: z.infer<typeof choiceSchema>, reason: string) => ({
  ...option,
  enabled: false,
  disabledReason: reason,
  disabledPath: null,
});

/**
 * Uma opção por vez: a ilegível vira opção travada e sem link. Sumir com ela faria a etapa parecer
 * "só por link" e oferecer um atalho que a API não deu.
 */
function readChoice(raw: unknown): z.infer<typeof choiceSchema> {
  const parsed = choiceSchema.safeParse(raw);
  if (!parsed.success) {
    const choice = textOf(raw, "choice") ?? "?";
    return {
      choice,
      signalId: textOf(raw, "signalId"),
      label: textOf(raw, "label") ?? "Resposta",
      confirmLabel: textOf(raw, "label") ?? "Resposta",
      enabled: false,
      disabledReason: NO_CALC,
      disabledPath: null,
      needsNote: true,
      fields: [],
      suspensionOptions: [],
      amountInCents: null,
      effects: { money: "", penalty: "", notice: "", undo: "" },
    };
  }
  const option = parsed.data;
  if (!option.enabled) return option;
  const texts = Object.values(option.effects);
  const valueMissing =
    option.amountInCents === null && [option.confirmLabel, ...texts].some((t) => t.includes("R$"));
  if (texts.some((t) => !t.trim()) || valueMissing) return lock(option, NO_CALC);
  if (option.fields.some((f) => !KNOWN_FIELDS.includes(f))) return lock(option, NOT_HERE);
  const noTerm = option.fields.includes("SUSPENSION_DAYS") && option.suspensionOptions.length === 0;
  return noTerm ? lock(option, NO_CALC) : option;
}

const effectLineSchema = z.object({ ok: z.boolean(), text: z.string() });

const stageSchema = z.object({
  stage: groupSchema,
  state: z.enum(["OPEN", "WAITING", "WATCHING", "DONE"]),
  canDecide: z.boolean(),
  blockedReason: z.string().nullable().catch(null),
  signals: z.array(signalSchema),
  nextStep: z.string().nullable().catch(null),
  choices: z.array(z.unknown()).transform((all) => all.map(readChoice)),
  lastDecision: z
    .object({
      choiceLabel: z.string(),
      adminName: z.string(),
      at: z.string(),
      note: z.string().nullable().catch(null),
      effects: z.array(effectLineSchema).catch([]),
    })
    .nullable()
    .catch(null),
});

const contactSchema = z.object({ name: z.string(), phone: z.string().nullable() }).nullable();

const factSchema = z.object({
  side: z.enum(["COMPANY", "PROVIDER", "SYSTEM"]),
  text: z.string(),
  at: z.string().nullable().catch(null),
  known: z.boolean(),
});

const timelineSchema = z.object({
  id: z.string(),
  at: z.string(),
  who: z.string(),
  text: z.string(),
  note: z.string().nullable().catch(null),
  noteErased: z.boolean().catch(false),
  origin: z.enum(["CASE", "QUEUE_CONTACT", "CHECKLIST"]).catch("CASE"),
});

const detailSchema = z.object({
  case: itemSchema.extend({
    /** `null` no lugar de um lado = esta pessoa não pode ver o telefone dele. */
    contacts: z.object({ person: contactSchema, company: contactSchema }),
  }),
  stages: z.array(stageSchema),
  facts: z.array(factSchema),
  timeline: z.array(timelineSchema),
  timelineTruncated: z.boolean().catch(false),
  links: z.array(linkSchema).catch([]),
  pendingDecision: z
    .object({ at: z.string(), byName: z.string(), mine: z.boolean() })
    .nullable()
    .catch(null),
  sources: sourcesSchema,
});

export type CaseDetail = z.infer<typeof detailSchema>;
export type CaseStageView = z.infer<typeof stageSchema>;
export type CaseSignal = z.infer<typeof signalSchema>;
export type CaseChoiceView = z.infer<typeof choiceSchema>;
export type CaseEffectLine = z.infer<typeof effectLineSchema>;
export type CaseFact = z.infer<typeof factSchema>;
export type CaseTimelineItem = z.infer<typeof timelineSchema>;
export type CaseContactPhone = z.infer<typeof contactSchema>;

export interface CaseContactBody {
  with: "COMPANY" | "PROVIDER";
  channel: "CALL" | "WHATSAPP";
  result: "TALKED" | "NO_ANSWER";
}

const casePath = (id: string) => `/cases/${encodeURIComponent(id)}`;

export async function getCase(id: string, signal?: AbortSignal): Promise<CaseDetail> {
  const res = await casesApi.get(casePath(id), { signal });
  return detailSchema.parse(res.data?.data);
}

/** Gravou: fora do formato vira `null`, e a tela relê o caso em vez de dizer que falhou. */
async function write(path: string, body: unknown): Promise<CaseDetail | null> {
  const res = await casesApi.post(path, body);
  const parsed = detailSchema.safeParse(res.data?.data);
  return parsed.success ? parsed.data : null;
}

export const assumeCase = (id: string, takeOver: boolean) =>
  write(`${casePath(id)}/assume`, { takeOver });
export const registerCaseContact = (id: string, body: CaseContactBody) =>
  write(`${casePath(id)}/contacts`, body);
export const addCaseNote = (id: string, note: string) => write(`${casePath(id)}/notes`, { note });

/** O que a Punição e o saque perguntam além do texto. Só vai o que a opção pede. */
export interface DecisionDetails {
  suspensionDays?: number;
  contactResult?: OccurrenceContactResult;
  providerSaid?: string;
  liftReason?: SuspensionLiftReason;
  withdrawalNotSentConfirmed?: boolean;
}

/** Só as chaves que a API aceita: campo a mais é recusado. */
export interface CaseDecisionBody {
  stage: CaseGroup;
  choice: string;
  signalId?: string;
  note: string;
  expectedVersion: number;
  clientDecisionId: string;
  shownAmountInCents: number | null;
  details?: DecisionDetails;
}

const outcomeSchema = z.object({
  result: z.enum(["CONFIRMED", "PENDING_EFFECT"]),
  replayed: z.boolean().catch(false),
  effects: z.array(effectLineSchema).catch([]),
  message: z.string(),
});
export type CaseDecisionOutcome = z.infer<typeof outcomeSchema>;
export interface CaseDecisionResult {
  outcome: CaseDecisionOutcome | null;
  detail: CaseDetail | null;
}

/**
 * A API respondeu 200: a decisão foi aceita. Resposta fora do formato vira `null`, e nunca erro,
 * para a tela não tratar como "sem resposta".
 */
export async function decideCase(
  id: string,
  body: CaseDecisionBody,
): Promise<CaseDecisionResult> {
  const res = await casesApi.post(`${casePath(id)}/decisions`, body);
  const data = res.data?.data;
  const outcome = outcomeSchema.safeParse(data);
  const detail = detailSchema.safeParse(data?.case);
  return {
    outcome: outcome.success ? outcome.data : null,
    detail: detail.success ? detail.data : null,
  };
}
