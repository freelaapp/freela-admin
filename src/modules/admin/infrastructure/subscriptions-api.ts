import axios from "axios";
import { z } from "zod";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import type { FixedJobTrialAdmin, FixedJobTrialSummary } from "../domain/fixed-job-trial";
import { readOfferFields, type OfferFields, type QuotaCycle } from "../domain/plan-display";

const subscriptionsApi = createAuthedClient("/v1/admin/subscriptions");
/** Catálogo público (`/v1/plans`): só os planos ativos. */
const plansApi = createAuthedClient("/v1/plans");

// ─── Tipos ──────────────────────────────────────────────────────────────────

/** Os códigos da tabela antiga, que o painel já conhece. */
export type KnownPlanCode = "FREE" | "BASIC" | "VIP" | "ENTERPRISE";
/** Aberto: a tabela nova manda `PREMIUM_15`, `PREMIUM_30`… e o nome vem da API. */
export type PlanCode = KnownPlanCode | (string & {});
export type SubscriptionStatus = "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED";

/** Os campos de `OfferFields` e `quota.cycle` só vêm em empresa da tabela nova. */
export interface SubscriptionRow extends OfferFields {
  storeId: string;
  organizationId: string;
  organizationName: string;
  contractorUserId: string;
  /** Nome dado à loja na criação (muitas vezes a razão social). */
  name: string;
  /**
   * Nome fantasia do cadastro da empresa — o que Empresas, Vagas e Pipeline
   * mostram. `null` = cadastro sem nome fantasia; ausente = API anterior a 16/11/2026.
   */
  tradeName?: string | null;
  cnpj: string | null;
  taxRegime: string | null;
  planCode: PlanCode;
  status: SubscriptionStatus | null;
  scheduledPlanCode: PlanCode | null;
  currentPeriodEnd: string | null;
  courtesyUntil: string | null;
  underCourtesy: boolean;
  /** Última concessão de teste de vaga fixa. Ausente = API anterior ao teste. */
  fixedJobTrial?: FixedJobTrialSummary | null;
  /** Vagas no mês (API de 27/10/2026). Ausente = API anterior. */
  quota?: QuotaUsage | null;
  /** Semana sem taxa valendo (vale para turnos até `untilDate`). Ausente = API anterior. */
  feeWaiver?: { endsAt: string; untilDate: string } | null;
  /** Taxa cobrada hoje (0 com a semana sem taxa). Ausente = API anterior. */
  effectiveFeePercent?: number | null;
}

export interface SubscriptionListResult {
  rows: SubscriptionRow[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

/**
 * Cota do mês. Sem limite (Grátis e Vip desde 26/10/2026): `limit` e `remaining`
 * nulos. `overQuota`: o que acontece depois da cota (Premium = comercial).
 */
export interface QuotaUsage {
  periodYm: string;
  limit: number | null;
  used: number;
  remaining: number | null;
  overQuota?: "EXTRA_CHARGE" | "CONTACT_SALES" | null;
  /** O ciclo da tabela nova. Ausente = tabela antiga (contador por mês). */
  cycle?: QuotaCycle;
}

export interface QuotaBalance extends QuotaUsage {
  planCode: string;
  extraJobPriceInCents: number;
}

export type AdminActionType =
  | "PLAN_ASSIGNED"
  | "PLAN_SCHEDULED"
  | "COURTESY_GRANTED"
  | "COURTESY_REVOKED"
  | "PERIOD_EXTENDED"
  | "QUOTA_ADJUSTED"
  | "CANCELLED"
  | "NOT_RENEWED"
  | "FIXED_JOB_TRIAL_GRANTED"
  | "FIXED_JOB_TRIAL_UPDATED"
  | "FIXED_JOB_TRIAL_REVOKED"
  | "FEE_WAIVER_GRANTED"
  | "FEE_WAIVER_REVOKED"
  | "NETWORK_OWNER_SET"
  | "NETWORK_UNIT_CREATED"
  // Preço combinado da loja (21/12/2026). A nota já vem pronta da API.
  | "PLAN_PRICE_SET"
  | "PLAN_PRICE_CHANGED"
  | "PLAN_PRICE_REMOVED";

export interface AdminAction {
  id: string;
  action: AdminActionType;
  fromPlanCode: PlanCode | null;
  toPlanCode: PlanCode | null;
  courtesyUntil: string | null;
  quotaDelta: number | null;
  note: string | null;
  adminEmail: string | null;
  createdAt: string;
}

export interface QuotaLedgerEntry {
  id: string;
  periodYm: string;
  delta: number;
  reason: string;
  note: string | null;
  createdAt: string;
}

export interface SubscriptionDetail extends OfferFields {
  store: {
    id: string;
    name: string;
    cnpj: string | null;
    taxRegime: string | null;
    contractorUserId: string;
    organizationName: string;
    tradeName?: string | null;
  };
  plan: { code: PlanCode; name: string; monthlyPriceInCents: number; serviceFeePercent: number };
  subscription: {
    status: SubscriptionStatus;
    currentPeriodStart: string;
    currentPeriodEnd: string;
    scheduledPlanCode: PlanCode | null;
    /** A empresa pediu para sair do plano no fim do ciclo (a API manda a linha inteira). */
    cancelAtPeriodEnd?: boolean;
    courtesyUntil: string | null;
    courtesyReason: string | null;
  } | null;
  quota: QuotaBalance | null;
  quotaLedger: QuotaLedgerEntry[];
  adminActions: AdminAction[];
  /** Última concessão de teste de vaga fixa (qualquer estado). */
  fixedJobTrial?: FixedJobTrialAdmin | null;
  /** Semana sem taxa: a valendo (`active`) e as últimas concessões. Ausente = API anterior. */
  feeWaiver?: { active: { untilDate: string; endsAt: string } | null } | null;
  /** Taxa cobrada hoje; `plan.serviceFeePercent` é a nominal. */
  effectiveFeePercent?: number | null;
}

export interface ListParams {
  planCode?: PlanCode;
  /** Só com `novaActive`: a API de hoje recusa parâmetro que não conhece (400). */
  priceTable?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

// ─── Funções ────────────────────────────────────────────────────────────────

export async function listSubscriptions(params: ListParams): Promise<SubscriptionListResult> {
  const res = await subscriptionsApi.get("", { params });
  const data = res.data.data;
  return { rows: Array.isArray(data) ? data.map(readOfferFields) : data, meta: res.data.meta };
}

/**
 * Códigos dos planos ativos, para os seletores de atribuir plano. O `/v1/plans`
 * já devolve só os ativos; o filtro por `isActive` é para quando o campo vier.
 */
export async function listActivePlanCodes(): Promise<PlanCode[]> {
  const res = await plansApi.get("");
  const plans: { code: PlanCode; isActive?: boolean }[] = res.data?.data ?? [];
  return plans.filter((plan) => plan.isActive !== false).map((plan) => plan.code);
}

export async function getSubscription(storeId: string): Promise<SubscriptionDetail> {
  const res = await subscriptionsApi.get(`/${storeId}`);
  return readOfferFields(res.data.data);
}

/**
 * Trocar direto e cortesia cancelam o Pix de troca de plano em aberto da loja
 * (API de 21/12/2026) e devolvem quantos foram. Trocar direto, cortesia e
 * estender também cancelam o Pix da RENOVAÇÃO que ficou de um ciclo ou plano que
 * mudou (R14 de 08-preco-combinado.md) e devolvem quantos foram. API anterior
 * não manda os campos: conta como zero. Nunca lança: a ação já foi feita.
 *
 * `cardStopped` (cartão 0f9b8f97, mensalidade no cartão): trocar, dar cortesia
 * e estender o ciclo desligam o cartão da loja, e a API diz se desligou. API sem
 * o campo: `false`.
 */
export interface PlanPixCancelled {
  cancelledPendingCharges: number;
  /** Pix da renovação cancelados junto (R14). `0` com a API anterior. */
  cancelledRenewalCharges: number;
  /** O cartão ligado (ou o link esperando o cadastro) foi desligado junto. */
  cardStopped: boolean;
  /** A troca ficou para o fim do ciclo (só no pedido de agendar). */
  scheduled?: true;
}

/** Cortesia: quando a empresa já pagou o próximo ciclo, a cortesia só começa depois dele (R11). */
export interface CourtesyGranted extends PlanPixCancelled {
  /** Instante em que a cortesia começa (o fim do ciclo pago). `null` = começa agora, como sempre. */
  courtesyStartsAt: string | null;
}

const COUNT_SCHEMAS = {
  cancelledPendingCharges: z.object({ cancelledPendingCharges: z.number() }),
  cancelledRenewalCharges: z.object({ cancelledRenewalCharges: z.number() }),
};

/** Um número por vez: um campo estranho não zera o outro. */
function countOf(data: unknown, field: keyof typeof COUNT_SCHEMAS): number {
  const parsed = COUNT_SCHEMAS[field].safeParse(data);
  if (!parsed.success) return 0;
  const value = (parsed.data as Record<string, number>)[field];
  return Number.isFinite(value) ? value : 0;
}

const cardStoppedSchema = z.object({ cardStopped: z.boolean() });

function cardStoppedOf(data: unknown): boolean {
  const parsed = cardStoppedSchema.safeParse(data);
  return parsed.success ? parsed.data.cardStopped : false;
}

function cancelledOf(data: unknown): PlanPixCancelled {
  return {
    cancelledPendingCharges: countOf(data, "cancelledPendingCharges"),
    cancelledRenewalCharges: countOf(data, "cancelledRenewalCharges"),
    cardStopped: cardStoppedOf(data),
  };
}

const courtesyStartsAtSchema = z.object({ courtesyStartsAt: z.string() });

/**
 * `immediate: false` agenda a descida de plano para o fim do ciclo (contrato 02, 1.7).
 * `reason` é obrigatório na tabela nova e recusado (400) na antiga: só vai quando vier.
 */
export async function assignPlan(
  storeId: string,
  planCode: PlanCode,
  immediate = true,
  reason?: string,
): Promise<PlanPixCancelled> {
  const res = await subscriptionsApi.patch(`/${storeId}`, {
    planCode,
    immediate,
    ...(reason ? { reason } : {}),
  });
  const cancelled = cancelledOf(res.data?.data);
  const scheduled = !immediate && typeof res.data?.data?.scheduledPlanCode === "string";
  return scheduled ? { ...cancelled, scheduled } : cancelled;
}

export async function grantCourtesy(
  storeId: string,
  input: { planCode?: PlanCode; months: number; note?: string },
): Promise<CourtesyGranted> {
  const res = await subscriptionsApi.post(`/${storeId}/courtesy`, input);
  const data: unknown = res.data?.data;
  const startsAt = courtesyStartsAtSchema.safeParse(data);
  return {
    ...cancelledOf(data),
    courtesyStartsAt: startsAt.success ? startsAt.data.courtesyStartsAt : null,
  };
}

export async function revokeCourtesy(storeId: string, note?: string) {
  const res = await subscriptionsApi.delete(`/${storeId}/courtesy`, { data: { note } });
  return res.data.data;
}

/**
 * Estender só cancela o Pix da renovação (o de troca fica) e desliga o cartão.
 * Nunca lança depois da resposta: o ciclo já foi estendido.
 */
export async function extendPeriod(
  storeId: string,
  input: { days: number; note?: string },
): Promise<Pick<PlanPixCancelled, "cancelledRenewalCharges" | "cardStopped">> {
  const res = await subscriptionsApi.post(`/${storeId}/extend`, input);
  const data: unknown = res.data?.data;
  return {
    cancelledRenewalCharges: countOf(data, "cancelledRenewalCharges"),
    cardStopped: cardStoppedOf(data),
  };
}

export async function adjustQuota(storeId: string, input: { delta: number; note?: string }) {
  const res = await subscriptionsApi.post(`/${storeId}/quota`, input);
  return res.data.data;
}

// ─── Teste de vaga fixa (CLT) ───────────────────────────────────────────────
// Corpo só com o que o DTO aceita (whitelist): o storeId vai na URL.

export async function grantFixedJobTrial(
  storeId: string,
  input: { quota: number; days: number; note?: string },
): Promise<FixedJobTrialAdmin> {
  const res = await subscriptionsApi.post(`/${storeId}/fixed-job-trial`, input);
  return res.data.data;
}

export async function updateFixedJobTrial(
  storeId: string,
  input: { quota?: number; expiresOn?: string; note?: string },
): Promise<FixedJobTrialAdmin> {
  const res = await subscriptionsApi.patch(`/${storeId}/fixed-job-trial`, input);
  return res.data.data;
}

export async function revokeFixedJobTrial(storeId: string, note?: string): Promise<FixedJobTrialAdmin> {
  const res = await subscriptionsApi.delete(`/${storeId}/fixed-job-trial`, { data: { note } });
  return res.data.data;
}

// ─── Pix na troca de plano (20/12/2026, cartão 0f9b8f97) ────────────────────
// O admin gera o Pix e o plano SÓ muda quando o pagamento cai (pela API, no aviso
// da Woovi). Trocar direto (`assignPlan`) continua existindo, na hora e sem cobrança.
//
// - `POST   /:storeId/plan-charge { planCode }` → `{ charge, reused }`
// - `GET    /:storeId/plan-charges`             → `{ live, recent }`
// - `DELETE /:storeId/plan-charge/:chargeId`    → `{ charge }` (sem corpo)
//
// Formato lido do controller e de `subscription-charge-view.ts` da API. Respostas
// validadas com Zod na fronteira; campo a mais é ignorado e situação desconhecida
// não derruba a tela (vira texto cru).

const nullableText = z
  .string()
  .nullable()
  .optional()
  .transform((v) => v ?? null);

/**
 * Situação da cobrança, calculada pela API na leitura (nada grava "vencido"):
 * `PAID_NOT_APPLIED` = o dinheiro entrou depois de a cobrança ser cancelada ou
 * vencer, e o plano NÃO foi trocado.
 */
export type PlanChargeDisplayStatus =
  | "AWAITING_PAYMENT"
  | "EXPIRED"
  | "PAID"
  | "CANCELLED"
  | "PAID_NOT_APPLIED";

const planChargeSchema = z.object({
  id: z.string(),
  planCode: z.string(),
  /** Mensalidade cheia do plano, gravada na cobrança na hora de gerar. */
  amountInCents: z.number(),
  status: z.string(),
  displayStatus: z.string(),
  /** Código, imagem e link só vêm preenchidos enquanto a cobrança espera o pagamento. */
  brCode: nullableText,
  qrCodeImage: nullableText,
  paymentLinkUrl: nullableText,
  expiresAt: z.string(),
  paidAt: nullableText,
  createdAt: z.string(),
  /** Quem gerou pelo painel; `null` = a própria empresa, no site ou no app. */
  createdByAdminEmail: nullableText,
  cancelledAt: nullableText,
  /** E-mail de quem cancelou, ou uma marca de sistema (`system:…`). */
  cancelledByAdminEmail: nullableText,
  // Mensalidade no cartão (cartão 0f9b8f97). Todos opcionais: API anterior não
  // manda, e ausente continua ausente (não vira `null`).
  /** Por onde a cobrança é ou foi paga: `"PIX"` ou `"CARD"`. Ausente = Pix. */
  method: z.string().nullable().optional(),
  /** "VISA", "MASTERCARD"…: só em cobrança paga no cartão. */
  cardBrand: z.string().nullable().optional(),
  cardLast4: z.string().nullable().optional(),
  /** Contestação no banco do dono do cartão (texto da API). */
  chargebackStatus: z.string().nullable().optional(),
  refundedAt: z.string().nullable().optional(),
});

const planChargesSchema = z.object({
  live: planChargeSchema
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  recent: z.array(planChargeSchema).optional().default([]),
});

const openPlanChargeSchema = z.object({
  charge: planChargeSchema,
  reused: z.boolean().optional().default(false),
});

const cancelPlanChargeSchema = z.object({ charge: planChargeSchema });

export type AdminPlanCharge = z.infer<typeof planChargeSchema>;
/** `live` = a cobrança de troca que dá para pagar agora; `recent` = as 5 últimas. */
export type AdminPlanCharges = z.infer<typeof planChargesSchema>;
/** `reused` = já existia uma cobrança viva do mesmo plano e preço: é a mesma. */
export type OpenPlanChargeResult = z.infer<typeof openPlanChargeSchema>;

/** Corpo só com `{ planCode }`: o valor nunca vai no pedido (a API recusa campo a mais). */
export async function openPlanCharge(
  storeId: string,
  planCode: PlanCode,
): Promise<OpenPlanChargeResult> {
  const res = await subscriptionsApi.post(`/${encodeURIComponent(storeId)}/plan-charge`, {
    planCode,
  });
  return openPlanChargeSchema.parse(res.data?.data);
}

export async function listPlanCharges(storeId: string): Promise<AdminPlanCharges> {
  const res = await subscriptionsApi.get(`/${encodeURIComponent(storeId)}/plan-charges`);
  return planChargesSchema.parse(res.data?.data);
}

/** Sem corpo: a loja e a cobrança vão na URL. */
export async function cancelPlanCharge(storeId: string, chargeId: string): Promise<AdminPlanCharge> {
  const res = await subscriptionsApi.delete(
    `/${encodeURIComponent(storeId)}/plan-charge/${encodeURIComponent(chargeId)}`,
  );
  return cancelPlanChargeSchema.parse(res.data?.data).charge;
}

// ─── Mensalidade no cartão (21/12/2026, cartão 0f9b8f97, 2ª parte) ──────────
// O admin gera um link do Asaas e manda para a loja. A loja cadastra o cartão lá
// e a mensalidade passa a ser cobrada sozinha, todo mês. Contrato: seção 4.5 de
// docs_roadmap/2026-12-21-lote-dia/06-cartao-asaas-desenho.md.
//
// - `GET    /:storeId/card`                  → `{ available, current, nextChargeAt, events, history }`
// - `POST   /:storeId/card-link { planCode }` → `{ card, checkoutUrl, expiresAt, reused }`
// - `DELETE /:storeId/card`                  → `{ card }` (sem corpo)
//
// O `GET` e o `DELETE` funcionam com a chave da API desligada. API sem as rotas
// responde 404: a tela não mostra nada de cartão. Situação, motivo e tipo de
// evento são texto: valor novo não derruba a tela.

/** Estado gravado do cartão (seção 4.2 do desenho). */
export type PlanCardStatus = "PENDING_SETUP" | "ACTIVE" | "STOPPING" | "STOPPED" | "EXPIRED";

const planCardViewSchema = z.object({
  id: z.string(),
  status: z.string(),
  /** `"UPGRADE"` = troca de plano paga no cartão; `"RENEWAL"` = cartão no plano atual. */
  purpose: nullableText,
  planCode: z.string(),
  /** Valor cobrado por mês, gravado na hora de gerar o link. */
  amountInCents: z.number(),
  brand: nullableText,
  last4: nullableText,
  asaasSubscriptionId: nullableText,
  asaasCustomerId: nullableText,
  asaasCheckoutId: nullableText,
  checkoutUrl: nullableText,
  checkoutExpiresAt: nullableText,
  /** Dia da primeira cobrança, `AAAA-MM-DD`. */
  firstChargeOn: nullableText,
  /** E-mail de quem gerou o link; `null` = a própria empresa. */
  createdBy: nullableText,
  createdAt: nullableText,
  linkedAt: nullableText,
  stoppedAt: nullableText,
  stopReason: nullableText,
  stoppedBy: nullableText,
  stopAttempts: z
    .number()
    .nullable()
    .optional()
    .transform((v) => v ?? 0),
});

const planCardEventSchema = z.object({
  at: z.string(),
  kind: z.string(),
  asaasEvent: nullableText,
  note: nullableText,
  actor: nullableText,
});

/** Lista que larga o item fora do formato em vez de derrubar a seção inteira. */
function lenientList<T extends z.ZodTypeAny>(item: T) {
  return z
    .array(z.unknown())
    .nullable()
    .optional()
    .transform((list) =>
      (list ?? []).flatMap((value) => {
        const parsed = item.safeParse(value);
        return parsed.success ? [parsed.data as z.infer<T>] : [];
      }),
    );
}

/** Taxa que a empresa paga por cima do preço no cartão. Ausente = a tela não fala em taxa. */
const planCardFeeSchema = z
  .object({ percent: z.number().min(0), fixedCents: z.number().min(0) })
  .nullable()
  .optional()
  .catch(null);

export type PlanCardFee = NonNullable<z.infer<typeof planCardFeeSchema>>;

const planCardSchema = z.object({
  /** A API aceita gerar link agora. Ausente = não. */
  available: z.boolean().optional().default(false),
  current: planCardViewSchema
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  /** Fim do ciclo, quando o cartão está ligado. */
  nextChargeAt: nullableText,
  fee: planCardFeeSchema,
  /** Os 20 últimos eventos, do mais novo para o mais velho. */
  events: lenientList(planCardEventSchema),
  /** Cartões anteriores (os 5 últimos). */
  history: lenientList(planCardViewSchema),
});

const openPlanCardLinkSchema = z.object({
  card: planCardViewSchema,
  checkoutUrl: nullableText,
  expiresAt: nullableText,
  reused: z.boolean().optional().default(false),
});

const stopPlanCardSchema = z.object({ card: planCardViewSchema });

export type AdminPlanCardView = z.infer<typeof planCardViewSchema>;
export type AdminPlanCardEvent = z.infer<typeof planCardEventSchema>;
export type AdminPlanCard = z.infer<typeof planCardSchema>;
/** `reused` = já existia um link vivo do mesmo plano e preço: é o mesmo. */
export type OpenPlanCardLinkResult = z.infer<typeof openPlanCardLinkSchema>;

export async function getPlanCard(storeId: string): Promise<AdminPlanCard> {
  const res = await subscriptionsApi.get(`/${encodeURIComponent(storeId)}/card`);
  return planCardSchema.parse(res.data?.data);
}

/**
 * Corpo só com `{ planCode }`. Plano atual = ligar o cartão (cobra no fim do
 * ciclo); plano mais caro = troca paga no cartão (cobra na hora). Vale 24 h.
 */
export async function openPlanCardLink(
  storeId: string,
  planCode: PlanCode,
): Promise<OpenPlanCardLinkResult> {
  const res = await subscriptionsApi.post(`/${encodeURIComponent(storeId)}/card-link`, {
    planCode,
  });
  return openPlanCardLinkSchema.parse(res.data?.data);
}

/** Sem corpo. Desliga o cartão ligado ou cancela o link ainda não usado. */
export async function stopPlanCard(storeId: string): Promise<AdminPlanCardView> {
  const res = await subscriptionsApi.delete(`/${encodeURIComponent(storeId)}/card`);
  return stopPlanCardSchema.parse(res.data?.data).card;
}

/** Plano ativo com a mensalidade da tabela de planos (`GET /v1/plans`). */
export interface ActivePlanPrice {
  code: PlanCode;
  monthlyPriceInCents: number;
}

/** Pix e cartão do painel são da tabela antiga: oferta nova não entra nesses seletores. */
const PLAN_CODES: readonly string[] = ["FREE", "BASIC", "VIP", "ENTERPRISE"];
const isPlanCode = (code: string) => PLAN_CODES.includes(code);

const planPriceSchema = z.object({
  code: z.string(),
  monthlyPriceInCents: z.number(),
  isActive: z.boolean().optional(),
});

/**
 * Planos ativos com o preço, para o botão do Pix mostrar o valor antes de gerar.
 * Plano sem preço na resposta derruba a leitura de propósito: sem preço, sem botão.
 */
export async function listActivePlanPrices(): Promise<ActivePlanPrice[]> {
  const res = await plansApi.get("");
  const plans = z.array(planPriceSchema).parse(res.data?.data);
  const active: ActivePlanPrice[] = [];
  for (const plan of plans) {
    if (plan.isActive !== false && isPlanCode(plan.code)) {
      active.push({ code: plan.code, monthlyPriceInCents: plan.monthlyPriceInCents });
    }
  }
  return active;
}

// ─── Preço combinado e Pix da renovação (21/12/2026) ────────────────────────
// Contrato: docs_roadmap/2026-12-21-lote-dia/08-preco-combinado.md, seções 4.1 e 4.2.
//
// - `GET    /:storeId/plan-prices`            → `{ storeId, prices, openCharges }`
// - `PUT    /:storeId/plan-prices/:planCode`  { amountInCents, reason } → `{ price, changed, openCharges }`
// - `DELETE /:storeId/plan-prices/:planCode`  { reason }                → `{ price, changed, openCharges }`
// - `GET    /:storeId/renewal-charge`         → `{ preview, blocked, live, recent }`
// - `POST   /:storeId/renewal-charge`         {} ou { regenerate: true } → `{ charge, reused, replacedChargeId }`
//
// O valor cobrado é decidido SÓ pela API: o painel nunca manda valor no Pix.
// Campo a mais é ignorado; os valores em centavos são obrigatórios (sem valor,
// a leitura cai de propósito: dinheiro não aparece "chutado" na tela).
// 404 nas duas leituras = API anterior a esta entrega: devolve `null` e a tela
// esconde a seção, em vez de mostrar erro.

const nullableNumber = z
  .number()
  .nullable()
  .optional()
  .transform((v) => v ?? null);

const planPriceItemSchema = z.object({
  planCode: z.string(),
  planName: nullableText,
  isActive: z.boolean().optional().default(true),
  /** Mensalidade da tabela de planos (`shared.plans`). */
  catalogPriceInCents: z.number(),
  /** Preço combinado desta loja; `null` = sem preço combinado. */
  storePriceInCents: nullableNumber,
  /** O que a loja paga neste plano: o combinado, senão o da tabela. */
  chargedPriceInCents: z.number(),
  /** `STORE` = preço combinado; `CATALOG` = tabela. */
  source: z.string(),
  updatedAt: nullableText,
  updatedByAdminEmail: nullableText,
});

/** Pix em aberto da loja (troca ou renovação), com o valor de agora do plano dele. */
const openChargeSchema = z
  .object({
    id: z.string(),
    /** `UPGRADE` (troca de plano) ou `RENEWAL` (renovação). */
    kind: z.string(),
    planCode: z.string(),
    /** Valor gravado no Pix: é o que o QR cobra. */
    amountInCents: z.number(),
    /** Valor que a loja pagaria neste plano se o Pix fosse gerado agora. */
    currentPriceInCents: z.number(),
    priceChanged: z.boolean().optional(),
    expiresAt: z.string(),
    coversPeriodStart: nullableText,
    coversPeriodEnd: nullableText,
    /** `null` = gerado pela empresa (troca) ou pela rodada automática (renovação). */
    createdByAdminEmail: nullableText,
    displayStatus: nullableText,
  })
  .transform((charge) => ({
    ...charge,
    priceChanged: charge.priceChanged ?? charge.amountInCents !== charge.currentPriceInCents,
  }));

const planPricesSchema = z.object({
  storeId: z.string(),
  prices: z.array(planPriceItemSchema),
  openCharges: z.array(openChargeSchema).optional().default([]),
});

const planPriceChangeSchema = z.object({
  price: planPriceItemSchema,
  /** `false` = já era este valor (ou não havia preço para tirar): nada foi gravado. */
  changed: z.boolean(),
  /** Pix em aberto lidos na mesma transação da gravação. */
  openCharges: z.array(openChargeSchema).optional().default([]),
  /**
   * O cartão da loja neste plano, com o valor de quando foi cadastrado: ele não
   * acompanha o preço novo (seção 9.2). `ON` = ligado; `PENDING` = link esperando o
   * cadastro. API anterior não manda; formato estranho vira `null` (o preço já foi salvo).
   */
  card: z
    .object({
      status: z.enum(["ON", "PENDING"]),
      amountInCents: z.number(),
      fee: planCardFeeSchema,
    })
    .nullable()
    .optional()
    .catch(null),
});

export type StorePlanPrice = z.infer<typeof planPriceItemSchema>;
export type StoreOpenCharge = z.infer<typeof openChargeSchema>;
export type StorePlanPrices = z.infer<typeof planPricesSchema>;
export type PlanPriceChangeResult = z.infer<typeof planPriceChangeSchema>;
/** Cartão que cobra (ou vai cobrar) um plano, como a troca de preço devolve. */
export type PlanPriceCard = NonNullable<PlanPriceChangeResult["card"]>;

/** A rota ainda não existe na API (ou a loja não existe): a tela esconde a seção. */
function isNotFound(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.status === 404;
}

/** `null` = indisponível (404): a seção some. */
export async function getPlanPrices(storeId: string): Promise<StorePlanPrices | null> {
  try {
    const res = await subscriptionsApi.get(`/${encodeURIComponent(storeId)}/plan-prices`);
    return planPricesSchema.parse(res.data?.data);
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

/** Corpo só com `{ amountInCents, reason }` (a API recusa campo a mais); o plano vai na URL. */
export async function setPlanPrice(
  storeId: string,
  planCode: string,
  input: { amountInCents: number; reason: string },
): Promise<PlanPriceChangeResult> {
  const res = await subscriptionsApi.put(
    `/${encodeURIComponent(storeId)}/plan-prices/${encodeURIComponent(planCode)}`,
    { amountInCents: input.amountInCents, reason: input.reason },
  );
  return planPriceChangeSchema.parse(res.data?.data);
}

/** DELETE com corpo `{ reason }`, como o `DELETE …/fee-waiver`. */
export async function removePlanPrice(
  storeId: string,
  planCode: string,
  reason: string,
): Promise<PlanPriceChangeResult> {
  const res = await subscriptionsApi.delete(
    `/${encodeURIComponent(storeId)}/plan-prices/${encodeURIComponent(planCode)}`,
    { data: { reason } },
  );
  return planPriceChangeSchema.parse(res.data?.data);
}

/** O Pix da renovação como o painel recebe: o Pix de plano mais o ciclo que ele paga. */
const renewalChargeSchema = planChargeSchema.extend({
  kind: z.string().optional().default("RENEWAL"),
  coversPeriodStart: nullableText,
  coversPeriodEnd: nullableText,
  /** Primeiro dia pago, em Brasília (AAAA-MM-DD). */
  coversFromDate: nullableText,
  /** Último dia pago, em Brasília (AAAA-MM-DD). */
  coversUntilDate: nullableText,
  /** Valor da loja neste plano agora; `null` = API não mandou. */
  currentPriceInCents: nullableNumber,
  priceChanged: z.boolean().optional().default(false),
  /** Só em `live`: o Pix é de um ciclo (ou plano) que mudou e não vale mais para a renovação. */
  stale: z.boolean().optional().default(false),
});

const renewalPreviewSchema = z.object({
  planCode: z.string(),
  planName: nullableText,
  amountInCents: z.number(),
  catalogPriceInCents: z.number(),
  source: z.string(),
  coversPeriodStart: z.string(),
  coversPeriodEnd: z.string(),
  coversFromDate: z.string(),
  coversUntilDate: z.string(),
  expiresAt: z.string(),
});

const renewalViewSchema = z.object({
  /** O Pix que sairia agora; `null` quando bloqueado pelo plano ou pela assinatura. */
  preview: renewalPreviewSchema
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  /** Por que não dá para gerar (mesmo código e texto do POST). */
  blocked: z
    .object({ code: z.string(), message: z.string() })
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  /** O Pix da renovação em aberto da loja, em qualquer ciclo. */
  live: renewalChargeSchema
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  /** As 5 últimas renovações, a mais nova primeiro. */
  recent: z.array(renewalChargeSchema).optional().default([]),
});

const openRenewalSchema = z.object({
  charge: renewalChargeSchema,
  /** `true` = já havia o Pix deste ciclo em aberto (da rodada automática ou de antes): é o mesmo. */
  reused: z.boolean().optional().default(false),
  /** Com `regenerate`: o Pix antigo que foi cancelado. */
  replacedChargeId: nullableText,
});

export type AdminRenewalCharge = z.infer<typeof renewalChargeSchema>;
export type RenewalPreview = z.infer<typeof renewalPreviewSchema>;
export type AdminRenewalView = z.infer<typeof renewalViewSchema>;
export type OpenRenewalChargeResult = z.infer<typeof openRenewalSchema>;

/** `null` = indisponível (404): o bloco some. */
export async function getRenewalCharge(storeId: string): Promise<AdminRenewalView | null> {
  try {
    const res = await subscriptionsApi.get(`/${encodeURIComponent(storeId)}/renewal-charge`);
    return renewalViewSchema.parse(res.data?.data);
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

/**
 * Gera o Pix do PRÓXIMO ciclo do plano atual. Sem valor no corpo: a API resolve
 * (preço combinado, senão tabela). `regenerate` cancela o Pix em aberto na Woovi
 * e gera outro.
 */
export async function openRenewalCharge(
  storeId: string,
  options: {
    regenerate?: boolean;
    /** O valor que o operador confirmou: se mudou, a API recusa em vez de cobrar outro. */
    expectedAmountInCents?: number;
  } = {},
): Promise<OpenRenewalChargeResult> {
  const res = await subscriptionsApi.post(
    `/${encodeURIComponent(storeId)}/renewal-charge`,
    {
      ...(options.regenerate ? { regenerate: true } : {}),
      ...(options.expectedAmountInCents !== undefined
        ? { expectedAmountInCents: options.expectedAmountInCents }
        : {}),
    },
  );
  return openRenewalSchema.parse(res.data?.data);
}

// ─── Cobrança em PDF e nota fiscal do Pix da renovação ──────────────────────

const renewalNoteSchema = z.object({
  status: z.enum(["PENDING", "ISSUED", "FAILED"]),
  number: nullableText,
  pdfUrl: nullableText,
  failureReason: nullableText,
});

const renewalDocumentsSchema = z.object({
  /** Chave da API. `false` = o painel gera só o Pix. */
  enabled: z.boolean(),
  emailTo: nullableText,
  /** O Pix em aberto a que `nfse` se refere. */
  chargeId: nullableText,
  nfse: renewalNoteSchema.nullable(),
});

const sendRenewalDocumentsSchema = z.object({
  email: z.object({ sent: z.boolean(), to: nullableText, error: nullableText }),
  nfse: renewalNoteSchema.nullable(),
  nfseOutcome: z.string(),
});

export type RenewalNote = z.infer<typeof renewalNoteSchema>;
export type RenewalDocuments = z.infer<typeof renewalDocumentsSchema>;
export type SendRenewalDocumentsResult = z.infer<typeof sendRenewalDocumentsSchema>;

/** `null` = API sem a rota (404): nada de documentos na tela. */
export async function getRenewalDocuments(storeId: string): Promise<RenewalDocuments | null> {
  try {
    const res = await subscriptionsApi.get(
      `/${encodeURIComponent(storeId)}/renewal-charge/documents`,
    );
    return renewalDocumentsSchema.parse(res.data?.data);
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

/** Manda a cobrança em PDF à empresa e emite a nota fiscal ANTES do pagamento. */
export async function sendRenewalDocuments(
  storeId: string,
  chargeId: string,
): Promise<SendRenewalDocumentsResult> {
  const res = await subscriptionsApi.post(
    `/${encodeURIComponent(storeId)}/renewal-charge/documents`,
    { chargeId },
  );
  return sendRenewalDocumentsSchema.parse(res.data?.data);
}

// ─── Semana sem taxa (lote) ─────────────────────────────────────────────────

export interface FeeWaiverGrantRow {
  storeId: string;
  storeName: string;
  status: "GRANTED" | "CHANGED" | "UNCHANGED";
  previousUntilDate: string | null;
  /** O plano da loja já não cobra taxa: a isenção não muda nada hoje. */
  planFeeAlreadyZero: boolean;
}

export interface FeeWaiverGrantResult {
  untilDate: string;
  results: FeeWaiverGrantRow[];
  summary: { granted: number; changed: number; unchanged: number };
  warnings: Array<{ code: string; message: string; organizationId: string }>;
}

export interface FeeWaiverRevokeResult {
  results: Array<{
    storeId: string;
    storeName: string;
    status: "REVOKED" | "NOT_ACTIVE";
    previousUntilDate: string | null;
  }>;
  summary: { revoked: number; notActive: number };
}

/** Sempre `untilDate` absoluto (AAAA-MM-DD): o que o admin viu na tela é o que grava. */
export async function grantFeeWaiverBatch(input: {
  storeIds: string[];
  untilDate: string;
  note: string;
}): Promise<FeeWaiverGrantResult> {
  const res = await subscriptionsApi.post("/fee-waivers/batch", input);
  return res.data.data;
}

export async function revokeFeeWaiverBatch(input: {
  storeIds: string[];
  note: string;
}): Promise<FeeWaiverRevokeResult> {
  const res = await subscriptionsApi.delete("/fee-waivers/batch", { data: input });
  return res.data.data;
}

/**
 * Como a loja aparece no painel: o nome fantasia na frente (é o nome que as
 * outras telas usam) e, quando o nome da loja é outro, ele como linha de baixo —
 * para quem conhece a empresa pela razão social achar também.
 */
export function storeDisplayName(row: { name: string; tradeName?: string | null }): {
  primary: string;
  secondary: string | null;
} {
  const trade = row.tradeName?.trim();
  const store = row.name?.trim() ?? "";
  if (!trade) return { primary: store || "Sem nome", secondary: null };
  const same = trade.localeCompare(store, "pt-BR", { sensitivity: "base" }) === 0;
  return { primary: trade, secondary: same || !store ? null : store };
}
