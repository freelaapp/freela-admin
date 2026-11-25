import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * Cliente do "Onboarding" (aula obrigatória, `/v1/admins/orientation`). Respostas em
 * `{ data }`; erros em `{ error: { code, message } }`. Espelha o controller
 * `src/shared/provider-orientation/adapters/http/admins-orientation.controller.ts` da API.
 * Datas chegam como string ISO. Campos novos da API são opcionais: API velha sem o campo
 * não pode quebrar a tela.
 */
const api = createAuthedClient("/v1/admins/orientation");

export type OrientationGateMode = "OFF" | "NEW_ONLY" | "ALL";
export type OrientationStatus = "PENDING" | "APPROVED" | "REJECTED";
export type OrientationSessionStatus = "OPEN" | "FINISHED" | "CANCELLED";
export type OrientationEnrollmentStatus =
  | "BOOKED"
  | "APPROVED"
  | "REJECTED"
  | "NO_SHOW"
  | "CANCELLED"
  | "MOVED";
export type OrientationSessionAlert = "LOW_BOOKINGS" | "NO_LINK_24H" | "ATTENDANCE_OPEN";
export type OrientationOrigin = "APP" | "WEB" | "TOKEN_LINK" | "ADMIN";
export type OrientationCancelReason = "BY_FREELANCER" | "BY_ADMIN" | "SESSION_CANCELLED";
export type OrientationMeetSource = "GOOGLE" | "MANUAL";
export type OrientationGoogleSyncStatus =
  | "NOT_CONNECTED"
  | "PENDING"
  | "SYNCING"
  | "SYNCED"
  | "FAILED"
  | "DELETE_PENDING";
export type AttendanceResult = "APPROVED" | "REJECTED" | "NO_SHOW";

export interface OrientationSettings {
  gateMode: OrientationGateMode;
  newSignupsSince: string | null;
  gateFixedJobs: boolean;
  defaultCapacity: number;
  maxCapacity: number;
  defaultDurationMin: number;
  bookingClosesMinBefore: number;
  maxChanges: number;
  maxNoShows: number;
  sessionsShown: number;
  joinOpensMinBefore: number;
  resultGraceMin: number;
  convocationMinDays: number;
  dailyMessageCap: number;
}

/**
 * Risco trabalhista F4 (5, T35; A10–A12): o bloco `usageGuide` de `GET /v1/admins/orientation/settings`.
 * Só com `ORIENTATION_USAGE_GUIDE_ENABLED` e uma versão das regras em vigor ("orientação efetiva");
 * ausente = a tela de hoje.
 */
export interface OrientationUsageGuideSettings {
  enabled: true;
  version: { id: string; code: string; legalReviewPending: boolean };
  video: {
    url: string;
    durationSec: number;
    sizeMb: number | null;
    captionsUrl: string | null;
    transcript: string | null;
  };
  /** Os resultados que a chamada aceita (com a chave: só "APPROVED" e "NO_SHOW"). */
  attendanceResults: AttendanceResult[];
}

export interface OrientationSettingsView extends OrientationSettings {
  updatedAt?: string | null;
  updatedByAdminId?: string | null;
  updatedByAdminName?: string | null;
  /** Ausente = trava de vagas não ligada no servidor. */
  gateWired?: boolean;
  usageGuide?: OrientationUsageGuideSettings;
}

/** Só campos do DTO: a API recusa (400) `newSignupsSince` e `updated*`. */
export type OrientationSettingsPatch = Partial<Omit<OrientationSettings, "newSignupsSince">>;

export interface OrientationSummary {
  generatedAt: string;
  gateMode: OrientationGateMode;
  cutoff: string;
  cutoffStamped: boolean;
  freelancers: {
    active: number;
    approved: number;
    rejected: number;
    withoutGlobal: number;
    pending: number;
    pendingSinceCutoff: number;
  };
  blockedByMode: Record<OrientationGateMode, number>;
  booked: number;
  queue: number;
  nextSession: { id: string; startsAt: string; bookedCount: number; capacity: number } | null;
}

export interface OrientationHost {
  id: string;
  name: string | null;
  email: string;
}

export interface OrientationSessionView {
  id: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  bookedCount: number;
  status: OrientationSessionStatus;
  hostAdminId: string;
  hostName: string | null;
  meetUrl: string | null;
  meetSource: OrientationMeetSource | null;
  googleSyncStatus: OrientationGoogleSyncStatus;
  googleSyncError: string | null;
  audience: { ufs: string[]; cities: string[] };
  seriesId: string | null;
  notes: string | null;
  alerts: OrientationSessionAlert[];
  finishedAt?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
}

export interface OrientationEnrollee {
  enrollmentId: string;
  providerGlobalId: string;
  userId: string;
  status: string;
  origin: OrientationOrigin;
  bookedAt: string;
  notes: string | null;
  firstJoinClickAt: string | null;
  name: string | null;
  phone: string | null;
  city: string | null;
  uf: string | null;
  roles: string[];
  totalCompletedServices: number;
  previousNoShows: number;
  /** Opcional: API velha não manda. "SESSION_CANCELLED" = a turma foi cancelada. */
  cancelledReason?: OrientationCancelReason | null;
}

export type OrientationSessionDetail = OrientationSessionView & {
  enrollees: OrientationEnrollee[];
  reopenUntil?: string | null;
};

export interface CreateOrientationSessionInput {
  startsAt: string;
  durationMin?: number;
  capacity?: number;
  hostAdminId?: string;
  meetUrl: string;
  audienceUfs?: string[];
  audienceCities?: string[];
  notes?: string;
}

export type UpdateOrientationSessionInput = Partial<CreateOrientationSessionInput>;

/** Sem `notes`: a API recusa o campo na série. */
export interface OrientationSeriesInput {
  weekdays: number[];
  time: string;
  fromDate: string;
  toDate: string;
  durationMin?: number;
  capacity?: number;
  hostAdminId?: string;
  meetUrl: string;
  audienceUfs?: string[];
  audienceCities?: string[];
  skipDates?: string[];
  dryRun: boolean;
  seriesId?: string;
}

export interface OrientationSeriesResult {
  seriesId: string | null;
  sessions: { startsAt: string; isHoliday: boolean }[];
  alreadyCreated?: boolean;
}

export interface AttendanceMarkInput {
  enrollmentId: string;
  result: AttendanceResult;
  notes?: string;
}

export interface AttendancePreview {
  warnings: Array<{
    enrollmentId: string;
    futureAcceptedVacancies: Array<{
      vacancyId: string;
      startTime: string;
      title: string;
      contractorName: string | null;
    }>;
  }>;
}

export interface FinishResult {
  approved: number;
  rejected: number;
  noShow: number;
  unchanged: Array<{ enrollmentId: string; providerStatus: string }>;
}

export interface OrientationEnrollmentView {
  id: string;
  sessionId: string;
  providerGlobalId: string;
  status: OrientationEnrollmentStatus;
  origin: OrientationOrigin;
  bookedAt: string;
  startsAt: string;
  endsAt: string;
}

export interface OrientationEnrollmentRow {
  id: string;
  sessionId: string;
  status: OrientationEnrollmentStatus;
  origin: OrientationOrigin;
  bookedAt: string;
  resultAt: string | null;
  notes: string | null;
  cancelledReason: OrientationCancelReason | null;
  session: { startsAt: string; endsAt: string; status: OrientationSessionStatus };
}

export interface OrientationEventRow {
  id: string;
  action: string;
  actorType: "ADMIN" | "FREELANCER" | "SYSTEM";
  actorId: string | null;
  actorName?: string | null;
  detail: unknown;
  createdAt: string;
}

export interface OrientationProviderProfile {
  name: string | null;
  phone: string | null;
  city: string | null;
  uf: string | null;
  roles: string[];
  totalCompletedServices: number;
}

/** `VIDEO` · `LIVE` (encontro ao vivo) · `SUPPORT` (liberado pelo suporte) · `HISTORY` · null. Valor novo não quebra. */
export type OrientationDoneVia = "VIDEO" | "LIVE" | "SUPPORT" | "HISTORY" | (string & {}) | null;

/**
 * Risco trabalhista F4 (5, T35; A11): o bloco `guide` de `GET /v1/admins/orientation/providers/:id`.
 * Só com `ORIENTATION_USAGE_GUIDE_ENABLED` (mesmo sem versão em vigor); ausente = a tela de hoje.
 */
export interface OrientationProviderGuide {
  doneVia: OrientationDoneVia;
  rulesAcceptance: {
    versionCode: string;
    via: string | null;
    released: boolean;
    channel: string | null;
    acceptedAt: string;
    currentVersion: boolean;
  } | null;
  videoProgress: {
    versionId: string;
    positionSec: number;
    completedAt: string | null;
    mode: "VIDEO" | "TEXT" | null;
  } | null;
  legacyRejected: { releasedAt: string; rejectedAt: string | null; notes: string | null } | null;
  lowPriority: { active: boolean; since: string | null };
}

export interface OrientationProviderDetail {
  providerGlobalId: string;
  profile: OrientationProviderProfile | null;
  status: OrientationStatus;
  statusAt: string | null;
  /** `CLASS` · `MANUAL` · `HISTORY` · `VIDEO` (este só com a orientação de uso). `string`: valor novo não quebra. */
  approvedVia: string | null;
  noShows: number;
  changes: number;
  current: OrientationEnrollmentRow | null;
  enrollments: OrientationEnrollmentRow[];
  events: OrientationEventRow[];
  guide?: OrientationProviderGuide;
}

// ----- configurações e painel -----

export async function getOrientationSettings(): Promise<OrientationSettingsView> {
  const res = await api.get("/settings");
  return res.data.data;
}

export async function updateOrientationSettings(
  patch: OrientationSettingsPatch,
): Promise<OrientationSettingsView> {
  const res = await api.put("/settings", patch);
  return res.data.data;
}

export async function getOrientationSummary(): Promise<OrientationSummary> {
  const res = await api.get("/summary");
  return res.data.data;
}

export async function getOrientationHosts(): Promise<OrientationHost[]> {
  const res = await api.get("/hosts");
  return res.data.data;
}

// ----- turmas -----

export async function listOrientationSessions(range: {
  from: string;
  to: string;
}): Promise<OrientationSessionView[]> {
  const res = await api.get("/sessions", { params: { from: range.from, to: range.to } });
  return res.data.data;
}

export async function getOrientationSession(id: string): Promise<OrientationSessionDetail> {
  const res = await api.get(`/sessions/${id}`);
  return res.data.data;
}

export async function createOrientationSession(
  input: CreateOrientationSessionInput,
): Promise<OrientationSessionView> {
  const res = await api.post("/sessions", input);
  return res.data.data;
}

export async function createOrientationSeries(
  input: OrientationSeriesInput,
): Promise<OrientationSeriesResult> {
  const res = await api.post("/sessions/series", input);
  return res.data.data;
}

export async function updateOrientationSession(
  id: string,
  patch: UpdateOrientationSessionInput,
): Promise<OrientationSessionView & { scheduleChanged: boolean }> {
  const res = await api.patch(`/sessions/${id}`, patch);
  return res.data.data;
}

export async function cancelOrientationSession(
  id: string,
  reason?: string,
): Promise<{ cancelledEnrollments: number }> {
  const res = await api.post(`/sessions/${id}/cancel`, { reason });
  return res.data.data;
}

export async function cancelOrientationSeries(
  seriesId: string,
  opts: { dryRun: boolean },
): Promise<{ sessions: number; cancelledEnrollments: number }> {
  const res = await api.post(`/series/${seriesId}/cancel`, { dryRun: opts.dryRun });
  return res.data.data;
}

// ----- chamada -----

export async function previewAttendance(
  id: string,
  marks: AttendanceMarkInput[],
): Promise<AttendancePreview> {
  const res = await api.post(`/sessions/${id}/attendance/preview`, { marks });
  return res.data.data;
}

export async function finishAttendance(
  id: string,
  marks: AttendanceMarkInput[],
): Promise<FinishResult> {
  const res = await api.post(`/sessions/${id}/finish`, { marks });
  return res.data.data;
}

export async function reopenAttendance(id: string): Promise<{ reopened: true }> {
  const res = await api.post(`/sessions/${id}/reopen`);
  return res.data.data;
}

// ----- pessoa -----

export async function getOrientationProvider(pgId: string): Promise<OrientationProviderDetail> {
  const res = await api.get(`/providers/${pgId}`);
  return res.data.data;
}

export async function getBookingLink(pgId: string): Promise<{ url: string; expiresAt: string }> {
  const res = await api.get(`/providers/${pgId}/booking-link`);
  return res.data.data;
}

export async function bookProvider(
  pgId: string,
  sessionId: string,
): Promise<OrientationEnrollmentView> {
  const res = await api.post(`/providers/${pgId}/book`, { sessionId });
  return res.data.data;
}

export async function rescheduleProvider(
  pgId: string,
  sessionId: string,
): Promise<OrientationEnrollmentView> {
  const res = await api.post(`/providers/${pgId}/reschedule`, { sessionId });
  return res.data.data;
}

export async function cancelProviderBooking(pgId: string): Promise<{ cancelled: boolean }> {
  const res = await api.post(`/providers/${pgId}/cancel-booking`);
  return res.data.data;
}

async function providerReason(pgId: string, path: string, reason: string): Promise<{ ok: true }> {
  const res = await api.post(`/providers/${pgId}/${path}`, { reason });
  return res.data.data;
}

export const approveWithoutClass = (pgId: string, reason: string) =>
  providerReason(pgId, "approve-manual", reason);
export const correctOrientationResult = (pgId: string, reason: string) =>
  providerReason(pgId, "correct-result", reason);
export const allowNewClass = (pgId: string, reason: string) =>
  providerReason(pgId, "allow-new-class", reason);
export const resetNoShows = (pgId: string, reason: string) =>
  providerReason(pgId, "reset-no-shows", reason);
export const resetChanges = (pgId: string, reason: string) =>
  providerReason(pgId, "reset-changes", reason);

// ----- fila (convocação) -----

export type QueueStatus = "PENDING" | "BOOKED" | "APPROVED" | "REJECTED";

/** Filtro da Fila. `activeWithinDays`: ausente = 30 (padrão da API); 0 = sem filtro de atividade. `signedUpFrom/To` = `YYYY-MM-DD` (dia de Brasília). */
export interface OrientationQueueFilter {
  status?: QueueStatus;
  uf?: string;
  city?: string;
  role?: string;
  signedUpFrom?: string;
  signedUpTo?: string;
  workedBefore?: boolean;
  activeWithinDays?: number;
  noShows?: "NONE" | "ANY";
  convoked?: "NEVER" | "EVER";
  notifyRequested?: boolean;
  /** F4 (A12): "Viu o vídeo". A API só aplica com a orientação de uso ligada (e com `status=APPROVED`). */
  doneVia?: "VIDEO";
}

export interface QueueRow {
  providerGlobalId: string | null;
  userId: string;
  name: string | null;
  phone: string | null;
  city: string | null;
  uf: string | null;
  roles: string[];
  signedUpAt: string;
  totalCompletedServices: number;
  /** `YYYY-MM-DD` (Brasília). */
  lastActiveDay: string | null;
  noShows: number;
  lastConvokedAt: string | null;
  notifyRequestedAt: string | null;
  status: QueueStatus;
}

export interface QueueCounters {
  pending: { value: number; active: number; approved: number; rejected: number; booked: number };
  pendingActive30: { value: number; measuredSince: string | null };
  freeSeats4w: { value: number; sessions: number };
  weeksToServe: { value: number | null; perWeek: number };
  approved: { value: number };
}

export interface QueueCountersView {
  counters: QueueCounters;
  measuredSince?: string | null;
}

export interface QueueGroup {
  uf: string | null;
  count: number;
  cities: Array<{ city: string | null; count: number }>;
}

export interface QueueGroupsView {
  groups: QueueGroup[];
  /** Opcional: API velha não manda. true = o corte de 5.000 grupos escondeu os menores. */
  groupsTruncated?: boolean;
}

export interface QueuePeoplePage {
  rows: QueueRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface QueueExport {
  rows: QueueRow[];
  total: number;
  truncated: boolean;
}

export interface ConvocationPreview {
  people: number;
  matching: number;
  withoutGlobal: number;
  places: Array<{ uf: string | null; city: string | null; count: number }>;
  freeSeats14d: number;
  plan: {
    days: number;
    perSeat: number | null;
    blocked: "NO_SEATS" | null;
    overbooked: boolean;
    requiresTypedCount: boolean;
  };
  pendingInQueue: number;
  dailyCap: number;
  channels: { messagesEnabled: boolean; whatsapp: boolean; push: true };
}

export interface ConvocationProgress {
  id: string;
  kind: "ADMIN" | "NOTIFY_REQUEST";
  createdAt: string;
  requestedByName: string | null;
  requestedCount: number;
  queued: number;
  sent: number;
  skipped: number;
  pending: number;
  parked: number;
}

export interface ConvocationInput {
  /** Obrigatório: a API recusa convocação sem filtro. */
  filter: OrientationQueueFilter;
  limit?: number;
  providerGlobalIds?: string[];
}

export type CreateConvocationInput = ConvocationInput & { requestKey: string; confirmCount?: number };

/** Tira o que é vazio (a API recusa string vazia em uf, por exemplo); mantém 0 e false. */
function queueParams(f: OrientationQueueFilter): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(f)) {
    if (v !== undefined && v !== null && v !== "") out[k] = v as string | number | boolean;
  }
  return out;
}

export async function getOrientationQueue(f: OrientationQueueFilter): Promise<QueueGroupsView> {
  const res = await api.get("/queue", { params: queueParams(f) });
  return res.data.data;
}

/** Contadores do topo: não seguem o filtro (cache de 60 s no servidor). */
export async function getOrientationQueueCounters(): Promise<QueueCountersView> {
  const res = await api.get("/queue/counters");
  return res.data.data;
}

export async function getOrientationQueuePeople(
  f: OrientationQueueFilter,
  page: number,
  pageSize?: number,
): Promise<QueuePeoplePage> {
  const res = await api.get("/queue/people", {
    params: { ...queueParams(f), page, ...(pageSize ? { pageSize } : {}) },
  });
  return res.data.data;
}

/** Até 20.000 linhas. Limite de 3 por minuto no servidor (429). */
export async function exportOrientationQueue(f: OrientationQueueFilter): Promise<QueueExport> {
  const res = await api.get("/queue/export", { params: queueParams(f) });
  return res.data.data;
}

export async function previewConvocation(input: ConvocationInput): Promise<ConvocationPreview> {
  const res = await api.post("/queue/convocations", {
    ...input,
    filter: queueParams(input.filter),
    dryRun: true,
  });
  return res.data.data;
}

export async function createConvocation(
  input: CreateConvocationInput,
): Promise<{ convocationId: string; queued: number }> {
  const res = await api.post("/queue/convocations", {
    ...input,
    filter: queueParams(input.filter),
  });
  return res.data.data;
}

export async function listConvocations(): Promise<ConvocationProgress[]> {
  const res = await api.get("/queue/convocations");
  return res.data.data;
}
