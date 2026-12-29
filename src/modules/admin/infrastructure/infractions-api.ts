import { z } from "zod";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * Punições contestadas: `GET /v1/admins/infractions?status=CONTESTED` e
 * `POST /v1/admins/infractions/:id/resolve` (área Freelancers). `vacancy`, `inOccurrenceQueue` e
 * `meta` são novos (fatia 1a): com a API de antes ficam ausentes ou nulos, e a tela não deduz.
 */
const adminsApi = createAuthedClient("/v1/admins");

/** O teto da rota. */
export const CONTESTED_LIMIT = 100;

const text = z.string().nullable().catch(null);

const rowSchema = z.object({
  id: z.string(),
  description: text,
  pointsLost: z.number(),
  /** Só com a reputação por falta ligada: os pontos que valem hoje. */
  effectivePoints: z.number().optional().catch(undefined),
  contestedAt: text,
  justification: text,
  vacancy: z
    .object({ title: text, companyName: text, startsAt: text })
    .nullable()
    .optional()
    .catch(undefined),
  inOccurrenceQueue: z.boolean().nullable().catch(null),
  providerGlobal: z
    .object({
      user: z
        .object({
          email: text,
          phone: text,
          profile: z.object({ name: text, phone: text }).nullable().catch(null),
        })
        .nullable()
        .catch(null),
    })
    .nullable()
    .catch(null),
});

export interface ContestedInfraction {
  id: string;
  description: string | null;
  points: number;
  contestedAt: string | null;
  justification: string | null;
  /** `null` = não há vaga de Empresas; ausente = a API não disse. */
  vacancy?: { title: string | null; companyName: string | null; startsAt: string | null } | null;
  /** Verdadeiro = a decisão completa é na página da ocorrência. Nulo = a API não disse. */
  inOccurrenceQueue: boolean | null;
  name: string | null;
  email: string | null;
  phone: string | null;
}

export interface ContestedList {
  items: ContestedInfraction[];
  total: number | null;
  /** Responder avisa o freelancer? Depende da chave da escada de punições, na API. */
  notifiesProvider: boolean | null;
  /** Linhas fora do formato: a tela diz quantas, em vez de sumir com elas. */
  unreadable: number;
}

export async function listContestedInfractions(): Promise<ContestedList> {
  const res = await adminsApi.get("/infractions", {
    params: { status: "CONTESTED", limit: CONTESTED_LIMIT },
  });
  const rows = z.array(z.unknown()).parse(res.data?.data);
  const items: ContestedInfraction[] = [];
  for (const raw of rows) {
    const parsed = rowSchema.safeParse(raw);
    if (!parsed.success) continue;
    const { pointsLost, effectivePoints, providerGlobal, ...row } = parsed.data;
    const user = providerGlobal?.user;
    items.push({
      ...row,
      points: effectivePoints ?? pointsLost,
      name: user?.profile?.name ?? null,
      email: user?.email ?? null,
      phone: user?.profile?.phone ?? user?.phone ?? null,
    });
  }
  const meta = res.data?.meta;
  return {
    items,
    total: typeof meta?.total === "number" ? meta.total : null,
    notifiesProvider: typeof meta?.notifiesProvider === "boolean" ? meta.notifiesProvider : null,
    unreadable: rows.length - items.length,
  };
}

export type InfractionDecision = "RESOLVED" | "ANNULLED";

/**
 * ⚠️ A rota não recusa a segunda resposta: devolve a punição como está. Quem chama compara o
 * `status` com o que pediu.
 */
export async function resolveInfraction(
  id: string,
  body: { decision: InfractionDecision; note: string },
): Promise<{ status: string | null }> {
  const res = await adminsApi.post(`/infractions/${encodeURIComponent(id)}/resolve`, body);
  const status = res.data?.data?.status;
  return { status: typeof status === "string" ? status : null };
}
