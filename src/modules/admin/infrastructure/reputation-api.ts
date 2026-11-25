import { z } from "zod";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * Reputação de um freelancer (`GET /v1/providers/:providerGlobalId/reputation`, a mesma rota pública do
 * site). Risco trabalhista F4 (ajuste 4, A2): com `REPUTATION_FAULT_ONLY_ENABLED`, a resposta ganha
 * `faultOnly: true` e `minNoticeHours` (o número em vigor). Desligada, os dois campos não vêm.
 */
const v1Api = createAuthedClient("/v1");

const reputationSchema = z
  .object({
    providerGlobalId: z.string().optional(),
    reputationScore: z.number().nullable().optional(),
    faultOnly: z.boolean().optional().default(false),
    minNoticeHours: z.number().nullable().optional().transform((v) => v ?? null),
  })
  .passthrough();

export type ProviderReputation = z.output<typeof reputationSchema>;

export async function getProviderReputation(providerGlobalId: string): Promise<ProviderReputation> {
  const res = await v1Api.get(`/providers/${encodeURIComponent(providerGlobalId)}/reputation`);
  return reputationSchema.parse(res.data?.data ?? {});
}
