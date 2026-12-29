import { z } from "zod";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * Contador do menu (Central de casos, fatia 1): `GET /v1/bars-restaurants/admin/cases/pending-counts`.
 * Cada grupo vem `null` sem permissão, com a fonte com erro ou desligada: `null` não é zero. Grupo
 * ausente ou fora do formato também vira `null`, para o menu nunca mostrar número inventado. O
 * `label` vem pronto da API e diz o que o número é e de onde saiu.
 */
const adminApi = createAuthedClient("/v1/bars-restaurants/admin");

const count = z.object({ count: z.number().int().nonnegative(), label: z.string() });
const group = count.nullable().catch(null);
const finance = count
  .extend({
    withdrawals: z.number().int().nonnegative(),
    refusedNotes: z.number().int().nonnegative(),
  })
  .nullable()
  .catch(null);

const schema = z.object({
  supportQueue: group,
  attendance: group,
  occurrences: group,
  suspensions: group,
  companyContests: group,
  supportRequests: group,
  finance,
});

export type PendingCounts = z.infer<typeof schema>;

export async function getPendingCounts(): Promise<PendingCounts> {
  const res = await adminApi.get("/cases/pending-counts");
  return schema.parse(res.data?.data);
}
