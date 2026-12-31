import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import { CREATE_BLOCK_TIMEOUT_MS } from "../domain/network-setup";
import type { OfferFields } from "../domain/plan-display";

const networksApi = createAuthedClient("/v1/admin/networks");

// ─── Tipos (espelham admin-network-setup.service.ts da API) ─────────────────

export type OwnerEligibility = "ELIGIBLE" | "ALREADY_OWNER" | "STORE_IN_OTHER_NETWORK";

export interface OwnerCandidate {
  storeId: string;
  contractorUserId: string;
  name: string;
  displayName: string;
  cnpj: string | null;
  city: string | null;
  uf: string | null;
  contact: { email: string | null; phone: string | null };
  plan: OfferFields & { code: string; status: string | null; hasMultiStore: boolean };
  eligibility: OwnerEligibility;
  ownedOrganizationId: string | null;
  organization: { id: string; name: string; isNetwork: boolean; storeCount: number };
}

export type CnpjVerdict = "READY" | "WARNING" | "BLOCKED";
export interface CnpjIssue {
  code: string;
  message: string;
  severity: "BLOCK" | "WARN";
}

export interface SuggestedAddress {
  zipCode: string | null;
  street: string | null;
  number: string | null;
  complement: string | null;
  neighborhood: string | null;
  city: string | null;
  uf: string | null;
}

export interface CnpjCheck {
  cnpj: string;
  valid: boolean;
  verdict: CnpjVerdict;
  issues: CnpjIssue[];
  receita: {
    status: "FOUND" | "NOT_FOUND" | "UNAVAILABLE";
    corporateName: string | null;
    tradeName: string | null;
    situation: string | null;
    city: string | null;
    uf: string | null;
  } | null;
  suggestion: (SuggestedAddress & { cityId: string | null }) | null;
  existing: Array<{
    scope: "INSIDE_NETWORK" | "OUTSIDE_NETWORK";
    storeId: string | null;
    companyName: string | null;
    storeName: string | null;
    organizationName: string | null;
  }>;
}

export interface NetworkFeeWaiver {
  endsAt: string;
  /** AAAA-MM-DD, último dia sem taxa (Brasília). */
  untilDate: string;
}

export interface NetworkStore extends OfferFields {
  storeId: string;
  contractorUserId: string;
  name: string;
  displayName: string;
  cnpj: string | null;
  city: string | null;
  uf: string | null;
  planCode: string;
  planStatus: string | null;
  feeWaiver: NetworkFeeWaiver | null;
  effectiveFeePercent: number;
  isMatriz: boolean;
  isActive: boolean;
  hasOwnLogin: boolean;
}

export interface NetworkDetail {
  organizationId: string;
  name: string;
  document: string | null;
  owner: OfferFields & {
    userId: string;
    storeId: string | null;
    displayName: string | null;
    planCode: string;
    hasMultiStore: boolean;
  };
  storeCount: number;
  stores: NetworkStore[];
}

export type SetOwnerResult = NetworkDetail & { created: boolean; warnings: string[] };

export interface UnitInput {
  cnpj: string;
  name: string;
  zipCode: string;
  street: string;
  number: string;
  complement?: string | null;
  neighborhood: string;
  city: string;
  uf: string;
  email?: string | null;
  phone?: string | null;
}

export interface UnitRowError {
  code: string;
  message: string;
  fields?: string[];
}

export type CreateUnitResult =
  | { index: number; cnpj: string; status: "CREATED"; storeId: string; name: string; warnings: string[] }
  | { index: number; cnpj: string; status: "ALREADY_IN_NETWORK"; storeId: string; name: string }
  | { index: number; cnpj: string; status: "FAILED"; error: UnitRowError };

export interface CreateUnitsResult {
  organizationId: string;
  results: CreateUnitResult[];
  summary: { created: number; alreadyInNetwork: number; failed: number };
}

export interface NetworkListStore {
  storeId: string;
  name: string;
  cnpj: string | null;
  city: string | null;
  uf: string | null;
  isActive: boolean;
  isMatriz: boolean;
}

export interface NetworkListItem extends OfferFields {
  organizationId: string;
  name: string;
  owner: { userId: string; name: string | null; email: string | null };
  planCode: string;
  storeCount: number;
  feeWaiver: { active: boolean; endsAt: string | null; untilDate: string | null };
  stores: NetworkListStore[];
}

export interface NetworkList {
  items: NetworkListItem[];
  page: number;
  pageSize: number;
  total: number;
}

// ─── Funções ────────────────────────────────────────────────────────────────

export async function searchOwnerCandidates(search: string): Promise<OwnerCandidate[]> {
  const res = await networksApi.get("/owner-candidates", { params: { search } });
  return res.data.data;
}

export async function checkCnpj(input: { cnpj: string; organizationId?: string }): Promise<CnpjCheck> {
  const res = await networksApi.post("/cnpj-check", input);
  return res.data.data;
}

export async function setNetworkOwner(input: {
  ownerUserId: string;
  name?: string;
  confirmOwnerWithoutMultiStore?: boolean;
}): Promise<SetOwnerResult> {
  const res = await networksApi.post("", input);
  return res.data.data;
}

export async function createNetworkUnits(
  organizationId: string,
  input: { units: UnitInput[]; copyContactFromOwner: boolean },
): Promise<CreateUnitsResult> {
  // Cinco lojas podem levar ~52 s no servidor (Receita + mapa); o teto padrão de 30 s abortaria antes.
  const res = await networksApi.post(`/${organizationId}/units`, input, { timeout: CREATE_BLOCK_TIMEOUT_MS });
  return res.data.data;
}

export async function getNetworkDetail(organizationId: string): Promise<NetworkDetail> {
  const res = await networksApi.get(`/${organizationId}`);
  return res.data.data;
}

export async function listNetworks(params: { search?: string; page?: number; pageSize?: number }): Promise<NetworkList> {
  const res = await networksApi.get("", { params: { ...params, search: params.search || undefined } });
  return res.data.data;
}
