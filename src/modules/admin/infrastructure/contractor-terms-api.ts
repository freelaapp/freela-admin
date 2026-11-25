import { z } from "zod";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import { apiErrorOf } from "./api-error";

/**
 * Aceite dos termos pela empresa (risco trabalhista F4, 6.2; A8). Só com
 * `CONTRACTOR_TERMS_ACCEPTANCE_ENABLED` na API.
 *
 * - O `termsAcceptance` vem em CADA item de `GET /v1/bars-restaurants/admin/contractors` (o Admin não
 *   tem detalhe de empresa; ruling E5/T26). Chave desligada ou sem versão em vigor: o campo não vem.
 * - `GET /v1/admins/contractor-terms/summary` (`COMPANIES`): o resumo com a conta e a fonte. Chave
 *   desligada: 404 `FEATURE_DISABLED`; versão ilegível: 503 `TERMS_STATUS_UNAVAILABLE`. Nos dois, e
 *   sem versão publicada, a tela não mostra o resumo.
 */
const adminsApi = createAuthedClient("/v1/admins");

/** Como a API manda em cada empresa da lista (`TermsAcceptanceAdminView`). */
export type TermsAcceptanceAdminView =
  | {
      versionCode: string;
      accepted: true;
      byName: string;
      at: string;
      channel: string | null;
      ip: string | null;
      scope: string;
      source?: string;
    }
  | { versionCode: string; accepted: false };

const summarySchema = z
  .object({
    version: z
      .object({
        code: z.string(),
        publishedAt: z.string().nullable().optional(),
        legalReviewPending: z.boolean().optional().default(false),
      })
      .passthrough()
      .nullable()
      .optional()
      .transform((v) => v ?? null),
    activeStores: z.number(),
    accepted: z.number(),
    notAccepted: z.number().optional(),
    source: z.string().optional().default("aceites gravados"),
    calc: z.string().nullable().optional().transform((v) => v ?? null),
    at: z.string(),
  })
  .passthrough();

export type ContractorTermsSummary = z.output<typeof summarySchema>;

/** `null` = não mostrar (chave desligada, versão indisponível ou sem versão publicada). */
export async function getContractorTermsSummary(): Promise<ContractorTermsSummary | null> {
  try {
    const res = await adminsApi.get("/contractor-terms/summary");
    const parsed = summarySchema.parse(res.data?.data);
    return parsed.version ? parsed : null;
  } catch (err) {
    const e = apiErrorOf(err);
    if (e.code === "FEATURE_DISABLED" || e.code === "TERMS_STATUS_UNAVAILABLE") return null;
    throw err;
  }
}
