import { z } from "zod";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * Central de casos, leitura da lista: `GET /v1/bars-restaurants/admin/cases` e `/cases/counts`.
 * Com `CASES_MODE` diferente de `ON` (ou com a API de antes) as duas respondem 404.
 *
 * Validado com Zod na fronteira. Campo que não muda dinheiro e falta vira `null`. Um item da lista
 * que não passa não some calado: é contado em `unreadable`, e a tela diz quantos são.
 */
const casesApi = createAuthedClient("/v1/bars-restaurants/admin");

export const CASE_PAGE_SIZE = 50;

const groupSchema = z.enum(["STAFFING", "PRESENCE", "PENALTY", "MONEY", "CONVERSATION"]);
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
  state: z.enum(["OK", "STALE", "OFF"]),
  lastOkAt: z.string().nullable(),
  label: z.string().nullable(),
});

const listSchema = z.object({
  items: z.array(z.unknown()),
  meta: z.object({
    nextCursor: z.string().nullable(),
    limit: z.number(),
    total: z.number(),
    readAt: z.string(),
  }),
  sources: z.array(sourceSchema).catch([]),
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
  byGroup: z.object({
    STAFFING: z.number(),
    PRESENCE: z.number(),
    PENALTY: z.number(),
    MONEY: z.number(),
    CONVERSATION: z.number(),
  }),
  newSince: z.number().nullable().catch(null),
  closedTodayBySystem: z.number().nullable().catch(null),
  calculatedAt: z.string(),
  howItCounts: z.string(),
});

export type CaseGroup = z.infer<typeof groupSchema>;
export type CaseTab = z.infer<typeof tabSchema>;
export type CaseBand = z.infer<typeof bandSchema>;
export type CaseListItem = z.infer<typeof itemSchema>;
export type CaseSourceHealth = z.infer<typeof sourceSchema>;
export type CaseCounts = z.infer<typeof countsSchema>;

export interface CaseFilters {
  tab: CaseTab;
  group: CaseGroup | null;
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
  query: { since?: string | null; group?: CaseGroup | null } = {},
  signal?: AbortSignal,
): Promise<CaseCounts> {
  const params = Object.fromEntries(Object.entries(query).filter(([, value]) => !!value));
  const res = await casesApi.get("/cases/counts", { params, signal });
  return countsSchema.parse(res.data?.data);
}
