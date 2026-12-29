import { z } from "zod";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import { adminListPageSchema, type AdminListPage } from "@/modules/shared/domain/server-list";

// Os endpoints de parcerias vivem sob /v1/admins (shared kernel), e não sob a base
// de bares-restaurantes usada por `adminApi`. Mesma env + mesmo esquema de token.
// Espelha `consultants-api.ts`, sem os campos de auth/comissão do consultor.
const adminsRootApi = createAuthedClient("/v1/admins");

export interface PartnershipItem {
  id: string;
  name: string;
  code: string;
  city: string | null;
  uf: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  notes: string | null;
  isActive: boolean;
  referralsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePartnershipPayload {
  name: string;
  code?: string;
  city?: string;
  uf?: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  notes?: string;
}

export type UpdatePartnershipPayload = Partial<CreatePartnershipPayload> & {
  isActive?: boolean;
};

interface PartnershipModuleReport {
  vacanciesOpened: number;
  gmvCents: number;
}

export interface PartnershipReport {
  partner: { id: string; name: string; code: string };
  companiesRegistered: number;
  vacanciesOpened: number;
  gmvCents: number;
  byModule: {
    "bars-restaurants": PartnershipModuleReport;
    "home-services": PartnershipModuleReport;
  };
  generatedAt: string;
}

export async function getAdminPartnerships(): Promise<PartnershipItem[]> {
  const res = await adminsRootApi.get("/partnerships");
  return res.data.data;
}

export async function createAdminPartnership(
  payload: CreatePartnershipPayload,
): Promise<PartnershipItem> {
  const res = await adminsRootApi.post("/partnerships", payload);
  return res.data.data;
}

export async function updateAdminPartnership(
  id: string,
  payload: UpdatePartnershipPayload,
): Promise<PartnershipItem> {
  const res = await adminsRootApi.patch(`/partnerships/${id}`, payload);
  return res.data.data;
}

export async function getAdminPartnershipReport(
  id: string,
): Promise<PartnershipReport> {
  const res = await adminsRootApi.get(`/partnerships/${id}/report`);
  return res.data.data;
}

// ─── Quem clicou no anúncio, em páginas (CPF mascarado na lista) ───────────

const adLeadRowSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  /** CPF mascarado, ou o CNPJ inteiro. */
  documentMasked: z.string().nullable(),
  registered: z.boolean(),
  source: z.string(),
  clicksCount: z.number(),
  advertisementTitle: z.string().nullable(),
  firstClickedAt: z.string(),
  lastClickedAt: z.string(),
});
export type AdLeadRow = z.infer<typeof adLeadRowSchema>;
const adLeadsPageSchema = adminListPageSchema(adLeadRowSchema);
const adLeadSchema = z.object({ cpf: z.string().nullable(), cnpj: z.string().nullable() });

export async function getAdLeadsPage(params: {
  partnershipId: string;
  limit: number;
  cursor?: string;
  q?: string;
  registered?: string;
  source?: string;
}): Promise<AdminListPage<AdLeadRow>> {
  const res = await adminsRootApi.get("/lists/ad-leads", { params });
  return adLeadsPageSchema.parse(res.data);
}

/** Os documentos inteiros de UM contato. */
export async function getAdLead(id: string): Promise<{ cpf: string | null; cnpj: string | null }> {
  const res = await adminsRootApi.get(`/lists/ad-leads/${id}`);
  return adLeadSchema.parse(res.data.data);
}

export default adminsRootApi;
