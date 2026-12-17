import axios from "axios";
import { z } from "zod";
import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * Cliente da tela nova "Freela VIP" (saúde dos grupos). Contrato:
 * docs_roadmap/2026-12-07-tarefas-diego/04-vip-api-contrato.md. A API pode ainda não estar no ar:
 * `getVipOverview` devolve `{ available: false }` em 404 ou quando o corpo não bate com o contrato,
 * e a tela cai nas telas de hoje (nada quebra antes do deploy).
 */
const api = createAuthedClient("/v1/admin/vip-groups");
const enc = encodeURIComponent;

/** Número com explicação: a tela sempre mostra o que é (`how`) e de onde veio (`source`). */
export const numSchema = z.object({
  value: z.number(),
  numerator: z.number().optional(),
  denominator: z.number().optional(),
  how: z.string(),
  source: z.string(),
});
export type Num = z.infer<typeof numSchema>;

const nullableBool = z.boolean().nullable();

const storeSchema = z.object({
  contractorUserId: z.string(),
  name: z.string(),
  city: z.string().nullable().optional(),
  /** `false` = a loja saiu do Premium. Ausente (API antiga) = não se sabe, nada é mostrado. */
  premium: z.boolean().optional(),
});

/** `code` fica string (não enum): um código novo da API cai em "Precisa de ação" em vez de derrubar a tela. */
const nextActionSchema = z.object({
  code: z.string(),
  label: z.string(),
  also: z.array(z.object({ code: z.string(), label: z.string() })).default([]),
});

const membersCountsSchema = z.object({
  inGroup: z.number(),
  invited: z.number(),
  left: z.number(),
  removePending: z.number(),
  removed: z.number(),
});

export const groupSummarySchema = z.object({
  groupId: z.string(),
  contractorUserId: z.string(),
  groupName: z.string(),
  status: z.enum(["PENDING", "ACTIVE", "FAILED"]),
  lastError: z.string().nullable(),
  stores: z.array(storeSchema),
  members: membersCountsSchema,
  target: z.number(),
  belowTarget: z.number(),
  candidatesNow: z.number(),
  wave: z.object({ size: z.number(), dailyCap: z.number(), sentToday: z.number() }),
  vacancies30d: numSchema,
  vipFill30d: numSchema,
  wa: z.object({
    groupExists: nullableBool,
    botInGroup: nullableBool,
    botIsAdmin: nullableBool,
    defaultPhonesMissing: z.number().nullable(),
    lastSyncAt: z.string().nullable(),
    inviteLink: z.string().nullable(),
  }),
  roles: z.array(z.string()),
  rolesSource: z.enum(["ADMIN", "VACANCIES_90D", "NONE"]),
  nextAction: nextActionSchema,
  /** Grupo pausado: nenhuma loja dele está no Premium. Opcional para funcionar com a API antiga. */
  paused: z.boolean().optional(),
  /** Desde quando está pausado (ISO); `null` = a API não sabe a data. */
  pausedSince: z.string().nullable().optional(),
});
export type GroupSummary = z.infer<typeof groupSummarySchema>;

/**
 * Saída automática do grupo (falta ou média abaixo da nota mínima). Com `enabled: false`, `leaving` é a
 * prévia: quem sairia se a regra estivesse ligada. `null` = a API não conseguiu ver agora.
 */
export const autoRemoveSchema = z.object({
  enabled: z.boolean(),
  leaving: z.array(z.object({ providerGlobalId: z.string(), name: z.string(), reason: z.string() })).nullable(),
});
export type VipAutoRemove = z.infer<typeof autoRemoveSchema>;

export const overviewSchema = z.object({
  whatsapp: z.object({
    connected: nullableBool,
    checkedAt: z.string(),
    panelUrl: z.string().nullable(),
    error: z.string().nullable(),
  }),
  autoCallEnabled: z.boolean(),
  syncEnabled: z.boolean(),
  /** Quantas pessoas se enquadram agora na saída automática, somando os grupos. Ausente na API antiga. */
  autoRemove: z.object({ enabled: z.boolean(), leavingNow: z.number().nullable() }).optional(),
  vipWindow: z.object({ minutes: z.number(), description: z.string() }),
  premiumStoresWithoutGroup: z.array(z.object({ contractorUserId: z.string(), storeName: z.string() })),
  groups: z.array(groupSummarySchema),
});
export type VipOverview = z.infer<typeof overviewSchema>;

export const MEMBER_STATES = ["IN_GROUP", "INVITED", "LEFT", "REMOVE_PENDING", "REMOVED", "FAILED", "PENDING"] as const;
/** Adesão da pessoa ao VIP desde que entrou no grupo. `null` = ainda não foi vista no grupo; ausente = API antiga. */
export const memberAdhesionSchema = z.object({
  since: z.string(),
  until: z.string().nullable(),
  posted: z.number(),
  applied: z.number(),
  approved: z.number(),
  worked: z.number(),
});
export type MemberAdhesion = z.infer<typeof memberAdhesionSchema>;

/** Adesão do grupo todo e a conta de cada número da pessoa. Ausente (API antiga): a tela fica como hoje. */
export const adhesionSummarySchema = z.object({
  people: numSchema,
  help: z.object({ posted: z.string(), applied: z.string(), approved: z.string(), worked: z.string() }),
  source: z.string(),
});
export type VipAdhesionSummary = z.infer<typeof adhesionSummarySchema>;

export type MemberState = (typeof MEMBER_STATES)[number];

export const memberSchema = z.object({
  providerGlobalId: z.string(),
  name: z.string(),
  phoneMasked: z.string(),
  state: z.enum(MEMBER_STATES),
  source: z.string(),
  distanceKm: z.number().nullable(),
  nearestStoreName: z.string().nullable(),
  rating: z.number().nullable(),
  completedServices: z.number(),
  lastServiceAt: z.string().nullable(),
  invitedAt: z.string().nullable(),
  joinedAt: z.string().nullable(),
  lastError: z.string().nullable(),
  /** Por que a pessoa saiu, quando foi a saída automática. */
  removalReason: z.string().nullable().optional(),
  /** Se vier fora do contrato, só esta pessoa fica sem os números; a lista continua abrindo. */
  adhesion: memberAdhesionSchema.nullable().optional().catch(undefined),
});
export type VipMember = z.infer<typeof memberSchema>;

export const configSchema = z.object({
  radiusKm: z.number(),
  roles: z.array(z.string()),
  minRating: z.number(),
  minCompletedServices: z.number(),
  target: z.number(),
  dailyCap: z.number(),
});
export type VipGroupConfig = z.infer<typeof configSchema>;

export const historyItemSchema = z.object({
  at: z.string(),
  action: z.string(),
  adminEmailMasked: z.string().nullable(),
  note: z.string().nullable(),
  /** O freela da ação, quando ela é sobre uma pessoa. */
  personName: z.string().nullable().optional(),
});
export type VipHistoryItem = z.infer<typeof historyItemSchema>;

/** Reenvio do convite a todos (parado ou rodando). Ausente na API antiga: a tela não mostra o bloco. */
export const resendAllSchema = z.object({
  running: z.object({ startedAt: z.string(), startedBy: z.string().nullable().optional(), sent: z.number() }).nullable(),
  eligible: z.number(),
  tooRecent: z.number(),
  maxedOut: z.number(),
  blocked: z.number(),
  leftToday: z.number(),
  dailyCap: z.number(),
  perHour: z.number(),
  minDays: z.number(),
  maxInvites: z.number(),
  daysNeeded: z.number(),
  waitingTomorrow: z.boolean(),
});
export type VipResendAll = z.infer<typeof resendAllSchema>;

export const resendAllStartSchema = z.object({ sentNow: z.number(), remaining: z.number(), daysNeeded: z.number() });
export type ResendAllStart = z.infer<typeof resendAllStartSchema>;

export interface VipGroupDetailHealth {
  summary: GroupSummary;
  config: VipGroupConfig;
  members: VipMember[];
  history: VipHistoryItem[];
  /** `null` = API de antes da saída automática e do "Reenviar convite". */
  autoRemove: VipAutoRemove | null;
  /** `null` = API antiga, sem o "Reenviar para todos". */
  resendAll: VipResendAll | null;
  /** `null` = API antiga, sem os números de adesão. */
  adhesion: VipAdhesionSummary | null;
}

export const previewCandidateSchema = z.object({
  providerGlobalId: z.string(),
  name: z.string(),
  distanceKm: z.number().nullable(),
  nearestStoreName: z.string().nullable(),
  rating: z.number().nullable(),
  completedServices: z.number(),
  roles: z.array(z.string()).default([]),
});
export const previewSchema = z.object({ size: z.number(), candidates: z.array(previewCandidateSchema) });
export type CallPreview = z.infer<typeof previewSchema>;
export type PreviewCandidate = z.infer<typeof previewCandidateSchema>;

export const callResultSchema = z.object({
  invited: z.number(),
  skipped: z.array(z.object({ providerGlobalId: z.string(), reason: z.string() })).default([]),
});
export type CallResult = z.infer<typeof callResultSchema>;

/** A API responde `{ data }` nas rotas de hoje; o contrato novo mostra o corpo puro. Aceita os dois. */
export function unwrapEnvelope(body: unknown): unknown {
  if (body && typeof body === "object" && !Array.isArray(body)) {
    const o = body as Record<string, unknown>;
    if ("data" in o && Object.keys(o).length <= 2 && !("groups" in o) && !("groupId" in o)) return o.data;
  }
  return body;
}

export type OverviewResult = { available: true; overview: VipOverview } | { available: false; reason: "not-found" | "schema" };

/** 404 e corpo fora do contrato viram `{ available: false }` (sem retry); 5xx e rede continuam erro de verdade. */
export async function getVipOverview(): Promise<OverviewResult> {
  try {
    const res = await api.get("/overview");
    const parsed = overviewSchema.safeParse(unwrapEnvelope(res.data));
    if (!parsed.success) {
      console.warn("[freela-vip] overview fora do contrato; usando as telas de hoje", parsed.error.issues.slice(0, 3));
      return { available: false, reason: "schema" };
    }
    return { available: true, overview: parsed.data };
  } catch (e) {
    if (axios.isAxiosError(e) && e.response?.status === 404) return { available: false, reason: "not-found" };
    throw e;
  }
}

/**
 * `GET /:id/detail`. O contrato reusa a chave `members`: no resumo é um objeto de contagens e no detalhe
 * vira a lista. Aceita a lista em `members` (contagens recalculadas da lista) ou, se a API separar,
 * a lista em `memberList`/`membersList`/`items`.
 */
export function parseVipDetail(body: unknown): VipGroupDetailHealth {
  const raw = unwrapEnvelope(body) as Record<string, unknown>;
  const listKey = ["memberList", "membersList", "items"].find((k) => Array.isArray(raw[k]));
  const rawList = Array.isArray(raw.members) ? raw.members : listKey ? (raw[listKey] as unknown[]) : [];
  const members = z.array(memberSchema).parse(rawList);
  const countsRaw = Array.isArray(raw.members) ? raw.memberCounts : raw.members;
  const counts = countsRaw ?? {
    inGroup: members.filter((m) => m.state === "IN_GROUP").length,
    invited: members.filter((m) => m.state === "INVITED").length,
    left: members.filter((m) => m.state === "LEFT").length,
    removePending: members.filter((m) => m.state === "REMOVE_PENDING").length,
    removed: members.filter((m) => m.state === "REMOVED").length,
  };
  const summary = groupSummarySchema.parse({ ...raw, members: counts });
  return {
    summary,
    config: configSchema.parse(raw.config),
    members,
    history: z.array(historyItemSchema).parse(raw.history ?? []),
    autoRemove: raw.autoRemove ? autoRemoveSchema.parse(raw.autoRemove) : null,
    // Campo novo e opcional: se vier fora do contrato, o bloco some, mas o resto do grupo continua abrindo.
    adhesion: adhesionSummarySchema.nullable().catch(null).parse(raw.adhesion ?? null),
    resendAll: resendAllSchema.nullable().catch(null).parse(raw.resendAll ?? null),
  };
}

export async function getVipGroupHealth(contractorUserId: string): Promise<VipGroupDetailHealth> {
  const res = await api.get(`/${enc(contractorUserId)}/detail`);
  return parseVipDetail(res.data);
}

export async function saveVipGroupConfig(contractorUserId: string, input: Partial<VipGroupConfig>): Promise<VipGroupConfig> {
  const res = await api.put(`/${enc(contractorUserId)}/config`, input);
  return configSchema.parse(unwrapEnvelope(res.data));
}

export async function previewCallNearest(contractorUserId: string): Promise<CallPreview> {
  const res = await api.post(`/${enc(contractorUserId)}/call-nearest/preview`);
  return previewSchema.parse(unwrapEnvelope(res.data));
}

/**
 * Envia os convites. `providerGlobalIds` NUNCA vai vazio: vazio significa "a leva inteira da prévia" na API,
 * e quem desmarcou todo mundo não pode disparar nada.
 */
export async function callNearest(contractorUserId: string, providerGlobalIds: string[]): Promise<CallResult> {
  if (providerGlobalIds.length === 0) throw new Error("Nenhuma pessoa marcada para convidar.");
  const res = await api.post(`/${enc(contractorUserId)}/call-nearest`, { providerGlobalIds });
  return callResultSchema.parse(unwrapEnvelope(res.data));
}

/** "Reenviar convite": manda de novo o WhatsApp com o link e o push a quem está como convidado. */
export async function resendVipInvite(contractorUserId: string, providerGlobalId: string): Promise<void> {
  await api.post(`/${enc(contractorUserId)}/invites/${enc(providerGlobalId)}/resend`);
}

/** "Reenviar convite para todos": começa o envio aos poucos (o primeiro lote sai na hora). */
export async function startResendAll(contractorUserId: string): Promise<ResendAllStart> {
  const res = await api.post(`/${enc(contractorUserId)}/invites/resend-all`);
  return resendAllStartSchema.parse(unwrapEnvelope(res.data));
}

export async function stopResendAll(contractorUserId: string): Promise<void> {
  await api.delete(`/${enc(contractorUserId)}/invites/resend-all`);
}

/**
 * "Sincronizar o grupo" (D2): SÓ LÊ o grupo, pela rota nova `/group-sync` (API #764). A rota antiga
 * `/sync` é outra coisa: ela COLOCA no grupo quem está fora, e não pode ser chamada daqui.
 */
export async function readVipGroup(contractorUserId: string): Promise<GroupSummary | null> {
  const res = await api.post(`/${enc(contractorUserId)}/group-sync`);
  const parsed = groupSummarySchema.safeParse(unwrapEnvelope(res.data));
  return parsed.success ? parsed.data : null;
}

export const defaultPhonesResultSchema = z.object({
  added: z.number(),
  /** Números (mascarados) que não apareceram no grupo logo depois do pedido; podem ter recebido só o convite. */
  notAdded: z.array(z.string()).default([]),
  /** Mensagem da Z-API quando o pedido de adicionar deu erro (números mascarados). */
  error: z.string().nullable().optional(),
});
export type DefaultPhonesResult = z.infer<typeof defaultPhonesResultSchema>;

/**
 * "Colocar os números padrão que faltam": rota nova `POST /:id/default-phones` (API #764). A `apply-details`
 * antiga só PROMOVE a admin quem já está no grupo; não coloca quem falta.
 */
export async function addDefaultPhones(contractorUserId: string): Promise<DefaultPhonesResult> {
  const res = await api.post(`/${enc(contractorUserId)}/default-phones`);
  return defaultPhonesResultSchema.parse(unwrapEnvelope(res.data));
}

/** Código do erro da API (`{ error: { code } }`), para tratar 409 `ZAPI_DISCONNECTED` e `VIP_KEY_OFF`. */
export function vipErrorCode(e: unknown): string | null {
  if (!axios.isAxiosError(e)) return null;
  const code = (e.response?.data as { error?: { code?: unknown } } | undefined)?.error?.code;
  return typeof code === "string" ? code : null;
}
