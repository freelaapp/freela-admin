import { z } from "zod";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import { apiErrorOf } from "./api-error";

/**
 * Cancelamento pela empresa com menos de 3 horas (contrato v3; CONTRACTOR_SHORT_NOTICE_CANCEL_ENABLED
 * na API). Rotas de `/v1/bars-restaurants/admin`, permissão `JOBS`. Com a chave desligada a API
 * responde 404 `FEATURE_DISABLED`: a prévia vira `null` e o painel do acerto não aparece (o diálogo
 * de cancelar fica o de hoje).
 *
 * - `GET  vacancies/:id/cancellation-preview`: a prévia (a mesma conta da execução, nunca grava);
 * - `POST cancellation-settlements/:id/retry`: pagar de novo ao freelancer (motivo);
 * - `POST cancellation-settlements/:id/paid-externally`: pago por fora (motivo);
 * - `POST cancellation-settlements/:id/adjust`: ajustar, linha nova (motivo, valor em centavos, `requestId`).
 * O acerto da vaga vem no campo `cancellationSettlement` da lista de vagas canceladas.
 */
const adminApi = createAuthedClient("/v1/bars-restaurants/admin");

const nullableNumber = z
  .number()
  .nullable()
  .optional()
  .transform((v) => v ?? null);

export const cancellationPreviewSchema = z.object({
  tier: z.enum(["FREE", "SHORT_NOTICE"]),
  minNoticeHours: z.number(),
  startsAt: z.string(),
  freeUntil: z.string(),
  minutesToStart: z.number(),
  paid: z.boolean(),
  method: z.string().nullable().optional(),
  planCode: z.string().nullable().optional(),
  freelancerReceivesInCents: z.number(),
  refundToContractorInCents: z.number(),
  appRetainsInCents: z.number(),
  waivedInCents: nullableNumber,
  chargedOnInvoiceInCents: nullableNumber,
  breakdown: z
    .object({
      paymentInCents: z.number(),
      netInCents: z.number(),
      feeInCents: z.number(),
      paymentCostInCents: z.number(),
      insuranceInCents: z.number(),
    })
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  /** false = o serviço já começou: a regra das 3 horas não vale e o suporte escolhe o valor. */
  ruleApplies: z.boolean().optional().default(true),
  texts: z.object({ title: z.string(), body: z.string() }),
});
export type CancellationPreview = z.infer<typeof cancellationPreviewSchema>;

const adjustmentSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  reason: z.string().nullable().optional(),
  freelancerDeltaInCents: z.number(),
  payoutState: z.string(),
  payoutFailureReason: z.string().nullable().optional(),
  actions: z
    .object({ retry: z.boolean(), paidExternally: z.boolean() })
    .default({ retry: false, paidExternally: false }),
});

export const cancellationSettlementSchema = z.object({
  id: z.string(),
  tier: z.enum(["FREE", "SHORT_NOTICE"]),
  initiatorKind: z.enum(["CONTRACTOR", "ADMIN"]),
  cancelledAt: z.string(),
  noticeMinutes: z.number(),
  minNoticeHoursApplied: z.number(),
  reason: z.string().nullable().optional(),
  adminOverrideReason: z.string().nullable().optional(),
  planCode: z.string().nullable().optional(),
  paymentMethod: z.string().nullable().optional(),
  amounts: z.object({
    paymentInCents: z.number(),
    netInCents: z.number(),
    feeInCents: z.number(),
    paymentCostInCents: z.number(),
    insuranceInCents: z.number(),
    freelancerInCents: z.number(),
    appRetainedInCents: z.number(),
    refundInCents: z.number(),
    costsRetainedInCents: z.number(),
    platformTopUpInCents: z.number(),
    refundReturnedInCents: nullableNumber,
  }),
  calc: z.string(),
  paramsSnapshot: z.record(z.string(), z.unknown()).nullable().optional(),
  compensationIsRemuneration: z.boolean(),
  refundState: z.string(),
  refundFailureReason: z.string().nullable().optional(),
  payoutState: z.string(),
  payoutFailureReason: z.string().nullable().optional(),
  payoutAttempts: z.number(),
  payoutSentAt: z.string().nullable().optional(),
  adjustments: z.array(adjustmentSchema).default([]),
  freelancerTotalInCents: z.number(),
  actions: z.object({ retry: z.boolean(), paidExternally: z.boolean(), adjust: z.boolean() }),
});
export type CancellationSettlement = z.infer<typeof cancellationSettlementSchema>;

/** Valor aceito de `refundType` no cancelar: `RULE` = o da regra do contrato. */
export type CancelChoice = "RULE" | "FULL" | "PARTIAL_50" | "NONE";

/** Lê a linha do acerto que veio na lista de vagas canceladas; malformada = sem painel. */
export function parseCancellationSettlement(raw: unknown): CancellationSettlement | null {
  if (raw == null) return null;
  const parsed = cancellationSettlementSchema.safeParse(raw);
  if (!parsed.success) {
    console.warn("[cancelamento] acerto inválido descartado", parsed.error.issues);
    return null;
  }
  return parsed.data;
}

/** Prévia do cancelamento pela regra; `null` quando a chave da API está desligada (404). */
export async function getCancellationPreview(vacancyId: string): Promise<CancellationPreview | null> {
  try {
    const res = await adminApi.get(
      `/vacancies/${encodeURIComponent(vacancyId)}/cancellation-preview`,
    );
    return cancellationPreviewSchema.parse(res.data?.data);
  } catch (err) {
    const e = apiErrorOf(err);
    if (e.status === 404 && e.code === "FEATURE_DISABLED") return null;
    throw err;
  }
}

export async function retrySettlementPayout(settlementId: string, reason: string) {
  const res = await adminApi.post(
    `/cancellation-settlements/${encodeURIComponent(settlementId)}/retry`,
    { reason },
  );
  return res.data?.data as { outcome: string };
}

export async function markSettlementPaidExternally(settlementId: string, reason: string) {
  await adminApi.post(
    `/cancellation-settlements/${encodeURIComponent(settlementId)}/paid-externally`,
    { reason },
  );
}

export async function adjustSettlement(
  settlementId: string,
  body: { reason: string; freelancerDeltaInCents: number; requestId: string },
) {
  const res = await adminApi.post(
    `/cancellation-settlements/${encodeURIComponent(settlementId)}/adjust`,
    body,
  );
  return res.data?.data as { adjustmentId: string; alreadyDone: boolean; payoutOutcome: string | null };
}
