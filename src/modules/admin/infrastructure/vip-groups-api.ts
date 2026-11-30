import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * Cliente da seção "Grupos VIP" (`/v1/admin/vip-groups`). Respostas em
 * `{ data }`; erros em `{ error: { code, message } }`. Espelha o controller
 * `src/shared/vip-groups/adapters/http/vip-groups-admin.controller.ts` do api.
 */
const api = createAuthedClient("/v1/admin/vip-groups");

export type VipGroupStatus = "NONE" | "PENDING" | "ACTIVE" | "FAILED";
export type VipMemberWhatsappState = "PENDING" | "IN_GROUP" | "INVITED" | "FAILED" | "REMOVE_PENDING";
export type VipMemberSource = "FUNNEL" | "TEAM";

export interface VipStoreSummary {
  contractorUserId: string;
  storeName: string;
  /** Id do grupo (API ≥ 2026-11-29; ausente/null = loja sem grupo). Lojas do mesmo grupo repetem o id. */
  groupId?: string | null;
  /** Todas as lojas do grupo desta linha (API ≥ 2026-11-29). Vazio/ausente = sem grupo. */
  groupStores?: Array<{ contractorUserId: string; storeName: string }>;
  status: VipGroupStatus;
  groupJid: string | null;
  groupName: string | null;
  lastError: string | null;
  activeMembers: number;
  pendingAdd: number;
  pendingRemove: number;
  /** Bot no grupo (API ≥ 2026-09-23). Ausente/null = não conferido ou loja sem grupo. */
  botInGroup?: boolean | null;
}

export interface VipStoreGroup {
  id: string;
  /** Loja principal do grupo. */
  contractorUserId: string;
  /** Todas as lojas do grupo, principal primeiro (API ≥ 2026-11-29). */
  storeUserIds?: string[];
  groupJid: string | null;
  groupName: string;
  status: Exclude<VipGroupStatus, "NONE">;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Resultado de descrição + admins ao criar/aplicar (API ≥ 2026-11-28). */
export interface VipGroupDetails {
  /** Avisos em português (ex.: não consegui trocar a descrição). Vazio = tudo certo. */
  warnings: string[];
  description: string;
  /** Preenchido só se a descrição não pôde ser aplicada: a equipe cola no grupo. */
  manualDescription: string | null;
  admins: string[];
}

export interface VipEnsureResult {
  group: VipStoreGroup;
  /** `null` = grupo já existia (nada foi reaplicado). */
  details: VipGroupDetails | null;
}

export interface VipDeleteResult {
  removedMembers: number;
  botLeft: boolean;
  warning: string | null;
}

export interface VipDescriptionTemplate {
  template: string;
  isDefault: boolean;
  defaultTemplate?: string;
  variables?: string[];
}

export interface VipGroupMember {
  id: string;
  groupId: string;
  providerGlobalId: string;
  source: VipMemberSource;
  addedByAdminId: string | null;
  whatsappState: VipMemberWhatsappState;
  lastError: string | null;
  removedAt: string | null;
  createdAt: string;
  updatedAt: string;
  name: string | null;
  city: string | null;
  /** Completo para VIP_ADMIN/super-admin; `•••• 1234` para os demais. */
  phone: string | null;
  /** `false` = freela banido/desativado; exibir aviso, não some da lista. */
  providerActive: boolean;
}

export interface VipStoreDetail {
  contractorUserId: string;
  storeName: string | null;
  group: VipStoreGroup | null;
  members: VipGroupMember[];
  pendingRemovals: VipGroupMember[];
}

export interface VipProviderSearchItem {
  providerGlobalId: string;
  name: string | null;
  city: string | null;
  phoneMasked: string | null;
}

export interface VipSyncResult {
  attempted: number;
  added: number;
  failed: number;
  /** Convites enviados que ainda não aparecem no grupo (API de 30/11 em diante). */
  invited?: number;
  /** Quem já tinha sido convidado e apareceu no grupo agora. */
  confirmed?: number;
}

const enc = encodeURIComponent;

export async function getVipGroups(search?: string): Promise<VipStoreSummary[]> {
  const term = search?.trim();
  const res = await api.get("", { params: term ? { search: term } : {} });
  return res.data.data ?? [];
}

export async function searchVipGroupProviders(search: string): Promise<VipProviderSearchItem[]> {
  const res = await api.get("/providers", { params: { search } });
  return res.data.data ?? [];
}

export async function getVipGroupDetail(contractorUserId: string): Promise<VipStoreDetail> {
  const res = await api.get(`/${enc(contractorUserId)}/members`);
  return res.data.data;
}

/** `adminPhones` vazio = a API usa os números padrão da tela de grupos. */
export async function ensureVipGroup(contractorUserId: string, adminPhones: string[] = []): Promise<VipEnsureResult> {
  const res = await api.post(`/${enc(contractorUserId)}/ensure`, { adminPhones });
  return { group: res.data.data, details: res.data.details ?? null };
}

export interface CreateVipGroupInput {
  /** 1 a 20 lojas Grandes Redes; a primeira é a principal. */
  contractorUserIds: string[];
  /** Vazio = "VIP <loja>" ou "VIP A + B". */
  groupName?: string;
  adminPhones?: string[];
}

/** Novo grupo VIP de 1+ lojas (API ≥ 2026-11-29). */
export async function createVipGroup(input: CreateVipGroupInput): Promise<VipEnsureResult> {
  const res = await api.post("", input);
  return { group: res.data.data, details: res.data.details ?? null };
}

export async function addVipGroupStore(contractorUserId: string, storeContractorUserId: string): Promise<VipStoreGroup> {
  const res = await api.post(`/${enc(contractorUserId)}/stores`, { storeContractorUserId });
  return res.data.data;
}

export async function removeVipGroupStore(contractorUserId: string, storeUserId: string): Promise<VipStoreGroup> {
  const res = await api.delete(`/${enc(contractorUserId)}/stores/${enc(storeUserId)}`);
  return res.data.data;
}

export async function applyVipGroupDetails(contractorUserId: string, adminPhones: string[] = []): Promise<VipGroupDetails> {
  const res = await api.post(`/${enc(contractorUserId)}/apply-details`, { adminPhones });
  return res.data.data;
}

/** Só super-admin. `confirmName` = nome do grupo digitado pela pessoa. */
export async function deleteVipGroup(contractorUserId: string, confirmName: string): Promise<VipDeleteResult> {
  const res = await api.delete(`/${enc(contractorUserId)}`, { data: { confirmName } });
  return res.data.data;
}

export async function getVipDescriptionTemplate(): Promise<VipDescriptionTemplate> {
  const res = await api.get("/description-template");
  return res.data.data;
}

/** `template` vazio volta ao modelo padrão. */
export async function saveVipDescriptionTemplate(template: string): Promise<VipDescriptionTemplate> {
  const res = await api.put("/description-template", { template });
  return res.data.data;
}

export async function syncVipGroup(contractorUserId: string): Promise<VipSyncResult> {
  const res = await api.post(`/${enc(contractorUserId)}/sync`);
  return res.data.data;
}

export async function addVipGroupMember(contractorUserId: string, providerGlobalId: string): Promise<VipGroupMember> {
  const res = await api.post(`/${enc(contractorUserId)}/members`, { providerGlobalId });
  return res.data.data;
}

export async function removeVipGroupMember(contractorUserId: string, providerGlobalId: string): Promise<VipGroupMember> {
  const res = await api.delete(`/${enc(contractorUserId)}/members/${enc(providerGlobalId)}`);
  return res.data.data;
}

export async function markVipMemberRemovedOnWhatsapp(
  contractorUserId: string,
  providerGlobalId: string,
): Promise<VipGroupMember> {
  const res = await api.post(`/${enc(contractorUserId)}/members/${enc(providerGlobalId)}/removed-on-whatsapp`);
  return res.data.data;
}
