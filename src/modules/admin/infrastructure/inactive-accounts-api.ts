import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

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
  /** Meses sem nenhum sinal de uso quando entrou na lista. */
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
  items: InactiveAccountItem[];
}

export async function listInactiveAccounts(
  status: InactiveAccountsFilter,
): Promise<InactiveAccountsList> {
  const res = await adminApi.get("/inactive-accounts", { params: { status } });
  return res.data.data;
}
