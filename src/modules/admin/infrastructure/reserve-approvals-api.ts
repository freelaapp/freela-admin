import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * "Aprovar em nome da empresa" (F2 do risco trabalhista, E6): o suplente que o sistema sugeriu só
 * entra com o OK da empresa; quando ela não responde, o suporte liga, registra quem autorizou e
 * aprova. Rotas de `/v1/bars-restaurants/admin`, com a permissão de Vagas (`JOBS`).
 *
 * Com `RESERVE_APPROVAL_REQUIRED_ENABLED` desligada na API, toda rota responde 404
 * `FEATURE_DISABLED`; esta tela só chama depois que a fila ou a vaga mostram um pedido.
 */
const adminApi = createAuthedClient("/v1/bars-restaurants/admin");

export type ReserveApprovalTrigger = "SUGGESTION" | "CALL_OPENED" | "OFFER_MISSED";
export type ReserveApprovalStatus =
  | "OPEN"
  | "EXPIRED"
  | "APPROVED"
  | "REJECTED"
  | "CANCELLED";
export type ReserveAuthorizerRole = "OWNER" | "STORE_MEMBER" | "MANAGER";
export type ReserveApprovalChannel = "CALL" | "WHATSAPP";

export interface ReserveApprovalRequest {
  requestId: string;
  version: number;
  status: ReserveApprovalStatus;
  trigger: ReserveApprovalTrigger;
  callReason: string | null;
  title: string;
  subject: { candidacyId: string; firstName: string } | null;
  suggested: {
    reserveId: string;
    candidacyId: string;
    name: string;
    firstName: string;
    profileImage: string | null;
    averageRating: number | null;
    completedServices: number | null;
    distanceInKm: number | null;
    workedHereCount: number | null;
    confirmedAvailable: boolean;
    position: number | null;
  };
  vacancy: { title: string; startTime: string; endTime: string };
  deadlineAt: string;
  expiredAt: string | null;
  createdAt: string;
  optionsCount: number | null;
  decision: {
    kind: string;
    byName: string | null;
    at: string;
    via: string | null;
    chosenFirstName: string | null;
    authorizedByName: string | null;
    authorizedChannel: string | null;
    closeReason: string | null;
  } | null;
  offer: { candidacyId: string; firstName: string; expiresAt: string } | null;
}

export interface ReserveApprovalAuthorizer {
  userId: string;
  name: string;
  role: ReserveAuthorizerRole;
}

export interface ReserveApprovalsView {
  requests: ReserveApprovalRequest[];
  policy: unknown;
  authorizers: ReserveApprovalAuthorizer[];
}

export interface ReserveApprovalOption {
  candidacyId: string;
  reserveId: string | null;
  name: string;
  firstName: string;
  profileImage: string | null;
  averageRating: number | null;
  completedServices: number | null;
  distanceInKm: number | null;
  workedHereCount: number | null;
  source: "RESERVE" | "QUEUE" | string;
  suggested: boolean;
}

export interface ReserveApprovalOptions {
  requestId: string;
  version: number;
  items: ReserveApprovalOption[];
}

export interface ApproveOnBehalfBody {
  version: number;
  /** "Escolher outra opção": uma das opções. Nulo = a sugerida. */
  candidacyId: string | null;
  /** Quem da empresa autorizou (um dos `authorizers`); nulo com "Outra pessoa". */
  authorizedByUserId: string | null;
  /** "Outra pessoa": só o nome (2 a 120 letras). */
  authorizedByName: string | null;
  channel: ReserveApprovalChannel;
  /** ISO 8601. */
  authorizedAt: string | null;
  /** O que a empresa disse (5 a 500 letras). */
  note: string;
}

export type ApproveOnBehalfResult = ReserveApprovalRequest & {
  next?: { requestId: string } | null;
  caseClosed?: boolean;
};

/** Campos ausentes (API sem a chave) viram listas vazias: a tela não quebra. */
export async function listReserveApprovals(
  vacancyId: string,
): Promise<ReserveApprovalsView> {
  const res = await adminApi.get(`/vacancies/${vacancyId}/reserve-approvals`);
  const data = res.data?.data ?? {};
  return {
    requests: Array.isArray(data.requests) ? data.requests : [],
    policy: data.policy ?? null,
    authorizers: Array.isArray(data.authorizers) ? data.authorizers : [],
  };
}

export async function reserveApprovalOptions(
  vacancyId: string,
  requestId: string,
): Promise<ReserveApprovalOptions> {
  const res = await adminApi.get(
    `/vacancies/${vacancyId}/reserve-approvals/${requestId}/options`,
  );
  const data = res.data?.data ?? {};
  return {
    requestId: data.requestId ?? requestId,
    version: data.version ?? 0,
    items: Array.isArray(data.items) ? data.items : [],
  };
}

export async function approveReserveRequest(
  vacancyId: string,
  requestId: string,
  body: ApproveOnBehalfBody,
): Promise<ApproveOnBehalfResult> {
  const res = await adminApi.post(
    `/vacancies/${vacancyId}/reserve-approvals/${requestId}/approve`,
    body,
  );
  return res.data.data;
}
