import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import type { QueuePageEnvelope } from "@/modules/shared/domain/server-list";

/**
 * B6, D3: a lista das contas paradas (quem seria anonimizado, por quê, última atividade).
 * `GET /v1/admin/inactive-accounts`. SÓ LEITURA: o Admin não aplica nada; a anonimização roda na
 * rotina diária da API, e só com `INACTIVE_ACCOUNT_ANONYMIZATION_MODE=APPLY`.
 * Com o modo `OFF` a API devolve `{ mode: "OFF", items: [] }`.
 */
const adminApi = createAuthedClient("/v1/admin");

export type InactiveAccountsMode = "OFF" | "REPORT" | "APPLY";
export type InactiveAccountsFilter = "open" | "blocked" | "anonymized" | "all";

export interface InactiveAccountItem {
  userId: string;
  /** REPORTED | NOTIFIED | ANONYMIZING | BLOCKED | ANONYMIZED */
  status: string;
  lastActivityAt: string;
  /** O parâmetro da regra (meses parada para entrar na lista, 12), NÃO o tempo real parado. */
  inactiveMonths: number;
  hasEmail: boolean;
  blockedReason: string | null;
  blockedLabel: string | null;
  firstFlaggedAt: string;
  notifiedAt: string | null;
  anonymizeAfter: string | null;
  anonymizedAt: string | null;
  /** Só enquanto a conta existe (anonimizada vem sem). */
  name: string | null;
  email: string | null;
}

export interface InactiveAccountsList {
  mode: InactiveAccountsMode;
  /** O modo aplicar foi pedido, mas está recusado (falta a guarda dos registros): a rotina só lista. */
  applyRefused?: "HIRING_RECORDS_OFF" | null;
  /** Total real de contas por situação. */
  totals?: Record<string, number>;
  items: InactiveAccountItem[];
}

/** Uma página (50 contas). Sem `page` na resposta, a API é a antiga e mandou até 500 de uma vez. */
export async function listInactiveAccounts(
  status: InactiveAccountsFilter,
  cursor?: string,
): Promise<InactiveAccountsList & QueuePageEnvelope> {
  const res = await adminApi.get("/inactive-accounts", {
    params: { status, ...(cursor ? { cursor } : { paged: true }) },
  });
  const { data, page, total } = res.data;
  return { ...data, ...(page ? { page, total } : {}) };
}
