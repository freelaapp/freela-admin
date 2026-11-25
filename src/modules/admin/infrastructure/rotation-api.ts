import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * Rodízio (F3 do risco trabalhista, E6): limite de turnos do mesmo freelancer com a mesma empresa.
 * Rotas de `/v1/bars-restaurants/admin/rotation`, com a permissão de Vagas (`JOBS`); escrever
 * (liberar, desfazer, marcar "conta separada") só o super-admin (403 `SUPER_ADMIN_REQUIRED`).
 *
 * Com `ROTATION_MODE=OFF` na API, o `summary` responde 200 com tudo nulo e TODAS as outras rotas
 * respondem 404 `FEATURE_DISABLED`: a tela só chama o resto depois de ver o modo no `summary`.
 * Datas `AAAA-MM-DD` (`availableFrom`, `validUntil`, `day`) são dias civis: nunca passam por um
 * formatador de Brasília (ver `rotation-presentation.ts`).
 */
const adminApi = createAuthedClient("/v1/bars-restaurants/admin/rotation");

export type RotationMode = "OFF" | "SHADOW" | "ENFORCE";
export type RotationLevel = "OK" | "WARN" | "BLOCKED";
export type RotationDecisionKind = "ALLOW" | "WARN" | "BLOCK";
export type RotationWindowKind = "SHORT" | "LONG";
export type RotationReportStatus = "OVER" | "LIMIT" | "WARN";
export type RotationStatusFilter = RotationReportStatus | "RELEASED";

export interface RotationParams {
  shortLimit: number;
  shortDays: number;
  longLimit: number;
  longDays: number;
  warnPct: number;
}

export interface RotationWarnAt {
  short: number | null;
  long: number | null;
}

export interface RotationSummary {
  mode: RotationMode;
  shadowSince: string | null;
  params: RotationParams | null;
  warnAt: RotationWarnAt | null;
  sentence: string | null;
}

export interface WindowCount {
  used: number;
  withThis: number;
  limit: number;
  days: number;
}

export interface EmployerGroup {
  key: string;
  kind: string;
  label: string | null;
  /** Já com máscara ("11.222.333"). */
  cnpjRoot: string | null;
  stores: Array<{ contractorId: string; name: string }>;
}

export interface RotationReleaseInfo {
  extraShifts: number;
  validUntil: string;
  byName: string | null;
  reason: string | null;
}

/**
 * O `rotation` de uma pessoa nas listas do Admin (candidatos, rodada, suplentes, compatíveis).
 * Existe em `SHADOW` e em `ENFORCE`; ausente (`OFF` ou API de antes) = a tela fica como era.
 */
export interface RotationView {
  mode: "SHADOW" | "ENFORCE";
  level: RotationLevel;
  decision: RotationDecisionKind;
  window: RotationWindowKind | null;
  short: WindowCount;
  long: WindowCount;
  employerGroup: EmployerGroup | null;
  release: RotationReleaseInfo | null;
  /** A liberação foi USADA: sem ela a pessoa seria barrada. `release` sozinha só cobre o dia. */
  released?: boolean;
  availableFrom: string | null;
}

/**
 * O `rotation` da prévia do "Convidar compatíveis" como a API manda hoje: a forma mínima da porta
 * `ROTATION_INVITE_FILTER` (T27), com os números da janela que pesa SOLTOS, sem `level`,
 * `short`/`long`, `employerGroup` nem `release`. A tela aceita esta forma e a `RotationView`.
 */
export interface RotationInviteView {
  mode: "SHADOW" | "ENFORCE";
  decision: RotationDecisionKind;
  released: boolean;
  window: RotationWindowKind | null;
  used: number;
  withThis: number;
  limit: number;
  days: number;
  availableFrom: string | null;
}

/** Qualquer `rotation` que uma lista do Admin pode receber. */
export type AnyRotationView = RotationView | RotationInviteView;

/** Quem a rodada deixou de fora por causa do limite (`rotationOut` da rodada do Admin). */
export interface RotationOutItem {
  name: string;
  window: RotationWindowKind | null;
  used: number;
  limit: number;
  days: number;
  availableFrom: string | null;
  release: { byName: string | null; reason: string | null; validUntil: string } | null;
}

export interface ReportWindowCount {
  peak: number;
  limit: number;
  days: number;
}

export interface ReportShift {
  vacancyId: string;
  day: string;
  storeName: string;
  state: "DONE" | "IN_PROGRESS" | "UPCOMING";
}

export interface ReportRelease {
  id: string;
  extraShifts: number;
  validUntil: string;
  byName: string | null;
  reason: string;
}

export interface ReportItem {
  providerGlobalId: string;
  providerName: string | null;
  employerGroup: EmployerGroup;
  short: ReportWindowCount;
  long: ReportWindowCount;
  status: RotationReportStatus | null;
  availableFrom: string | null;
  shifts: ReportShift[];
  pendingLotAnswer: boolean;
  release: ReportRelease | null;
}

export interface ReportSummary {
  atLimit: number;
  warn: number;
  over: number;
  released: number;
  excludedNoJob: number;
  source: { from: string; to: string; readAt: string };
  shadowSummary: {
    events: number;
    pairs: number;
    vacancies: number;
    byEntryPoint: Record<string, number>;
  };
  warnAt: RotationWarnAt;
  readFor: string;
}

export interface ReportByEmployer {
  employerGroup: EmployerGroup;
  pairsAtLimit: number;
  pairsWarn: number;
}

export interface RotationReport {
  mode: RotationMode;
  window: RotationWindowKind;
  params: RotationParams | null;
  page: number;
  total: number;
  summary: ReportSummary | null;
  byEmployer: ReportByEmployer[];
  items: ReportItem[];
}

export interface ReportFilters {
  window?: RotationWindowKind;
  status?: RotationStatusFilter | "";
  contractorId?: string;
  providerGlobalId?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface EmployersStore {
  contractorId: string;
  name: string;
  cnpj?: string | null;
  basis?: string;
  separated?: boolean;
}

export interface RotationSplit {
  id: string;
  contractorId: string;
  /** A API manda `null` quando a loja saiu do diretório. */
  name: string | null;
  reason: string;
  createdBy: { id: string; name: string | null };
  createdAt: string;
}

export interface RotationEmployers {
  groups: Array<{ employerGroup: EmployerGroup; stores: EmployersStore[] }>;
  divergences: Array<{
    contractorId: string;
    name: string;
    contractorCnpj: string | null;
    contractorDocument: string | null;
    storeCnpj: string | null;
    storeCnpjRoot: string | null;
  }>;
  networksWithoutCnpj: Array<{ organizationId: string; name: string; stores: number }>;
  networksWithManyRoots: Array<{
    organizationId: string;
    name: string;
    networkKey: string;
    stores: Array<{
      contractorId: string;
      name: string;
      cnpjRoot: string | null;
      separated: boolean;
      canSeparate: boolean;
    }>;
  }>;
  rootInManyEmployers: Array<{
    cnpjRoot: string;
    keys: Array<{ key: string; stores: Array<{ contractorId: string; name: string }> }>;
  }>;
  ineffectiveSplits: Array<{ splitId: string; contractorId: string; name: string | null; reason: string }>;
  sameCpfPairs: Array<{ stores: Array<{ contractorId: string; name: string }> }>;
  splits: RotationSplit[];
}

export interface RotationRelease {
  id: string;
  providerGlobalId: string;
  providerName: string | null;
  employerGroup: EmployerGroup;
  extraShifts: number;
  validUntil: string;
  reason: string;
  createdBy: { id: string; name: string | null };
  createdAt: string;
  revokedAt: string | null;
  revokedBy: { id: string; name: string | null } | string | null;
  revokeReason: string | null;
}

export interface CreateReleaseBody {
  providerGlobalId: string;
  contractorId: string;
  extraShifts: number;
  validUntil: string;
  reason: string;
}

/** `details.release` do 422 `ROTATION_LIMIT_REACHED` do "Colocar na vaga". */
export interface RotationLimitDetails {
  window: RotationWindowKind;
  used: number;
  withThis: number;
  limit: number;
  days: number;
  availableFrom: string | null;
  release: {
    providerGlobalId: string;
    contractorId: string;
    vacancyId: string;
    suggestedValidUntil: string;
  } | null;
}

/** Sem `ROTATION_MODE`, a API responde "desligado": a tela mostra isso, sem erro. */
export async function getRotationSummary(): Promise<RotationSummary> {
  const res = await adminApi.get("/summary");
  const data = res.data?.data ?? {};
  return {
    mode: data.mode === "SHADOW" || data.mode === "ENFORCE" ? data.mode : "OFF",
    shadowSince: data.shadowSince ?? null,
    params: data.params ?? null,
    warnAt: data.warnAt ?? null,
    sentence: data.sentence ?? null,
  };
}

function reportQuery(filters: ReportFilters): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  if (filters.window) out.window = filters.window;
  if (filters.status) out.status = filters.status;
  if (filters.contractorId) out.contractorId = filters.contractorId;
  if (filters.providerGlobalId) out.providerGlobalId = filters.providerGlobalId;
  if (filters.q?.trim()) out.q = filters.q.trim();
  if (filters.page) out.page = filters.page;
  if (filters.pageSize) out.pageSize = filters.pageSize;
  return out;
}

export async function getRotationReport(filters: ReportFilters = {}): Promise<RotationReport> {
  const res = await adminApi.get("/report", { params: reportQuery(filters) });
  const data = res.data?.data ?? {};
  return {
    mode: data.mode ?? "OFF",
    window: data.window === "SHORT" ? "SHORT" : "LONG",
    params: data.params ?? null,
    page: data.page ?? 1,
    total: data.total ?? 0,
    summary: data.summary ?? null,
    byEmployer: Array.isArray(data.byEmployer) ? data.byEmployer : [],
    items: Array.isArray(data.items) ? data.items : [],
  };
}

/**
 * O CSV do relatório, baixado como arquivo. Divergência do brief (`reportCsvUrl`): o token vai no
 * cabeçalho `Authorization`, então um link simples não autenticaria; baixamos como `Blob`.
 */
export async function downloadRotationReportCsv(
  filters: Omit<ReportFilters, "page" | "pageSize"> = {},
): Promise<Blob> {
  const res = await adminApi.get("/report", {
    params: { ...reportQuery(filters), format: "csv" },
    responseType: "blob",
  });
  return res.data as Blob;
}

export async function getRotationEmployers(): Promise<RotationEmployers> {
  const res = await adminApi.get("/employers");
  const d = res.data?.data ?? {};
  const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  return {
    groups: list(d.groups),
    divergences: list(d.divergences),
    networksWithoutCnpj: list(d.networksWithoutCnpj),
    networksWithManyRoots: list(d.networksWithManyRoots),
    rootInManyEmployers: list(d.rootInManyEmployers),
    ineffectiveSplits: list(d.ineffectiveSplits),
    sameCpfPairs: list(d.sameCpfPairs),
    splits: list(d.splits),
  };
}

export async function listRotationReleases(
  params: { active?: boolean; providerGlobalId?: string; employerKey?: string } = {},
): Promise<RotationRelease[]> {
  const query: Record<string, string> = {};
  if (params.active) query.active = "true";
  if (params.providerGlobalId) query.providerGlobalId = params.providerGlobalId;
  if (params.employerKey) query.employerKey = params.employerKey;
  const res = await adminApi.get("/releases", { params: query });
  const items = res.data?.data?.items;
  return Array.isArray(items) ? items : [];
}

export async function createRotationRelease(body: CreateReleaseBody): Promise<RotationRelease> {
  const res = await adminApi.post("/releases", body);
  return res.data.data;
}

export async function revokeRotationRelease(id: string, reason: string): Promise<RotationRelease> {
  const res = await adminApi.post(`/releases/${id}/revoke`, { reason });
  return res.data.data;
}

export interface CreatedSplit extends RotationSplit {
  activeReleasesInNetwork?: number;
}

export async function createRotationSplit(contractorId: string, reason: string): Promise<CreatedSplit> {
  const res = await adminApi.post(`/employers/${contractorId}/split`, { reason });
  return res.data.data;
}

export async function revokeRotationSplit(id: string, reason: string): Promise<RotationSplit> {
  const res = await adminApi.post(`/splits/${id}/revoke`, { reason });
  return res.data.data;
}
