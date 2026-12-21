import { z } from "zod";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import type { FixedJobTrialAdmin, FixedJobTrialSummary } from "../domain/fixed-job-trial";

const subscriptionsApi = createAuthedClient("/v1/admin/subscriptions");
/** Catálogo público (`/v1/plans`): só os planos ativos. */
const plansApi = createAuthedClient("/v1/plans");

// ─── Tipos ──────────────────────────────────────────────────────────────────

export type PlanCode = "FREE" | "BASIC" | "VIP" | "ENTERPRISE";
export type SubscriptionStatus = "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED";

export interface SubscriptionRow {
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
  | "NETWORK_UNIT_CREATED";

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

export interface SubscriptionDetail {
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
  search?: string;
  page?: number;
  pageSize?: number;
}

// ─── Funções ────────────────────────────────────────────────────────────────

export async function listSubscriptions(params: ListParams): Promise<SubscriptionListResult> {
  const res = await subscriptionsApi.get("", { params });
  return { rows: res.data.data, meta: res.data.meta };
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
  return res.data.data;
}

/**
 * Trocar direto e cortesia cancelam o Pix de troca de plano em aberto da loja
 * (API de 21/12/2026) e devolvem quantos foram. API anterior não manda o campo:
 * conta como zero. Nunca lança: a troca ou a cortesia já foi feita.
 */
export interface PlanPixCancelled {
  cancelledPendingCharges: number;
}

const cancelledPendingSchema = z.object({ cancelledPendingCharges: z.number() });

function cancelledPendingChargesOf(data: unknown): number {
  const parsed = cancelledPendingSchema.safeParse(data);
  return parsed.success ? parsed.data.cancelledPendingCharges : 0;
}

export async function assignPlan(storeId: string, planCode: PlanCode): Promise<PlanPixCancelled> {
  const res = await subscriptionsApi.patch(`/${storeId}`, { planCode, immediate: true });
  return { cancelledPendingCharges: cancelledPendingChargesOf(res.data?.data) };
}

export async function grantCourtesy(
  storeId: string,
  input: { planCode?: PlanCode; months: number; note?: string },
): Promise<PlanPixCancelled> {
  const res = await subscriptionsApi.post(`/${storeId}/courtesy`, input);
  return { cancelledPendingCharges: cancelledPendingChargesOf(res.data?.data) };
}

export async function revokeCourtesy(storeId: string, note?: string) {
  const res = await subscriptionsApi.delete(`/${storeId}/courtesy`, { data: { note } });
  return res.data.data;
}

export async function extendPeriod(storeId: string, input: { days: number; note?: string }) {
  const res = await subscriptionsApi.post(`/${storeId}/extend`, input);
  return res.data.data;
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

/** Plano ativo com a mensalidade da tabela de planos (`GET /v1/plans`). */
export interface ActivePlanPrice {
  code: PlanCode;
  monthlyPriceInCents: number;
}

const PLAN_CODES: readonly string[] = ["FREE", "BASIC", "VIP", "ENTERPRISE"];
const isPlanCode = (code: string): code is PlanCode => PLAN_CODES.includes(code);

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
