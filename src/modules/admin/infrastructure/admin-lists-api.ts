/**
 * As rotas leves das listas do Admin (contrato das listas, 5.1 a 5.3): sino, relatórios de
 * freelancers, seletor de empresa, contatos por lote e o detalhe de uma empresa.
 */
import { z } from "zod";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import type { ContractorItem } from "./admin-api";

const api = createAuthedClient("/v1");
const BR = "/bars-restaurants/admin";

// ─── Sino ───────────────────────────────────────────────────────────────────

const bellSchema = z.object({
  data: z.array(z.object({ id: z.string(), company: z.string().nullable(), title: z.string() })),
  truncated: z.boolean(),
});
export type OpenVacanciesBell = z.infer<typeof bellSchema>;

export async function getOpenVacanciesBell(): Promise<OpenVacanciesBell> {
  const res = await api.get(`${BR}/lists/open-vacancies-bell`);
  return bellSchema.parse(res.data);
}

// ─── Relatórios de freelancers ──────────────────────────────────────────────

const place = { city: z.string().nullable(), uf: z.string().nullable() };
const reportSchema = z.discriminatedUnion("by", [
  z.object({
    by: z.literal("top"),
    rows: z.array(
      z.object({
        providerId: z.string(),
        name: z.string().nullable(),
        ...place,
        completedJobs: z.number(),
        averageRating: z.number().nullable(),
      }),
    ),
    computedAt: z.string(),
  }),
  z.object({
    by: z.literal("city"),
    rows: z.array(z.object({ ...place, count: z.number() })),
    total: z.number(),
    computedAt: z.string(),
  }),
  z.object({
    by: z.literal("service"),
    rows: z.array(z.object({ service: z.string(), count: z.number() })),
    total: z.number(),
    computedAt: z.string(),
  }),
]);
export type FreelancersReport = z.infer<typeof reportSchema>;
export type FreelancersReportKind = FreelancersReport["by"];

export async function getFreelancersReport(by: FreelancersReportKind): Promise<FreelancersReport> {
  const res = await api.get(`${BR}/reports/freelancers`, { params: { by } });
  return reportSchema.parse(res.data);
}

// ─── Seletor de empresa ─────────────────────────────────────────────────────

/** `br` = Bares & Restaurantes; `casa` = Freela em Casa. */
export type ContractorProduct = "br" | "casa";

const optionSchema = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string(),
  contactName: z.string().nullable(),
  city: z.string().nullable(),
  uf: z.string().nullable(),
});
const optionsSchema = z.object({ data: z.array(optionSchema), hasMore: z.boolean() });
export type ContractorOption = z.infer<typeof optionSchema>;
export type ContractorOptions = z.infer<typeof optionsSchema>;

const OPTIONS_PATH: Record<ContractorProduct, string> = {
  br: `${BR}/lists/contractors/options`,
  casa: "/home-services/admin/lists/contractors/options",
};

export async function getContractorOptions(
  product: ContractorProduct,
  { q, ids, limit }: { q?: string; ids?: readonly string[]; limit?: number },
  signal?: AbortSignal,
): Promise<ContractorOptions> {
  const res = await api.get(OPTIONS_PATH[product], {
    params: {
      ...(q ? { q } : {}),
      ...(ids?.length ? { ids: ids.join(",") } : {}),
      ...(limit ? { limit } : {}),
    },
    signal,
  });
  return optionsSchema.parse(res.data);
}

// ─── Contatos por lote e detalhe ────────────────────────────────────────────

const contactSchema = z.object({
  id: z.string(),
  userId: z.string(),
  companyName: z.string().nullable(),
  contactName: z.string().nullable(),
  contactPhone: z.string().nullable(),
  contactEmail: z.string().nullable(),
  registrationEmail: z.string().nullable(),
  billingMode: z.string().nullable(),
  billingModeLabel: z.string().nullable(),
});
export type ContractorContact = z.infer<typeof contactSchema>;

/** Até 100 `contractors.id` por pedido. */
export const CONTACTS_BATCH = 100;

export async function getContractorContacts(ids: readonly string[]): Promise<ContractorContact[]> {
  const res = await api.get(`${BR}/lists/contractors/contacts`, { params: { ids: ids.join(",") } });
  return z.array(contactSchema).parse(res.data.data);
}

/** O item completo da lista de Empresas, para uma só. Aceita `contractors.id` ou `users.id`. */
export async function getAdminContractor(id: string): Promise<ContractorItem> {
  const res = await api.get(`${BR}/contractors/${encodeURIComponent(id)}`);
  return res.data.data;
}
