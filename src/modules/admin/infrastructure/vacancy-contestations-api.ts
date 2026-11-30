import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * B6, D1: contestações do serviço feitas pelas empresas (até 48 h depois do fim). Rotas de
 * `/v1/bars-restaurants/admin/contestations`, com a permissão de Vagas (`JOBS`).
 *
 * Com a chave da API desligada (`CONTRACTOR_CONTEST_WINDOW_ENABLED`), toda rota responde 404
 * `FEATURE_DISABLED`: a página diz que a contestação ainda não está ligada.
 * Contestar NÃO muda o pagamento do freelancer; o suporte só confere e fecha com uma nota.
 */
const adminApi = createAuthedClient("/v1/bars-restaurants/admin");

export type ContestationFilter = "open" | "closed" | "all";
export type ContestationStatus = "OPEN" | "IN_PROGRESS" | "CLOSED";

export interface ContestationVacancy {
  title: string | null;
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  companyName: string | null;
  contactName: string | null;
  contactPhone: string | null;
}

export interface ContestationItem {
  id: string;
  vacancyId: string;
  contractorUserId: string;
  reason: string;
  reasonLabel: string;
  note: string;
  status: ContestationStatus;
  serviceEndedAt: string;
  /** Prazo (em horas) que valia quando a empresa contestou. */
  windowHours: number;
  createdAt: string;
  assignedAdminId: string | null;
  assignedAt: string | null;
  closedAt: string | null;
  closeNote: string | null;
  vacancy: ContestationVacancy | null;
}

export async function listContestations(
  status: ContestationFilter,
): Promise<ContestationItem[]> {
  const res = await adminApi.get("/contestations", { params: { status } });
  return res.data.data;
}

export async function getContestation(id: string): Promise<ContestationItem> {
  const res = await adminApi.get(`/contestations/${id}`);
  return res.data.data;
}

export async function assumeContestation(id: string): Promise<ContestationItem> {
  const res = await adminApi.post(`/contestations/${id}/assume`);
  return res.data.data;
}

export async function closeContestation(
  id: string,
  note: string,
): Promise<ContestationItem> {
  const res = await adminApi.post(`/contestations/${id}/close`, { note });
  return res.data.data;
}
