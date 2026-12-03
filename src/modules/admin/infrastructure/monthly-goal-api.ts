import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * Meta do mês do freelancer (API ADR-034): a cada bloco de serviços bem avaliados no mesmo mês
 * (padrão 10, nota 4 ou 5 da empresa), um pedido de bônus (padrão R$ 100). Rotas sob `/v1/admins`
 * (como Indicações), permissão `REFERRALS`:
 * - `GET /monthly-goal/requests?month&status&page&pageSize`: a fila, com os totais por situação;
 * - `PATCH /monthly-goal/requests/:id/approve`: aprova e PAGA na hora (a API reconta antes);
 * - `PATCH /monthly-goal/requests/:id/refuse { reason }`: recusa com motivo (final).
 * Dinheiro sempre em centavos.
 */
const adminsRootApi = createAuthedClient("/v1/admins");

export type MonthlyGoalStatus = "PENDING" | "APPROVED" | "PAID" | "REFUSED" | "FAILED";

export const MONTHLY_GOAL_STATUSES: readonly MonthlyGoalStatus[] = [
  "PENDING",
  "APPROVED",
  "PAID",
  "FAILED",
  "REFUSED",
];

export interface MonthlyGoalAdminRef {
  id: string;
  name: string | null;
}

export interface MonthlyGoalRequestItem {
  id: string;
  /** Mês do serviço, `AAAA-MM` (horário de Brasília). */
  competenceMonth: string;
  blockNumber: number;
  blockSize: number;
  amountInCents: number;
  status: MonthlyGoalStatus;
  attempts: number;
  countedServicesAtCreation: number;
  createdAt: string;
  approvedAt: string | null;
  approvedBy: MonthlyGoalAdminRef | null;
  paidAt: string | null;
  paymentProof: string | null;
  failedAt: string | null;
  failureReason: string | null;
  /** A Woovi não respondeu direito: conferir lá antes de qualquer coisa. */
  creditUnknownAt: string | null;
  refusedAt: string | null;
  refusedBy: MonthlyGoalAdminRef | null;
  refuseReason: string | null;
  pixKeyMasked: string | null;
  freelancer: { userId: string; name: string | null; phone: string | null; email: string | null };
  /** A contagem de AGORA (nota trocada ou estorno podem derrubar o bloco). */
  current: {
    countedServices: number;
    stillEarned: boolean;
    distinctCompanies: number;
    topCompanyServices: number;
  };
}

export interface MonthlyGoalTotals {
  count: number;
  amountInCents: number;
}

export interface MonthlyGoalRequestList {
  /** A chave `MONTHLY_GOAL_BONUS_ENABLED` da API. Desligada, aprovar dá 403. */
  enabled: boolean;
  total: number;
  page: number;
  pageSize: number;
  totals: Record<MonthlyGoalStatus, MonthlyGoalTotals>;
  items: MonthlyGoalRequestItem[];
}

export interface MonthlyGoalRequestFilter {
  month?: string;
  status?: MonthlyGoalStatus;
  page?: number;
  pageSize?: number;
}

export type MonthlyGoalApproveOutcome = "PAID" | "FAILED" | "CREDIT_UNKNOWN";

export async function listMonthlyGoalRequests(
  filter: MonthlyGoalRequestFilter,
): Promise<MonthlyGoalRequestList> {
  const params = Object.fromEntries(
    Object.entries(filter).filter(([, value]) => value !== undefined && value !== ""),
  );
  const res = await adminsRootApi.get("/monthly-goal/requests", { params });
  return res.data.data;
}

export async function approveMonthlyGoalRequest(
  id: string,
): Promise<{ outcome: MonthlyGoalApproveOutcome; item: MonthlyGoalRequestItem }> {
  const res = await adminsRootApi.patch(`/monthly-goal/requests/${encodeURIComponent(id)}/approve`);
  return res.data.data;
}

export async function refuseMonthlyGoalRequest(
  id: string,
  reason: string,
): Promise<MonthlyGoalRequestItem> {
  const res = await adminsRootApi.patch(`/monthly-goal/requests/${encodeURIComponent(id)}/refuse`, {
    reason,
  });
  return res.data.data;
}
