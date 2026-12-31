import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import { apiErrorOf } from "./api-error";
import type { AdminArrivalSignal } from "./arrival-signal.types";

/**
 * Bloco operacional das vagas de Empresa (lote da reunião de 30/11/2026; API
 * `admin-vacancy-ops.reader.ts`, chave `ADMIN_VACANCY_OPS_ENABLED`).
 *
 * As três listas de vagas do Admin ganham o campo `ops` e existe a rota
 * `GET /admin/vacancies/:id/operations`. Com a chave desligada na API o campo
 * não vem e a rota responde 404 `FEATURE_DISABLED`: o Admin fica como era.
 *
 * Três estados do `ops` numa linha:
 * - ausente: chave desligada, lista do consultor ou leitura que falhou na API;
 * - `null`: vaga que começou há mais de 30 dias (a lista traz o histórico inteiro);
 * - objeto: os fatos da vaga.
 *
 * Dinheiro (D13 do plano): o pagamento ao freelancer vem SÓ com o status do
 * último repasse, nunca valor.
 */

const adminApi = createAuthedClient("/v1/bars-restaurants/admin");

/** Sub-estado da presença (R7). A API manda os textos prontos (`label`, `shortLabel`). */
export type PresenceStage =
  | "SCHEDULED"
  | "AWAITING_START"
  | "NOT_ARRIVED_REPORTED"
  | "STARTED"
  | "SHIFT_ENDED_AWAITING_CONTRACTOR"
  | "IN_SUPPORT_REVIEW"
  | "NO_SHOW_CONFIRMED"
  | "ATTENDED";

/** Quem iniciou o serviço. `SYSTEM_GEO` = início automático pela localização. */
export type StartedBy = "PROVIDER" | "CONTRACTOR" | "SYSTEM_GEO" | "UNKNOWN";

export interface PresenceView {
  stage: PresenceStage;
  /** Texto completo do time ("Iniciado pelo freelancer, 18h02"). */
  label: string;
  /** Selo curto ("Em andamento", "Falta confirmada"). */
  shortLabel: string;
  startedBy: StartedBy | null;
  /** ISO (UTC) do início; `null` = não iniciado. */
  startedAt: string | null;
  /** ISO do fim efetivo do turno, só depois que ele passou. */
  shiftEndedAt: string | null;
  /** Vaga congelada: o pagamento está parado até alguém dizer se a pessoa foi. Ausente = não está. */
  paymentUnderReview?: true;
}

export interface VacancyOpsSupportCase {
  id: string;
  reason: string;
  status: "OPEN" | "IN_PROGRESS";
  openedAt: string;
  /** Prazo do freelancer vencido (o caso subiu na Fila). */
  escalatedAt: string | null;
}

export interface VacancyOps {
  presence: PresenceView | null;
  /** "Chegou?" aos +15; `null` = a empresa não foi perguntada e não houve início automático. */
  arrivalCheck: {
    askedAt: string | null;
    answer: "ARRIVED" | "NOT_ARRIVED" | null;
    answeredAt: string | null;
    /** `STARTED`, `CALLED` (suplente chamado), `NO_RESERVE` ou nulo. */
    outcome: string | null;
    autoStartedAt: string | null;
    autoStartUndoneAt: string | null;
  } | null;
  /** Fluxo de presença do fim do turno ("Compareceu?"); `null` = sem fluxo. */
  attendance: {
    status: string;
    autoReleaseStage: string | null;
    contractorDecision: boolean | null;
    providerDecision: boolean | null;
    adminOutcome: string | null;
    openedAt: string;
  } | null;
  /** Casos abertos na Fila do suporte, do mais antigo ao mais novo. */
  openSupportCases: VacancyOpsSupportCase[];
  openContestation: boolean;
  /**
   * Último repasse da vaga: só os status (sem valor, D13). `withdrawalStatus` é o saque do
   * crédito para a conta do freelancer (`repasses.withdrawal_status`): o repasse pode ficar
   * `COMPLETED` com o saque `FAILED` (caso de 17/10). Ausente = API de antes do residual ADM-3
   * (`6c88f199`); `null` = saque ainda não pedido; `PAID_MANUALLY` = falhou, mas foi pago à mão
   * com a marca antiga (não é falha, como na fila do "Reenviar saque").
   */
  payout: {
    status: string;
    withdrawalStatus?: "PENDING" | "COMPLETED" | "FAILED" | "PAID_MANUALLY" | (string & {}) | null;
    /**
     * Só com o saque `FAILED`: QUANDO O SAQUE FOI PEDIDO (a API não tem a hora da falha). O motivo
     * não vem (pode trazer a chave Pix); fica na fila do "Reenviar saque" (Financeiro).
     */
    withdrawalFailure?: { requestedAt: string | null } | null;
  } | null;
  /** Avaliações das duas partes; `null` = sem serviço. */
  feedback: { contractor: boolean; provider: boolean } | null;
  /** Só candidaturas PENDENTES (o `candidacyCount` conta todas). */
  pendingCandidacyCount: number;
  /** Quando o titular de agora confirmou; `null` = não confirmou ou sem titular. */
  providerConfirmedAt: string | null;
}

export interface VacancyOperations extends VacancyOps {
  vacancyId: string;
  jobId: string | null;
  shift: { startTime: string; endTime: string; tzShiftMinutes?: number; relation: "BEFORE" | "DURING" | "AFTER" };
  principal: {
    candidacyId: string;
    providerId: string;
    userId: string;
    name: string | null;
    phone: string | null;
    confirmedAt: string | null;
    prestart: { status: string; answeredAt: string | null } | null;
  } | null;
  contractor: { name: string | null; contactPhone: string | null };
  arrivalSignal: AdminArrivalSignal | null;
  start: {
    startedAt: string | null;
    startedBy: StartedBy | null;
    /** `INSIDE`, `OUTSIDE`, `NO_LOCATION`… (o status do local no "Iniciar"). */
    locationStatus: string | null;
    distanceMeters: number | null;
    autoStart: {
      at: string;
      distanceMeters: number | null;
      undoneAt: string | null;
      undoneByUserId: string | null;
    } | null;
  } | null;
  attendanceDetail: { contractorReason: string | null; canResolve: boolean } | null;
  /** Suplentes em espera (`HELD`) ou chamados (`OFFERED`), pela posição. */
  reserves: Array<{ position: number; candidacyId: string; name: string | null; status: string }>;
}

/** A linha carrega o bloco operacional (objeto)? `null` e ausente = regras de hoje. */
export function hasOps<T extends { ops?: VacancyOps | null }>(
  v: T | null | undefined,
): v is T & { ops: VacancyOps } {
  return !!v && v.ops !== undefined && v.ops !== null;
}

/**
 * Detalhe operacional da vaga. `null` = a chave da API está desligada (404
 * `FEATURE_DISABLED`); outros erros sobem para a tela mostrar "Tentar de novo".
 */
export async function getVacancyOperations(
  vacancyId: string,
  signal?: AbortSignal,
): Promise<VacancyOperations | null> {
  try {
    const res = await adminApi.get<{ data: VacancyOperations }>(
      `/vacancies/${encodeURIComponent(vacancyId)}/operations`,
      { signal },
    );
    return res.data.data;
  } catch (error) {
    const e = apiErrorOf(error);
    if (e.status === 404 && e.code === "FEATURE_DISABLED") return null;
    throw error;
  }
}

/**
 * O que veio depois do "Não chegou" (API `NotArrivedConsequence`): o suplente chamado (ou à espera
 * do OK da empresa, `approvalRequestId`) ou a vaga sem suplente (caso na Fila do suporte).
 */
export type NotArrivedConsequence =
  | {
      kind: "CALLED";
      reserveFirstName: string | null;
      position: number | null;
      expiresAt: string | null;
      /** Fluxo da vaga: o segundo suplente chamado junto. Só vem com dois. */
      alsoOfferedTo?: Array<{ name: string | null; position: number; expiresAt: string }>;
      approvalRequestId?: string;
    }
  | { kind: "NO_RESERVE"; supportNewsBy: string | null; canCallAnother: boolean };

/**
 * Resposta do desfazer (API `NotHereResponse`):
 * - `UNDONE_NOT_ARRIVED`: o início foi desfeito e o "Não chegou" de hoje foi gravado; `consequence`
 *   `null` = o suplente ou o caso saem no próximo minuto (cron);
 * - `ALREADY_REPORTED`: alguém já tinha avisado (`reportedAt` = a hora do aviso anterior);
 * - `JOB_STARTED`: o freelancer tocou "Iniciar" no meio (a falta sai sozinha).
 */
export interface UndoAutoStartResult {
  outcome: "UNDONE_NOT_ARRIVED" | "ALREADY_REPORTED" | "JOB_STARTED";
  consequence: NotArrivedConsequence | null;
  reportedAt: string | null;
}

/**
 * Residual API-6 (lote da reunião de 30/11): o suporte desfaz o início automático pela localização
 * (`POST /v1/bars-restaurants/admin/vacancies/:id/auto-start/undo`, permissão JOBS, API
 * `fbd1c873`). O mesmo caminho do "Não está aqui" da empresa: o serviço volta a agendado e segue o
 * "Não chegou". Erros: 404 `FEATURE_DISABLED` (sem `AUTO_CHECKIN_GEO_ENABLED`) ou sem código (API de
 * antes, sem a rota); 409 `NOT_HERE_*` (a vaga mudou); 422 `NOT_HERE_SHIFT_ENDED`.
 */
export async function undoAutoStart(vacancyId: string): Promise<UndoAutoStartResult> {
  const res = await adminApi.post<{ data: UndoAutoStartResult }>(
    `/vacancies/${encodeURIComponent(vacancyId)}/auto-start/undo`,
  );
  return res.data.data;
}
