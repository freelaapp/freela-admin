import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * Janela VIP das vagas das lojas Premium (entrega 8).
 * - Parâmetros: `GET/PUT /v1/admin/vip-groups/priority-config`.
 * - Por vaga: `GET /v1/bars-restaurants/admin/vacancies/:id/vip-window` e
 *   `POST .../vip-release` ("Liberar para todos agora", idempotente).
 */
const groupsApi = createAuthedClient("/v1/admin/vip-groups");
const barsApi = createAuthedClient("/v1/bars-restaurants/admin");

export interface VipPriorityConfig {
  /** Minutos em que a vaga fica só no grupo VIP. */
  priorityWindowMinutes: number;
  /** A vaga sai para todos, no máximo, tantos minutos antes do início. */
  releaseBeforeStartMinutes: number;
  persisted: boolean;
  updatedAt: string | null;
  /** `false` = chave VIP_PRIORITY_ENABLED desligada na API. */
  enabled: boolean;
}

export interface VipWindowView {
  enabled: boolean;
  status: string;
  vipOnly: boolean;
  vipUntil: string | null;
  releasedAt: string | null;
  /** WINDOW_END | BEFORE_START | ADMIN */
  releaseReason: string | null;
  releasedByName: string | null;
  canRelease: boolean;
}

export interface VipReleaseResult {
  ok: boolean;
  alreadyReleased: boolean;
  releasedAt: string | null;
  reason: string | null;
  releasedByAdminId?: string | null;
}

export async function getVipPriorityConfig(): Promise<VipPriorityConfig> {
  const res = await groupsApi.get("/priority-config");
  return res.data.data;
}

export async function putVipPriorityConfig(input: {
  priorityWindowMinutes: number;
  releaseBeforeStartMinutes: number;
}): Promise<VipPriorityConfig> {
  const res = await groupsApi.put("/priority-config", input);
  return res.data.data;
}

/** `null` quando a vaga não existe nessa rota (outro módulo ou API antiga). */
export async function getVacancyVipWindow(vacancyId: string): Promise<VipWindowView | null> {
  try {
    const res = await barsApi.get(`/vacancies/${encodeURIComponent(vacancyId)}/vip-window`);
    return res.data.data ?? null;
  } catch {
    return null;
  }
}

export async function releaseVacancyVipWindow(vacancyId: string): Promise<VipReleaseResult> {
  const res = await barsApi.post(`/vacancies/${encodeURIComponent(vacancyId)}/vip-release`, {});
  return res.data.data;
}
