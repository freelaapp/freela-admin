import { z } from "zod";

import { adminListPageSchema, type AdminListPage } from "@/modules/shared/domain/server-list";
import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * Cliente do funil Freela VIP (rotas `/v1/vip/admin/...`). Toda resposta vem
 * envelopada em `{ data }`; erros em `{ error: { code, message } }`.
 * Espelha os DTOs/serviços do backend (`src/common/freela-vip`).
 */
const api = createAuthedClient("/v1/vip/admin");

export type VipStatus =
  | "PRE_SELECTED" | "INVITED" | "SELF_ENROLLED" | "FORM_STARTED" | "FORM_SUBMITTED"
  | "SCORED" | "WAITLIST" | "INTERVIEW_SCHEDULED" | "REFERENCES_OK" | "BACKGROUND_PENDING"
  | "BACKGROUND_OK" | "TEST_SERVICE" | "VIP_PROVISIONAL" | "VIP_ACTIVE" | "VIP_SUSPENDED"
  | "REJECTED" | "WITHDREW" | "ACCEPTED_STANDBY" | "NOT_APPROVED";

export type VipSource = "BASE" | "LINK";

/**
 * Conta de um critério da nota — espelha `VipScoreCriterion` do api
 * (`vip-score.ts`). `max` é aceito só por compatibilidade: o api manda
 * `weight` (o teto do critério), não `max`.
 */
export interface VipScoreCriterion {
  weight: number;
  fraction?: number | null;
  points: number;
  detail?: string | null;
  max?: number | null;
}

export interface VipCycle {
  id: string;
  targetContractorUserId: string;
  /** Todas as lojas-alvo do ciclo, principal primeiro (API ≥ 2026-11-29; ausente = só a principal). */
  contractorUserIds?: string[];
  targetOrganizationId: string | null;
  name: string;
  cities: string[];
  roles: string[];
  targetVacancies: number;
  invitesPerVacancy: number;
  radiusKm: number;
  backgroundJustification: string | null;
  startsAt: string | null;
  endsAt: string | null;
  linkOpen: boolean;
  enrollmentCap: number | null;
  /** Folga de convites em % (pré-seleção v2); nulo = padrão da configuração. */
  slackPercent?: number | null;
  /** Nota de corte do ciclo (0 a 5); nulo = a da configuração; 0 = sem corte. Ausente = API antiga. */
  minAverageRating?: number | null;
  active: boolean;
  createdByAdminId: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateVipCycleInput {
  /** Use `targetContractorUserIds` para 1+ lojas; este campo continua valendo para uma só. */
  targetContractorUserId?: string;
  /** 1 a 20 lojas; a primeira é a principal. */
  targetContractorUserIds?: string[];
  targetOrganizationId?: string;
  name: string;
  cities: string[];
  roles: string[];
  targetVacancies: number;
  invitesPerVacancy?: number;
  radiusKm?: number;
  backgroundJustification?: string;
  startsAt?: string;
  endsAt?: string;
  linkOpen?: boolean;
  enrollmentCap?: number;
  /** Folga de convites em % (0 a 300). Só vale com a pré-seleção v2 ligada. */
  /** Na edição, `null` limpa a folga (volta ao padrão da configuração). */
  slackPercent?: number | null;
  /** Nota de corte do ciclo (0 a 5); na edição `null` volta à da configuração; 0 = sem corte. */
  minAverageRating?: number | null;
}

export type UpdateVipCycleInput = Partial<Omit<CreateVipCycleInput, "targetContractorUserId">> & {
  active?: boolean;
};

export interface VipPreselectedCandidate {
  providerGlobalId: string;
  userId: string | null;
  /** Nome do cadastro (API a partir de 29/09; ausente na API antiga). */
  name?: string | null;
  city: string | null;
  distanceKm: number | null;
  roles: string[];
  completenessScore: number;
  hasCleanHistory: boolean;
  totalCompletedServices: number;
  recentCompletedServices: number;
  hasWhatsappPhone: boolean;
  hasAvatar: boolean;
}

export interface VipPreselectionIndicator {
  key: string;
  label: string;
  weight: number;
  fraction: number;
  points: number;
  valueLabel: string;
  /** A conta, em português simples. */
  calculation: string;
  /** De onde vem o dado. */
  source: string;
}

/** Candidato da pré-seleção v2 (campos a mais só vêm com a chave VIP_PRESELECTION_V2 ligada). */
export interface VipScoredCandidate extends VipPreselectedCandidate {
  score: number;
  rank: number;
  /** Cabe na conta "vagas + folga" (os primeiros que ainda cabem). */
  withinBudget: boolean;
  indicators: VipPreselectionIndicator[];
}

export interface VipPreselectedResult {
  candidates: (VipPreselectedCandidate | VipScoredCandidate)[];
  total: number;
  invitesBudget: number;
  /** Convites da base já feitos no ciclo (API a partir de 29/09). */
  alreadyInvited?: number;
  /** 2 = pré-seleção v2 (indicadores e folga). Ausente = a de sempre. */
  version?: 2;
  targetMembers?: number;
  slackPercent?: number;
  /** A conta escrita, ex.: "12 vagas + 50% = 18 convites". */
  invitesFormula?: string;
  invitesRemaining?: number;
  weights?: Record<string, number>;
  notes?: string[];
  /** Nota de corte que valeu (do ciclo ou da configuração); `null` = sem corte. Ausente = API antiga. */
  minAverageRating?: number | null;
  /** Quantos saíram pela nota de corte. */
  excludedByRating?: number;
}

export interface VipPreselectionConfig {
  weights: Record<string, number>;
  defaultSlackPercent: number;
  defaultTargetMembers: number;
  /** Nota de corte (média mínima); `null` = sem corte. Ausente = API antiga (sem o campo). */
  minAverageRating?: number | null;
  persisted: boolean;
  updatedAt: string | null;
  /** Chave VIP_PRESELECTION_V2 ligada na API. */
  enabled: boolean;
}

export function isScoredCandidate(c: VipPreselectedCandidate | VipScoredCandidate): c is VipScoredCandidate {
  return Array.isArray((c as VipScoredCandidate).indicators);
}

export interface VipInviteResult {
  invited: { providerGlobalId: string; applicationId: string }[];
  skipped: { providerGlobalId: string; reason: string }[];
}

export interface VipKanbanCard {
  id: string;
  status: VipStatus;
  providerGlobalId: string | null;
  source: VipSource;
  /** `null` para quem só tem VIP_READONLY. */
  displayName: string | null;
  city: string | null;
  role: string | null;
  totalScore: number | null;
  alertsCount: number;
  createdAt: string;
  /** Convite da base (API a partir de 29/09; ausentes na API antiga). */
  invitedAt?: string | null;
  inviteExpiresAt?: string | null;
  lastInviteSentAt?: string | null;
}

export interface VipKanbanColumn {
  stage: VipStatus;
  title: string;
  count: number;
  cards: VipKanbanCard[];
  /** Há mais cartões nesta coluna. Ausente no quadro inteiro. */
  nextCursor?: string | null;
}

export interface VipKanbanBoard {
  columns: VipKanbanColumn[];
  totalActive: number;
  rejectedCount: number;
  withdrewCount: number;
}

export interface VipIndicatorMetric {
  atual: number | null;
  meta: number | null;
}

export interface VipIndicators {
  cycleId: string;
  taxaResposta: VipIndicatorMetric;
  taxaAprovacaoNota: VipIndicatorMetric;
  taxaAprovacaoFinal: VipIndicatorMetric;
  tempoMedioProcessoDias: VipIndicatorMetric;
  vipsPorVaga: VipIndicatorMetric;
  permanencia: VipIndicatorMetric;
  melhorCanal: string | null;
  distribuicaoAprovacaoFinal: { porSource: Record<string, number>; porOrigin: Record<string, number> };
  contagemPorStatus: Record<string, number>;
  totais: {
    convitesBase: number;
    formulariosEnviados: number;
    aprovadosNota: number;
    vipsAtivos: number;
    targetVacancies: number;
  };
}

export interface VipEvent {
  id: string;
  action: string;
  statusBefore: VipStatus | null;
  statusAfter: VipStatus | null;
  actorAdminId: string | null;
  actorUserId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface VipApplicationDetail {
  id: string;
  cycleId: string;
  providerGlobalId: string | null;
  source: VipSource;
  origin: string | null;
  status: VipStatus;
  /** `null` em leitura. */
  cpf: string | null;
  formBasics: {
    fullName: string | null;
    birthdate: string | null;
    neighborhood: string | null;
    city: string | null;
    mainRole: string | null;
    secondaryRoles: string[];
  } | null;
  formAvailability: Record<string, unknown> | null;
  consentDataUse: { acceptedAt: string; version: string } | null;
  consentReferences: { acceptedAt: string; version: string } | null;
  score: {
    totalScore: number | null;
    curriculumScore: number | null;
    appScore: number | null;
    breakdown: Record<string, VipScoreCriterion> | null;
  };
  alerts: unknown[];
  /** `null` em leitura; `backgroundResult` só com VIP_BACKGROUND. */
  decision: {
    rejectionReason: string | null;
    approvedByAdminId: string | null;
    backgroundResult: "APT" | "NOT_APT" | "IN_ANALYSIS" | null;
  } | null;
  experiences: {
    id: string; company: string; role: string; type: string;
    startMonth: string | null; endMonth: string | null; isCurrent: boolean;
    highVolume: boolean; confirmed: "YES" | "NO" | "PENDING";
  }[];
  references: {
    id: string; company: string | null; name: string | null; phone: string | null;
    result: "CONFIRMED" | "NOT_CONFIRMED" | "NO_CONTACT" | "PENDING";
  }[];
  answers: { questionId: string; selectedOptionIndex: number; pointsAwarded: number | null }[];
  documents: { id: string; type: string; fileName: string; uploadedAt: string }[];
  history: VipEvent[];
  timestamps: Record<string, string | null>;
}

export interface VipBackgroundDocument {
  id: string;
  type: string;
  fileName: string;
  validationCode: string | null;
  uploadedAt: string;
}

export interface VipQuestion {
  id: string;
  role: string;
  text: string;
  type: "SINGLE_CHOICE";
  options: string[];
  pointsPerOption: number[];
  required: boolean;
  order: number;
  active: boolean;
}

export interface VipQuestionInput {
  role: string;
  text: string;
  options: string[];
  pointsPerOption: number[];
  required?: boolean;
  order?: number;
  active?: boolean;
}

export interface VipScoringConfig {
  weights: Record<string, number>;
  bands: Record<string, unknown>;
  cutoffs: { high: number; waitlist: number };
}

export interface VipScoringConfigRecord {
  config: VipScoringConfig;
  persisted: boolean;
  version: number | null;
  updatedByAdminId: string | null;
  updatedAt: string | null;
}

export interface VipMessageTemplate {
  moment: string;
  text: string;
  isOverride: boolean;
  version: number | null;
  updatedByAdminId: string | null;
  updatedAt: string | null;
  variables: string[];
}

export interface VipActiveVip {
  id: string;
  cycleId: string;
  cycleName: string;
  providerGlobalId: string | null;
  displayName: string | null;
  city: string | null;
  mainRole: string | null;
  status: VipStatus;
  decidedAt: string | null;
}

// ─── Ciclos ──────────────────────────────────────────────────────────────────
export async function getVipCycles(active?: boolean): Promise<VipCycle[]> {
  const res = await api.get("/cycles", { params: active === undefined ? {} : { active } });
  return res.data.data ?? [];
}
export async function getVipCycle(id: string): Promise<VipCycle> {
  const res = await api.get(`/cycles/${id}`);
  return res.data.data;
}
export async function createVipCycle(input: CreateVipCycleInput): Promise<VipCycle> {
  const res = await api.post("/cycles", input);
  return res.data.data;
}
export async function updateVipCycle(id: string, input: UpdateVipCycleInput): Promise<VipCycle> {
  const res = await api.patch(`/cycles/${id}`, input);
  return res.data.data;
}
export async function getVipPreselected(id: string, limit: number): Promise<VipPreselectedResult> {
  const res = await api.get(`/cycles/${id}/pre-selected`, { params: { limit } });
  return res.data.data;
}
export async function getVipPreselectionConfig(): Promise<VipPreselectionConfig> {
  const res = await api.get("/preselection-config");
  return res.data.data;
}
export async function putVipPreselectionConfig(input: {
  weights: Record<string, number>;
  defaultSlackPercent: number;
  defaultTargetMembers: number;
  /** `null` = sem corte; ausente = mantém a gravada. */
  minAverageRating?: number | null;
}): Promise<VipPreselectionConfig> {
  const res = await api.put("/preselection-config", input);
  return res.data.data;
}

/** Sugestão de funções do ciclo: as que as lojas mais abriram nos últimos 90 dias. */
export interface VipRoleSuggestions {
  days: number;
  since: string;
  /** `role` = slug (vai para o ciclo); `label` = nome; `vacancies` = vagas abertas na janela. */
  roles: { role: string; label: string; vacancies: number }[];
  totalVacancies: number;
  outsideCatalogVacancies: number;
  /** A conta, em português. */
  explanation: string;
}
export async function getVipRoleSuggestions(storeUserIds: string[]): Promise<VipRoleSuggestions> {
  const res = await api.get("/role-suggestions", { params: { stores: storeUserIds.join(",") } });
  return res.data.data;
}
export async function sendVipInvites(id: string, candidateIds: string[]): Promise<VipInviteResult> {
  const res = await api.post(`/cycles/${id}/invites`, { candidateIds });
  return res.data.data;
}
export type VipWhatsappOutcome = "SENT" | "NO_PHONE" | "FAILED";
/** `REQUEST_FAILED` é do painel: lote que não chegou a ser enviado (queda/timeout). */
export type VipResendSkipReason = "NOT_FOUND" | "NOT_RESENDABLE" | "RECENTLY_SENT" | "REQUEST_FAILED";

export interface VipResendResult {
  resent: { applicationId: string; whatsapp: VipWhatsappOutcome }[];
  skipped: { applicationId: string; reason: VipResendSkipReason }[];
}

/**
 * Lote por chamada. A API aceita até 50, mas cada reenvio espera o WhatsApp
 * (sequencial) — lotes de 10 cabem folgados no timeout de 30 s do cliente.
 */
export const VIP_RESEND_BATCH = 10;

/**
 * Reenvia o convite (mesmo link, +7 dias) em lotes e junta o resultado. Se um lote
 * falha depois de outros terem ido, devolve o parcial e marca o resto como
 * `REQUEST_FAILED` (nada se perde); se o primeiro falha, propaga o erro.
 */
export async function resendVipInvites(id: string, applicationIds: string[]): Promise<VipResendResult> {
  const merged: VipResendResult = { resent: [], skipped: [] };
  for (let i = 0; i < applicationIds.length; i += VIP_RESEND_BATCH) {
    try {
      const res = await api.post(`/cycles/${id}/invites/resend`, {
        applicationIds: applicationIds.slice(i, i + VIP_RESEND_BATCH),
      });
      const data = res.data.data as VipResendResult;
      merged.resent.push(...data.resent);
      merged.skipped.push(...data.skipped);
    } catch (error) {
      if (i === 0) throw error;
      merged.skipped.push(
        ...applicationIds.slice(i).map((applicationId) => ({ applicationId, reason: "REQUEST_FAILED" as const })),
      );
      break;
    }
  }
  return merged;
}

/** Cartões que cada coluna do funil traz de uma vez. */
export const VIP_CARDS_PER_COLUMN = 50;

const cardsPageSchema = z.object({
  data: z.array(z.object({ id: z.string(), status: z.string() }).passthrough()),
  page: z.object({ limit: z.number(), nextCursor: z.string().nullable() }),
});

/** Sem `cardsPerColumn` vem o quadro inteiro (o reenvio em lote precisa dele). */
export async function getVipKanban(id: string, cardsPerColumn?: number): Promise<VipKanbanBoard> {
  const res = await api.get(`/cycles/${id}/kanban`, cardsPerColumn ? { params: { cardsPerColumn } } : undefined);
  return res.data.data;
}
export async function getVipKanbanCards(
  id: string,
  stage: VipStatus,
  cursor: string,
): Promise<{ data: VipKanbanCard[]; page: { limit: number; nextCursor: string | null } }> {
  const res = await api.get(`/cycles/${id}/kanban/${stage}/cards`, {
    params: { cursor, limit: VIP_CARDS_PER_COLUMN },
  });
  const page = cardsPageSchema.parse(res.data);
  return { ...page, data: page.data as unknown as VipKanbanCard[] };
}
export async function getVipIndicators(id: string): Promise<VipIndicators> {
  const res = await api.get(`/cycles/${id}/indicators`);
  return res.data.data;
}

// ─── Candidaturas ────────────────────────────────────────────────────────────
export async function getVipApplication(id: string): Promise<VipApplicationDetail> {
  const res = await api.get(`/applications/${id}`);
  return res.data.data;
}
export async function moveVipStage(id: string, stage: VipStatus): Promise<VipKanbanCard> {
  const res = await api.patch(`/applications/${id}/stage`, { stage });
  return res.data.data;
}
export async function confirmVipReference(
  id: string, refId: string, result: "CONFIRMED" | "NOT_CONFIRMED" | "NO_CONTACT",
): Promise<void> {
  await api.patch(`/applications/${id}/references/${refId}`, { result });
}
export async function confirmVipExperience(id: string, expId: string, confirmed: "YES" | "NO"): Promise<void> {
  await api.patch(`/applications/${id}/experiences/${expId}`, { confirmed });
}
export async function decideVipApplication(
  id: string, action: "approve" | "reject", rejectionReason?: string,
): Promise<{ status: VipStatus; promotedToVip: boolean }> {
  const res = await api.patch(`/applications/${id}/status`, { action, rejectionReason });
  return res.data.data;
}
export async function rescoreVipApplication(id: string): Promise<{ totalScore: number | null; status: VipStatus }> {
  const res = await api.post(`/applications/${id}/rescore`);
  return res.data.data;
}
export async function openVipBackground(id: string): Promise<void> {
  await api.patch(`/applications/${id}/background/open`);
}
export async function getVipBackgroundDocuments(id: string): Promise<VipBackgroundDocument[]> {
  const res = await api.get(`/applications/${id}/background/documents`);
  return res.data.data ?? [];
}
export async function getVipDocumentDownload(id: string, docId: string): Promise<{ url: string; expiresInSeconds: number }> {
  const res = await api.get(`/applications/${id}/documents/${docId}/download`);
  return res.data.data;
}
export async function decideVipBackground(id: string, result: "APT" | "NOT_APT"): Promise<{ status: VipStatus }> {
  const res = await api.patch(`/applications/${id}/background`, { result });
  return res.data.data;
}

// ─── Config ──────────────────────────────────────────────────────────────────
export async function getVipQuestions(role?: string): Promise<VipQuestion[]> {
  const res = await api.get("/questions", { params: role ? { role } : {} });
  return res.data.data ?? [];
}
export async function createVipQuestion(input: VipQuestionInput): Promise<VipQuestion> {
  const res = await api.post("/questions", input);
  return res.data.data;
}
export async function updateVipQuestion(id: string, input: Partial<VipQuestionInput>): Promise<VipQuestion> {
  const res = await api.patch(`/questions/${id}`, input);
  return res.data.data;
}
export async function deleteVipQuestion(id: string): Promise<void> {
  await api.delete(`/questions/${id}`);
}
export async function getVipScoringConfig(): Promise<VipScoringConfigRecord> {
  const res = await api.get("/scoring-config");
  return res.data.data;
}
export async function putVipScoringConfig(config: VipScoringConfig): Promise<VipScoringConfigRecord> {
  const res = await api.put("/scoring-config", config);
  return res.data.data;
}
export async function getVipMessageTemplates(): Promise<VipMessageTemplate[]> {
  const res = await api.get("/message-templates");
  return res.data.data ?? [];
}
export async function putVipMessageTemplate(moment: string, text: string): Promise<VipMessageTemplate> {
  const res = await api.put(`/message-templates/${moment}`, { text });
  return res.data.data;
}

// ─── VIPs ativos por rede ────────────────────────────────────────────────────
const activeVipsPageSchema = adminListPageSchema(
  z.object({ id: z.string(), status: z.string(), cycleName: z.string() }).passthrough(),
);
export async function getActiveVipsPage(
  contractorUserId: string,
  cursor?: string,
): Promise<AdminListPage<VipActiveVip>> {
  const res = await api.get("/vips", {
    params: { contractorUserId, paged: true, limit: 50, ...(cursor ? { cursor } : {}) },
  });
  return activeVipsPageSchema.parse(res.data) as unknown as AdminListPage<VipActiveVip>;
}

// ─── Stand-by e aviso de inatividade (chave VIP_STANDBY_FLOW na API) ───────────

export interface VipStandbyFact {
  key: string;
  label: string;
  valueLabel: string;
  /** A conta, em português simples. */
  calculation: string;
  /** De onde vem o dado. */
  source: string;
}

export interface VipStandbyItem {
  id: string;
  cycleId: string;
  cycleName: string;
  providerGlobalId: string | null;
  name: string | null;
  standbyAt: string | null;
  waitingDays: number;
  facts: VipStandbyFact[];
}

export interface VipStandbyCycleCounter {
  cycleId: string;
  cycleName: string;
  targetVacancies: number;
  approved: number;
  waiting: number;
  /** "aprovados 9 de 12" */
  text: string;
}

export interface VipStandbyQueue {
  /** `false` = chave desligada na API. */
  enabled: boolean;
  cycles: VipStandbyCycleCounter[];
  items: VipStandbyItem[];
}

export interface VipStandbyConfig {
  inactivityNoticeDays: number;
  persisted: boolean;
  updatedAt: string | null;
  enabled: boolean;
}

export interface VipMemberActivityItem {
  providerGlobalId: string;
  idleDays: number;
  lastServiceAt: string | null;
  showNotice: boolean;
  /** "Sem serviço há 40 dias" (vazio quando não há aviso). */
  text: string;
  /** A conta, com as datas. */
  calculation: string;
  /** De onde vem a data. */
  source: string;
}

export interface VipMemberActivity {
  enabled: boolean;
  thresholdDays: number | null;
  items: VipMemberActivityItem[];
}

export async function getVipStandby(): Promise<VipStandbyQueue> {
  const res = await api.get("/standby");
  return res.data.data;
}
export async function approveVipStandby(applicationId: string): Promise<{ status: string; approved: number; target: number; text: string }> {
  const res = await api.post(`/standby/${encodeURIComponent(applicationId)}/approve`);
  return res.data.data;
}
export async function notApproveVipStandby(applicationId: string, note?: string): Promise<{ status: string }> {
  const res = await api.post(`/standby/${encodeURIComponent(applicationId)}/not-approve`, note?.trim() ? { note: note.trim() } : {});
  return res.data.data;
}
export async function getVipStandbyConfig(): Promise<VipStandbyConfig> {
  const res = await api.get("/standby-config");
  return res.data.data;
}
export async function putVipStandbyConfig(input: { inactivityNoticeDays: number }): Promise<VipStandbyConfig> {
  const res = await api.put("/standby-config", input);
  return res.data.data;
}
export async function getVipMemberActivity(contractorUserId: string): Promise<VipMemberActivity> {
  const res = await api.get("/member-activity", { params: { contractorUserId } });
  return res.data.data;
}
