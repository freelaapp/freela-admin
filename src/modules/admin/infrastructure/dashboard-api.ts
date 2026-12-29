import { isAxiosError } from "axios";
import { z } from "zod";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import type { AdminMetricsPeriodPreset } from "./admin-api";

/**
 * Dashboard novo (spec "Freela Admin — Especificação do novo Dashboard", 16/11/2026). Duas rotas
 * da API (`get-admin-dashboard.handler.ts` e `get-admin-vacancy-stages.handler.ts`):
 * - `GET /v1/bars-restaurants/admin/dashboard?period=&from=&to=`: totais desde o início,
 *   indicadores do período e Top 10;
 * - `GET /v1/bars-restaurants/admin/dashboard/vacancy-stages?scope=today|upcoming`: S1–S7.
 *
 * Toda conta (razão, média, variação, etapa da vaga) vem pronta da API; a tela só formata.
 * A resposta é validada com Zod na fronteira, bloco a bloco: um indicador ausente ou malformado
 * vira `undefined` (o card mostra "—") e não derruba o resto. API sem as rotas (404) vira
 * `DashboardUnavailableError`, para a tela avisar sem tentar de novo.
 */
const adminApi = createAuthedClient("/v1/bars-restaurants/admin");

/** A API no ar ainda não tem as rotas do dashboard novo (janela de deploy). */
export class DashboardUnavailableError extends Error {
  constructor() {
    super("O dashboard novo ainda não está disponível nesta versão da API.");
    this.name = "DashboardUnavailableError";
  }
}

const count = z.number().finite();
const nullableNumber = z.number().finite().nullable();

const changeSchema = z
  .object({ absolute: count, percent: nullableNumber })
  .nullable();

const ratioSchema = z.object({
  /** numerador / denominador (fração, não percentual); `null` sem denominador. */
  value: nullableNumber,
  numerator: count,
  denominator: count,
});

const ratingSchema = z.object({
  average: nullableNumber,
  count: count,
  smallSample: z.boolean(),
});

const countIndicatorSchema = z.object({
  current: count,
  previous: count,
  change: changeSchema,
});

const shareIndicatorSchema = countIndicatorSchema.extend({
  shareOfCreated: z.object({ current: ratioSchema, previous: ratioSchema }),
});

const ratioIndicatorSchema = z.object({
  current: ratioSchema,
  previous: ratioSchema,
  change: changeSchema,
});

const ratingIndicatorSchema = z.object({
  current: ratingSchema,
  previous: ratingSchema,
  change: changeSchema,
});

/** Bloco opcional: ausente ou malformado vira `undefined` sem derrubar o resto. */
const optional = <T extends z.ZodTypeAny>(schema: T) => schema.optional().catch(undefined);

const periodSchema = z.object({
  preset: z.string(),
  start: z.string(),
  end: z.string(),
  previousStart: z.string(),
  previousEnd: z.string(),
  label: z.string(),
  previousLabel: z.string(),
});

const topContractorSchema = z.object({
  position: count,
  contractorUserId: z.string(),
  name: z.string().nullable(),
  city: z.string().nullable(),
  uf: z.string().nullable().optional().transform((v) => v ?? null),
  /** Vagas oficiais com o serviço no período: a mesma conta do bloco "Vagas". API antiga não manda. */
  vacanciesInPeriod: optional(count),
  vacanciesCreated: count,
  vacanciesCompleted: count,
  hiresCompleted: count,
  amountCents: count,
});

/** Categorias do destino das vagas (API `admin-dashboard-vacancy-outcome.ts`). */
export const VACANCY_OUTCOME_KEYS = [
  "TEST_QA",
  "TEST_INTERNAL_ACCOUNT",
  "FAKE_QUICK",
  "FAKE_DELETED",
  "FAKE_CANCELLED_WITH_CANDIDATES",
  "FAKE_EXPIRED_WITH_CANDIDATES",
  "COMPLETED",
  "IN_PROGRESS",
  "SHIFT_ENDED_AWAITING_CLOSE",
  "PAID_AWAITING_START",
  "CHOSEN_AWAITING_PAYMENT",
  "OPEN_WITH_CANDIDATES",
  "OPEN_NO_CANDIDATES",
  "NO_SHOW",
  "NO_FREELANCER",
  "CHOSEN_NOT_PAID",
  "COMPANY_CANCELLED_AFTER_CHOOSING",
  "CANCELLED_BY_SUPPORT",
  "CANCELLED_BY_SYSTEM",
  "OTHER",
] as const;
export type VacancyOutcomeKey = (typeof VACANCY_OUTCOME_KEYS)[number];

/** Categoria que esta tela não conhece (API mais nova) vira 0 na soma por categoria, sem quebrar. */
const outcomeCountsSchema = z
  .record(z.string(), z.number().finite())
  .transform(
    (raw) =>
      Object.fromEntries(VACANCY_OUTCOME_KEYS.map((key) => [key, raw[key] ?? 0])) as Record<
        VacancyOutcomeKey,
        number
      >,
  );

const outcomeSummarySchema = z.object({
  total: count,
  official: count,
  fake: count,
  test: count,
  byOutcome: outcomeCountsSchema,
  officialCandidates: count,
});

const vacancyOutcomesSchema = z.object({
  quickCancelMinutes: count,
  current: outcomeSummarySchema,
  previous: outcomeSummarySchema,
  previousRule: z.object({
    vacanciesCreated: count,
    endedWithoutProvider: count,
  }),
});

const noShowSummarySchema = z.object({
  occurrences: count,
  people: count,
  vacancies: count,
  noWarning: count,
  lateWithdrawal: count,
  contested: count,
  warnedWithdrawals: count,
  notConfirmed: count,
});

const noShowsSchema = z.object({
  current: noShowSummarySchema,
  previous: noShowSummarySchema,
  change: changeSchema,
});

const validVacanciesSchema = z.object({
  official: count,
  cancelled: count,
  valid: count,
  completed: count,
  /** API antiga: ainda vão acontecer ou em andamento. API nova (com `cutoff`): só as em andamento. */
  notYetDone: count,
  completedOfValid: ratioSchema,
  /**
   * Vagas oficiais do período que ainda não começaram e ficaram fora da conta (API de 02/12/2026).
   * API antiga não manda; valor malformado vira `undefined`.
   */
  futureExcluded: count.optional().catch(undefined),
  /**
   * Das futuras, quantas não foram canceladas (`futureExcluded` as inclui). Cartão ddc518f7: é o
   * número que os cards mostram. API anterior não manda.
   */
  futureValid: count.optional().catch(undefined),
  /**
   * Das concluídas, quantas a empresa ainda não avaliou (API de 14/12/2026). Só informação: a
   * avaliação vem depois da conclusão e não muda a conta. API antiga não manda.
   */
  completedAwaitingEvaluation: count.optional().catch(undefined),
  /**
   * As válidas que não estão concluídas, por motivo; a soma é `valid − completed` (API de
   * 14/12/2026). API antiga não manda; valor malformado vira `undefined`.
   */
  notCompleted: z
    .object({
      awaitingAttendance: count,
      inProgress: count,
      notStarted: count,
      noShow: count,
      noFreelancer: count,
      outOfPattern: count,
    })
    .optional()
    .catch(undefined),
});

/**
 * Vagas pela DATA DO SERVIÇO (API de 23/11/2026, `vacanciesByServiceDate`): vagas oficiais por dia
 * do turno, em 7 grupos que somam o total (atual e anterior), mais falsas e teste à parte.
 * Bloco aditivo: API antiga não manda e a tela fica como era. Dentro do bloco, só o que a tela
 * não pode adivinhar é obrigatório; as cobertas por suplente e a média são opcionais.
 */
const serviceDateGroupSchema = z.object({
  key: z.string(),
  label: z.string(),
  outcomes: z.array(z.string()).catch([]),
  current: count,
  previous: count,
  change: changeSchema.catch(null),
  shareOfTotal: z.object({ current: ratioSchema, previous: ratioSchema }).optional().catch(undefined),
  /** Quantas do grupo entram nas válidas (já começaram). API de antes de 28/12/2026 não manda. */
  inValid: optional(z.object({ current: count, previous: count })),
  /** `null` = o grupo não tem porcentagem sobre as válidas (Canceladas, Ainda vão acontecer). */
  shareOfValid: optional(z.object({ current: ratioSchema, previous: ratioSchema }).nullable()),
});

/** Contagem do bloco novo: `change` ausente ou malformado vira `null` e o bloco segue. */
const serviceCountSchema = countIndicatorSchema.extend({ change: changeSchema.catch(null) });

const countPairSchema = z.object({ current: count, previous: count });

const vacanciesByServiceDateSchema = z.object({
  base: z.string(),
  period: periodSchema,
  total: serviceCountSchema,
  groups: z.array(serviceDateGroupSchema),
  groupsSum: countPairSchema,
  fake: serviceCountSchema,
  test: serviceCountSchema,
  grossTotal: countPairSchema,
  coveredNoShows: optional(serviceCountSchema),
  candidatesPerVacancy: optional(
    ratioIndicatorSchema.extend({ change: changeSchema.catch(null) }),
  ),
  byOutcome: z.object({ current: outcomeCountsSchema, previous: outcomeCountsSchema }),
  /**
   * A base das porcentagens (28/12/2026): oficiais que já começaram, menos as canceladas, a mesma conta
   * do card "Concluídas sobre vagas válidas". API antiga não manda, e a tela segue sobre as oficiais.
   */
  valid: optional(z.object({ current: validVacanciesSchema, previous: validVacanciesSchema })),
  /** Por categoria, quantas já começaram. */
  startedByOutcome: optional(
    z.object({ current: outcomeCountsSchema, previous: outcomeCountsSchema }),
  ),
});

const dashboardSchema = z.object({
  generatedAt: z.string(),
  period: optional(periodSchema),
  exclusions: optional(z.object({ excludedAccounts: count, qaServiceType: z.string() })),
  totals: z
    .object({
      freelancers: optional(count),
      contractors: optional(count),
      platformRevenueCents: optional(count),
      /** API de antes de 25/11/2026 não manda: T3 segue sendo só a receita do app. */
      gmvCents: optional(count),
      /**
       * Regra única de 15/12/2026: `gmvCents` só com serviço concluído, e o resto do que foi pago vem
       * separado (por vir / sem serviço concluído). API antiga não manda, e o texto fica o de antes.
       */
      gmvUpcomingCents: optional(count),
      gmvNotCompletedCents: optional(count),
      paidVacancies: optional(count),
      firstPaymentAt: optional(z.string().nullable()),
      gmvByMethod: optional(z.array(z.object({ method: z.string(), cents: count }))),
    })
    .catch({}),
  indicators: z
    .object({
      freelancerSignups: optional(countIndicatorSchema),
      contractorSignups: optional(countIndicatorSchema),
      vacanciesCreated: optional(countIndicatorSchema),
      vacanciesCompleted: optional(shareIndicatorSchema),
      vacanciesEndedWithoutProvider: optional(shareIndicatorSchema),
      hiresPerContractor: optional(ratioIndicatorSchema),
      contractorActivation: optional(ratioIndicatorSchema),
      freelancerActivation: optional(ratioIndicatorSchema),
      candidatesPerVacancy: optional(ratioIndicatorSchema),
      platformRating: optional(ratingIndicatorSchema),
      freelancerRating: optional(ratingIndicatorSchema),
      contractorRating: optional(ratingIndicatorSchema),
    })
    .catch({}),
  topContractors: optional(z.array(topContractorSchema)),
  /** API de antes de 18/11/2026 não manda: a seção mostra o aviso e o resto continua. */
  vacancyOutcomes: optional(vacancyOutcomesSchema),
  noShows: optional(noShowsSchema),
  /** API de antes de 23/11/2026 não manda: a seção Vagas continua pela data de criação. */
  vacanciesByServiceDate: optional(vacanciesByServiceDateSchema),
});

export type DashboardChange = z.infer<typeof changeSchema>;
export type DashboardRatio = z.infer<typeof ratioSchema>;
export type DashboardRating = z.infer<typeof ratingSchema>;
export type DashboardCountIndicator = z.infer<typeof countIndicatorSchema>;
export type DashboardShareIndicator = z.infer<typeof shareIndicatorSchema>;
export type DashboardRatioIndicator = z.infer<typeof ratioIndicatorSchema>;
export type DashboardRatingIndicator = z.infer<typeof ratingIndicatorSchema>;
export type DashboardPeriod = z.infer<typeof periodSchema>;
export type DashboardTopContractor = z.infer<typeof topContractorSchema>;
export type DashboardOutcomeSummary = z.infer<typeof outcomeSummarySchema>;
export type DashboardVacancyOutcomes = z.infer<typeof vacancyOutcomesSchema>;
export type DashboardNoShowSummary = z.infer<typeof noShowSummarySchema>;
export type DashboardNoShows = z.infer<typeof noShowsSchema>;
export type DashboardServiceDateGroup = z.infer<typeof serviceDateGroupSchema>;
export type DashboardValidVacancies = z.infer<typeof validVacanciesSchema>;
export type DashboardVacanciesByServiceDate = z.infer<typeof vacanciesByServiceDateSchema>;
export type AdminDashboard = z.infer<typeof dashboardSchema>;
export type DashboardIndicators = AdminDashboard["indicators"];

export interface AdminDashboardParams {
  period?: AdminMetricsPeriodPreset;
  /** Só com `period=custom`: YYYY-MM-DD (Brasília), `to` inclusivo. */
  from?: string;
  to?: string;
}

function unavailableOr(error: unknown): never {
  if (isAxiosError(error) && error.response?.status === 404) throw new DashboardUnavailableError();
  throw error;
}

export async function getAdminDashboard(params: AdminDashboardParams = {}): Promise<AdminDashboard> {
  const custom = params.period === "custom";
  try {
    const res = await adminApi.get("/dashboard", {
      params: {
        ...(params.period ? { period: params.period } : {}),
        ...(custom && params.from ? { from: params.from } : {}),
        ...(custom && params.to ? { to: params.to } : {}),
      },
    });
    return dashboardSchema.parse(res.data?.data);
  } catch (error) {
    return unavailableOr(error);
  }
}

// ─── Status das vagas (S1–S7) ───────────────────────────────────────────────

export type VacancyStagesScope = "today" | "upcoming";
export const VACANCY_STAGE_KEYS = ["S1", "S2", "S3", "S4", "S5", "S6", "S7"] as const;
/**
 * "Turno acabou, falta confirmar" (lote de 01/12, item 1). Só vem com a chave
 * `ADMIN_VACANCY_OPS_ENABLED` da API. Régua da revisão ADMIN-1 (API `b6059ac5`): o S6 fica com o
 * turno correndo e com o turno acabado de presença já confirmada e serviço aberto; o S6E, com o
 * turno acabado e a presença sem decisão (a empresa não respondeu, ou o caso está com o freelancer
 * ou o suporte); a falta confirmada com o serviço aberto sai do S6, do S6E e do S1. Então
 * S6 + S6E = o S6 de antes sem as faltas confirmadas, e o S1 pode ficar menor que com a chave
 * desligada. Sem a chave, a resposta não tem S6E.
 */
export const SHIFT_ENDED_STAGE_KEY = "S6E" as const;
export type VacancyStageKey = (typeof VACANCY_STAGE_KEYS)[number] | typeof SHIFT_ENDED_STAGE_KEY;

const stageVacancySchema = z.object({
  id: z.string(),
  module: z.string(),
  title: z.string(),
  serviceType: z.string(),
  contractorName: z.string().nullable(),
  city: z.string().nullable(),
  startTime: z.string(),
  endTime: z.string(),
  /** Minutos que somados à hora de parede dão o instante (API de 19/12/2026; a antiga não manda = 0). */
  tzShiftMinutes: z.number().optional().catch(undefined),
  stage: z.string(),
  alert: z.boolean(),
});

const stageSummarySchema = z.object({
  count: count,
  alerts: count,
  vacancies: z.array(stageVacancySchema).catch([]),
  truncated: z.boolean().catch(false),
});

const vacancyStagesSchema = z.object({
  generatedAt: z.string(),
  scope: z.string(),
  dayStart: z.string(),
  dayEnd: z.string().nullable(),
  stages: z.object({
    S1: optional(stageSummarySchema),
    S2: optional(stageSummarySchema),
    S3: optional(stageSummarySchema),
    S4: optional(stageSummarySchema),
    S5: optional(stageSummarySchema),
    S6: optional(stageSummarySchema),
    S6E: optional(stageSummarySchema),
    S7: optional(stageSummarySchema),
  }),
});

export type StageVacancy = z.infer<typeof stageVacancySchema>;
export type StageSummary = z.infer<typeof stageSummarySchema>;
export type VacancyStages = z.infer<typeof vacancyStagesSchema>;

/** A API separou o S6 (veio o S6E): o S1 e o S6 mudam de texto e o card do S6E aparece. */
export function hasShiftEndedStage(stages: VacancyStages["stages"]): boolean {
  return stages.S6E !== undefined;
}

/** Os cards, na ordem: o S6E entra logo depois do S6, só quando a API o manda. */
export function visibleStageKeys(stages: VacancyStages["stages"]): VacancyStageKey[] {
  if (!hasShiftEndedStage(stages)) return [...VACANCY_STAGE_KEYS];
  return ["S1", "S2", "S3", "S4", "S5", "S6", SHIFT_ENDED_STAGE_KEY, "S7"];
}

export async function getVacancyStages(scope: VacancyStagesScope): Promise<VacancyStages> {
  try {
    const res = await adminApi.get("/dashboard/vacancy-stages", { params: { scope } });
    return vacancyStagesSchema.parse(res.data?.data);
  } catch (error) {
    return unavailableOr(error);
  }
}

// ─── Indicadores de negócio e lista de vagas por card (pedido do Diego, 25/11/2026) ─────────

const paidTotalsSchema = z.object({
  vacancies: count,
  cents: count,
  averageTicketCents: nullableNumber,
  contractors: count,
});

const marginLineSchema = z.object({
  key: z.string(),
  label: z.string(),
  cents: count,
  detail: z.string(),
});

const grossMarginSchema = z.object({
  revenueCents: count,
  costCents: count,
  marginCents: count,
  margin: ratioSchema,
  revenueLines: z.array(marginLineSchema).catch([]),
  costLines: z.array(marginLineSchema).catch([]),
  notMeasured: z.array(z.string()).catch([]),
});

const hiringSchema = z.object({
  vacanciesPerContractor: ratioSchema,
  revenuePerContractorCents: nullableNumber,
  revenuePerContractorCheckCents: nullableNumber,
  appRevenuePerContractorCents: nullableNumber,
});

const pair = <T extends z.ZodTypeAny>(schema: T) => z.object({ current: schema, previous: schema });

const contractorTicketSchema = z.object({
  contractorUserId: z.string(),
  name: z.string().nullable(),
  city: z.string().nullable(),
  uf: z.string().nullable(),
  vacancies: count,
  cents: count,
  averageTicketCents: nullableNumber,
});

const recurrenceSchema = ratioSchema.extend({ recurring: count });

/**
 * Só vagas cujo serviço já começou (pedido do Denner, 02/12/2026): os indicadores principais
 * contam só vaga com início até agora (em andamento ou que já aconteceu); as futuras ficam fora
 * até a hora do serviço. `applied` = o período escolhido ainda não acabou (então a conta para em
 * `at`, o "agora" da API). API antiga não manda o bloco, e a tela mostra os textos de antes:
 * a presença do bloco é o que diz qual regra a API seguiu.
 */
const cutoffSchema = z.object({
  at: z.string(),
  applied: z.boolean(),
  /** Vagas oficiais do período que ainda não começaram (= `validVacancies.current.futureExcluded`). */
  futureVacancies: count.catch(0),
  /** Vagas pagas do período com serviço ainda por vir, fora do ticket e das outras contas. */
  futurePaidVacancies: count.catch(0),
});

/**
 * Regra única do faturamento (decisão do Denner, 15/12/2026; a mesma do Gestão de Time): `billing` só
 * conta serviço concluído, pelo dia em que terminou, e o que foi pago fora disso vem aqui. API antiga
 * não manda o bloco: a presença dele é o que diz qual regra a API seguiu.
 */
const paidAmountSchema = z.object({ vacancies: count, cents: count });
const paidNotCompletedSchema = z.object({ upcoming: paidAmountSchema, started: paidAmountSchema });

const indicatorsSchema = z.object({
  generatedAt: z.string(),
  period: periodSchema,
  billing: z.object({
    current: paidTotalsSchema,
    previous: paidTotalsSchema,
    allTime: paidTotalsSchema,
    change: changeSchema,
    appRevenueCents: pair(count),
    notCompleted: optional(paidNotCompletedSchema),
  }),
  ticketByContractor: z.object({
    rows: z.array(contractorTicketSchema).catch([]),
    truncated: z.boolean().catch(false),
  }),
  hiring: pair(hiringSchema),
  recurrence: pair(recurrenceSchema),
  conversion: z.object({
    contractor: pair(ratioSchema),
    freelancer: pair(
      z.object({ registered: count, released: ratioSchema, served: ratioSchema }),
    ).extend({
      /** A trava da aula está ligada? `false` = "liberados" não está em uso. API anterior não manda. */
      orientationInUse: z.boolean().optional().catch(undefined),
    }),
  }),
  margin: pair(grossMarginSchema),
  validVacancies: pair(validVacanciesSchema),
  /** API de antes de 02/12/2026 não manda: os textos dos cards ficam como eram. */
  cutoff: optional(cutoffSchema),
});

export type DashboardIndicators2 = z.infer<typeof indicatorsSchema>;
export type DashboardIndicatorsCutoff = z.infer<typeof cutoffSchema>;
export type DashboardContractorTicket = z.infer<typeof contractorTicketSchema>;
export type DashboardGrossMargin = z.infer<typeof grossMarginSchema>;

export async function getDashboardIndicators(
  params: AdminDashboardParams = {},
): Promise<DashboardIndicators2> {
  const custom = params.period === "custom";
  try {
    const res = await adminApi.get("/dashboard/indicators", {
      params: {
        ...(params.period ? { period: params.period } : {}),
        ...(custom && params.from ? { from: params.from } : {}),
        ...(custom && params.to ? { to: params.to } : {}),
      },
    });
    return indicatorsSchema.parse(res.data?.data);
  } catch (error) {
    return unavailableOr(error);
  }
}

/** Cards que abrem a lista: tudo, as válidas e cada grupo de "Vagas" (chaves de `SERVICE_DATE_GROUPS`). */
export type VacancyListGroup = string;

const vacancyListItemSchema = z.object({
  id: z.string(),
  module: z.string(),
  title: z.string().nullable(),
  serviceType: z.string().nullable(),
  contractorName: z.string().nullable(),
  startTime: z.string(),
  tzShiftMinutes: z.number().optional().catch(undefined),
  paidCents: nullableNumber,
  outcome: z.string(),
  /** Concluída que a empresa ainda não avaliou (API de 14/12/2026; a antiga não manda). */
  awaitingEvaluation: z.boolean().optional().catch(undefined),
  cancellation: z
    .object({
      by: z.enum(["SUPPORT", "SYSTEM", "COMPANY"]),
      at: z.string().nullable(),
      reason: z.string().nullable(),
    })
    .nullable(),
});

const vacancyListSchema = z.object({
  generatedAt: z.string(),
  period: periodSchema,
  group: z.string(),
  page: count,
  pageSize: count,
  total: count,
  paidCentsTotal: count,
  truncated: z.boolean().catch(false),
  items: z.array(vacancyListItemSchema),
});

export type VacancyListItem = z.infer<typeof vacancyListItemSchema>;
export type VacancyList = z.infer<typeof vacancyListSchema>;

export interface VacancyListParams extends AdminDashboardParams {
  group: VacancyListGroup;
  page?: number;
}

export async function getDashboardVacancies(params: VacancyListParams): Promise<VacancyList> {
  const custom = params.period === "custom";
  try {
    const res = await adminApi.get("/dashboard/vacancies", {
      params: {
        group: params.group,
        page: params.page ?? 1,
        ...(params.period ? { period: params.period } : {}),
        ...(custom && params.from ? { from: params.from } : {}),
        ...(custom && params.to ? { to: params.to } : {}),
      },
    });
    return vacancyListSchema.parse(res.data?.data);
  } catch (error) {
    return unavailableOr(error);
  }
}
