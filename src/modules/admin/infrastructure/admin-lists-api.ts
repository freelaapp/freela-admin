/**
 * As rotas leves das listas do Admin (contrato das listas, 5.1 a 5.3): sino, relatórios de
 * freelancers, seletor de empresa, contatos por lote e o detalhe de uma empresa; e as listas em
 * páginas de Pagamentos e de Todos os repasses (5.4), de Avaliações (5.5), de Freelancers e Usuários (5.8)
 * e do extrato do Financeiro com as somas (5.9); as planilhas que saem da API (2.7); e a busca do topo (5.12).
 */
import { z } from "zod";

import { filenameFromDisposition } from "@/lib/download-blob";
import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import { adminListPageSchema, type AdminListPage } from "@/modules/shared/domain/server-list";
import type { ContractorItem, FinanceTransaction, ProviderItem, UserItem } from "./admin-api";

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

// ─── Pagamentos e repasses (uma página por vez) ─────────────────────────────

const paymentRowSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  status: z.string(),
  method: z.string().nullable(),
  provider: z.string().nullable(),
  amountInCents: z.number(),
  /** 0 ou nulo = sem separação entre serviço e taxa. */
  serviceAmountInCents: z.number().nullable(),
  correlationId: z.string(),
  vacancyId: z.string().nullable(),
  /** Empresa da vaga (Bares e Restaurantes). Nula sem vaga ou em vaga do Casa. */
  companyName: z.string().nullable(),
});
export type PaymentRow = z.infer<typeof paymentRowSchema>;

const repasseRowSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  confirmedAt: z.string().nullable(),
  /** "Pago por fora" segue `COMPLETED`; é o bloco `paidExternally` que troca o selo. */
  status: z.string(),
  amountInCents: z.number(),
  vacancyId: z.string(),
  vacancyTitle: z.string().nullable(),
  providerGlobalId: z.string(),
  freelancerName: z.string().nullable(),
  failureReason: z.string().nullable(),
  /** Falhou antes da conta por falta de chave Pix: R$ 0,00 na linha, mas o valor é devido. */
  missingPixKey: z.boolean(),
  paidExternally: z
    .object({
      at: z.string(),
      amountPaidInCents: z.number(),
      reason: z.string(),
      proof: z.string().nullable(),
      adminName: z.string().nullable(),
    })
    .nullable(),
});
export type RepasseRow = z.infer<typeof repasseRowSchema>;

export interface FinanceListParams {
  limit: number;
  cursor?: string;
  q?: string;
  status?: string;
}

export async function getPaymentsPage(
  params: FinanceListParams & { method?: string; from?: string; to?: string },
  signal?: AbortSignal,
): Promise<AdminListPage<PaymentRow>> {
  const res = await api.get(`${BR}/lists/payments`, { params, signal });
  return adminListPageSchema(paymentRowSchema).parse(res.data);
}

export async function getRepassesPage(
  params: FinanceListParams,
  signal?: AbortSignal,
): Promise<AdminListPage<RepasseRow>> {
  const res = await api.get(`${BR}/lists/repasses`, { params, signal });
  return adminListPageSchema(repasseRowSchema).parse(res.data);
}

// ─── Avaliações ─────────────────────────────────────────────────────────────

const feedbackSideSchema = z.object({
  name: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  companyName: z.string().nullable(),
  jobTitle: z.string().nullable(),
  city: z.string().nullable(),
  uf: z.string().nullable(),
});
const feedbackRowSchema = z.object({
  id: z.string(),
  jobId: z.string(),
  createdAt: z.string(),
  /** Quem ESCREVEU: `PROVIDER` (freelancer) ou `CONTRACTOR` (empresa). */
  role: z.string(),
  rating: z.number(),
  comment: z.string().nullable(),
  authorId: z.string(),
  vacancyTitle: z.string().nullable(),
  author: feedbackSideSchema,
  target: feedbackSideSchema.nullable(),
  scores: z.object({
    punctuality: z.number().nullable(),
    instructions: z.number().nullable(),
    courtesy: z.number().nullable(),
    rehire: z.number().nullable(),
    system: z.number().nullable(),
  }),
});
export type FeedbackRow = z.infer<typeof feedbackRowSchema>;

const contact = { email: z.string().nullable(), phone: z.string().nullable() };
const feedbackDetailSchema = feedbackRowSchema.extend({
  author: feedbackSideSchema.extend(contact),
  target: feedbackSideSchema.extend(contact).nullable(),
});
export type FeedbackDetail = z.infer<typeof feedbackDetailSchema>;

const receivedSchema = z.object({ count: z.number(), sum: z.number(), average: z.number().nullable() });
const feedbackCountersSchema = z.object({
  total: z.number(),
  byRating: z.array(z.object({ rating: z.number(), count: z.number() })),
  /** Nota RECEBIDA por cada lado, sempre da base inteira. */
  received: z.object({ freelancers: receivedSchema, contractors: receivedSchema }),
});
export type FeedbackCounters = z.infer<typeof feedbackCountersSchema>;

export async function getFeedbacksPage(
  params: { limit: number; cursor?: string; q?: string; sort?: string; rating?: string; role?: string },
  signal?: AbortSignal,
): Promise<AdminListPage<FeedbackRow>> {
  const res = await api.get(`${BR}/lists/feedbacks`, { params, signal });
  return adminListPageSchema(feedbackRowSchema).parse(res.data);
}

export async function getFeedbackCounters(
  params: { role?: string; q?: string },
  signal?: AbortSignal,
): Promise<FeedbackCounters> {
  const res = await api.get(`${BR}/lists/feedbacks/counters`, { params, signal });
  return feedbackCountersSchema.parse(res.data.data);
}

/** A avaliação com o contato dos dois lados, lido só ao abrir. */
export async function getFeedbackDetail(id: string, signal?: AbortSignal): Promise<FeedbackDetail> {
  const res = await api.get(`${BR}/feedbacks/${encodeURIComponent(id)}`, { signal });
  return feedbackDetailSchema.parse(res.data.data);
}

// ─── Empresas (lista em páginas, contadores e planilha) ─────────────────────

const contractorRowSchema = z.object({
  id: z.string(),
  userId: z.string(),
  companyName: z.string().nullable(),
  contactName: z.string().nullable(),
  contactPhone: z.string().nullable(),
  accountPhone: z.string().nullable(),
  city: z.string().nullable(),
  uf: z.string().nullable(),
  segment: z.string().nullable(),
  isActive: z.boolean(),
  createdAt: z.string(),
  /** Serviços concluídos. */
  jobs: z.number(),
  /** Média do valor da vaga nesses serviços, em centavos. */
  ticketMedio: z.number().nullable(),
  avaliacao: z.number().nullable(),
  // Blocos que a tela só repassa: o formato é o de `ContractorItem`.
  referredByConsultant: z.custom<ContractorItem["referredByConsultant"]>(),
  referredByPartnership: z.custom<ContractorItem["referredByPartnership"]>(),
  signupOrigin: z.custom<ContractorItem["signupOrigin"]>(),
  billingMode: z.custom<ContractorItem["billingMode"]>(),
  billingModeLabel: z.string().optional(),
  billingModeSince: z.string().nullable().optional(),
  billingStanding: z.custom<ContractorItem["billingStanding"]>(),
  isGrandesRedes: z.boolean(),
});
/** Sem CNPJ, CPF, endereço nem e-mails: esses (e o aceite dos termos) a tela lê no detalhe. */
export type ContractorRow = z.infer<typeof contractorRowSchema>;

const contractorCountersSchema = z.object({
  total: z.number(),
  /** null = chave dos termos desligada: a tela não mostra o filtro. */
  termsPending: z.number().nullable(),
  byUf: z.array(z.object({ uf: z.string(), count: z.number() })),
});
export type ContractorCounters = z.infer<typeof contractorCountersSchema>;

export async function getContractorsPage(
  params: { limit: number; cursor?: string; q?: string; sort?: string; uf?: string; termsPending?: string },
  signal?: AbortSignal,
): Promise<AdminListPage<ContractorRow>> {
  const res = await api.get(`${BR}/lists/contractors`, { params, signal });
  return adminListPageSchema(contractorRowSchema).parse(res.data);
}

export async function getContractorCounters(signal?: AbortSignal): Promise<ContractorCounters> {
  const res = await api.get(`${BR}/lists/contractors/counters`, { signal });
  return contractorCountersSchema.parse(res.data.data);
}

// ─── Freelancers e Usuários (uma página por vez) ────────────────────────────

const freelancerRowSchema = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  jobTitle: z.string().nullable(),
  services: z.array(z.string()),
  /** A apresentação, mostrada em "Ver perfil". */
  bio: z.string().nullable(),
  city: z.string().nullable(),
  uf: z.string().nullable(),
  isActive: z.boolean(),
  banned: z.boolean(),
  accountStatus: z.enum(["ACTIVE", "BANNED", "DELETION_REQUESTED", "PROFILE_INACTIVE"]),
  suspension: z.object({ endsAt: z.string().nullable(), requiresConversation: z.boolean() }).nullable(),
  providerGlobalId: z.string().nullable(),
  /** Criação do perfil de Bares e Restaurantes: é por ela que a lista ordena. */
  createdAt: z.string(),
  /** Criação da conta: é a data de "Cadastro" que a tela mostra. */
  userCreatedAt: z.string(),
  trabalhos: z.number(),
  avaliacao: z.number().nullable(),
  score: z.number(),
  lowPriority: z.boolean(),
  lowPrioritySince: z.string().nullable(),
  // Blocos que a tela só repassa: o formato é o de `ProviderItem`.
  signupOrigin: z.custom<ProviderItem["signupOrigin"]>(),
  orientationStatus: z.custom<ProviderItem["orientationStatus"]>(),
});
export type FreelancerRow = z.infer<typeof freelancerRowSchema>;

const userRowSchema = z.object({
  id: z.string(),
  /** Nulo em conta que só tem telefone. */
  email: z.string().nullable(),
  name: z.string().nullable(),
  phone: z.string().nullable(),
  isActive: z.boolean(),
  emailConfirmed: z.boolean(),
  status: z.string(),
  deletionFeedback: z.string().nullable(),
  deletionRequestedAt: z.string().nullable(),
  deletionScheduledAt: z.string().nullable(),
  deletedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  referredByConsultant: z.custom<UserItem["referredByConsultant"]>(),
  referredByPartnership: z.custom<UserItem["referredByPartnership"]>(),
  signupOrigin: z.custom<UserItem["signupOrigin"]>(),
});
export type UserRow = z.infer<typeof userRowSchema>;

export async function getFreelancersPage(
  params: {
    limit: number;
    cursor?: string;
    q?: string;
    sort?: string;
    uf?: string;
    city?: string;
    service?: string;
    status?: string;
    orientation?: string;
    priority?: string;
  },
  signal?: AbortSignal,
): Promise<AdminListPage<FreelancerRow>> {
  const res = await api.get(`${BR}/lists/freelancers`, { params, signal });
  return adminListPageSchema(freelancerRowSchema).parse(res.data);
}

/** `status` ausente = a base viva (tudo menos as excluídas). */
export async function getUsersPage(
  params: { limit: number; cursor?: string; q?: string; sort?: string; status?: string },
  signal?: AbortSignal,
): Promise<AdminListPage<UserRow>> {
  const res = await api.get(`${BR}/lists/users`, { params, signal });
  return adminListPageSchema(userRowSchema).parse(res.data);
}

// ─── Planilhas pela API (com registro de quem baixou) ───────────────────────

const CONTRACTOR_EXPORT_PARAMS = ["uf", "termsPending", "q", "sort"] as const;
const FREELANCER_EXPORT_PARAMS = ["uf", "city", "service", "status", "orientation", "priority", "q", "sort"] as const;

export type ExportContractorsParams = Partial<Record<(typeof CONTRACTOR_EXPORT_PARAMS)[number], string>>;
export type ExportFreelancersParams = Partial<Record<(typeof FREELANCER_EXPORT_PARAMS)[number], string>>;

export interface ExportFile {
  blob: Blob;
  filename: string;
}

/**
 * O arquivo sai da API, em fluxo e sem o limite de tempo do cliente. Vão só os parâmetros
 * conhecidos: a rota recusa (400) qualquer outro, inclusive `limit` e `cursor`. O erro sobe como
 * veio (o `ExportButton` lê o corpo em Blob).
 */
async function downloadExport(
  list: "contractors" | "freelancers",
  accepted: readonly string[],
  filters: Record<string, unknown>,
  fileBase: string,
  signal: AbortSignal,
): Promise<ExportFile> {
  const params = Object.fromEntries(accepted.filter((name) => filters[name]).map((name) => [name, filters[name]]));
  const res = await api.get(`${BR}/lists/${list}/export.csv`, { params, signal, timeout: 0, responseType: "blob" });
  // O CORS da API não expõe o `Content-Disposition`: sem ele, o nome é o mesmo, dado aqui.
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  return {
    blob: res.data as Blob,
    filename: filenameFromDisposition(res.headers?.["content-disposition"], `${fileBase}-${today}.csv`),
  };
}

export const exportContractors = (filters: ExportContractorsParams, signal: AbortSignal) =>
  downloadExport("contractors", CONTRACTOR_EXPORT_PARAMS, filters, "empresas", signal);

export const exportFreelancers = (filters: ExportFreelancersParams, signal: AbortSignal) =>
  downloadExport("freelancers", FREELANCER_EXPORT_PARAMS, filters, "freelancers", signal);

// ─── Extrato do Financeiro (uma página por vez, e as somas) ─────────────────

/** Todo campo que a tela e o detalhe da vaga usam: o que ficar fora do schema some da linha. */
const transactionSchema = z.object({
  id: z.string(),
  type: z.enum(["entrada", "saida", "estorno"]),
  kind: z.string(),
  amountInCents: z.number(),
  status: z.string(),
  provider: z.string().nullable(),
  method: z.string().nullable(),
  vacancyId: z.string().nullable(),
  reference: z.string().nullable(),
  createdAt: z.string(),
  /** Quem pagou (entrada), recebeu (saída) ou a quem foi devolvido (estorno). */
  party: z.string().nullable(),
  /** `false` no faturado (venda, não caixa). */
  isCash: z.boolean(),
  label: z.string().nullable(),
  vacancy: z
    .object({
      id: z.string(),
      module: z.string(),
      serviceType: z.string().nullable(),
      date: z.string().nullable(),
      contractorName: z.string().nullable(),
      providerName: z.string().nullable(),
      baseAmountInCents: z.number().nullable(),
      freelancerAmountInCents: z.number().nullable(),
      platformRevenueInCents: z.number().nullable(),
    })
    .nullable(),
});

const countedSchema = z.object({ count: z.number(), amountInCents: z.number() });
const transactionTotalsSchema = z.object({
  count: z.number(),
  settledIn: z.number(),
  settledOut: z.number(),
  refunds: z.number(),
  unsettledCount: z.number(),
  invoiced: countedSchema,
  invoiceCredit: countedSchema,
  paidPlans: countedSchema,
  paidPlansNotActivated: countedSchema,
});
export type TransactionTotals = z.infer<typeof transactionTotalsSchema>;

export interface TransactionFilters {
  /** Instante ISO com o fuso: o dia solto seria lido como meia-noite UTC. */
  from?: string;
  to?: string;
  type?: string;
  kind?: string;
  vacancyId?: string;
  q?: string;
}

const TRANSACTIONS_PATH = `${BR}/lists/finance-transactions`;

export async function getTransactionsPage(
  params: TransactionFilters & { limit: number; cursor?: string; sort?: string },
  signal?: AbortSignal,
): Promise<AdminListPage<FinanceTransaction>> {
  const res = await api.get(TRANSACTIONS_PATH, { params, signal });
  return adminListPageSchema(transactionSchema).parse(res.data);
}

/** As somas de tudo o que os filtros pegam, não só da página. */
export async function getTransactionTotals(params: TransactionFilters, signal?: AbortSignal): Promise<TransactionTotals> {
  const res = await api.get(`${TRANSACTIONS_PATH}/totals`, { params, signal });
  return transactionTotalsSchema.parse(res.data.data);
}

/**
 * Todas as movimentações de uma vaga, da mais antiga para a mais nova, sem período nem tipo.
 * Segue o cursor até o fim: extrato pela metade engana.
 */
export async function getVacancyTransactions(vacancyId: string, signal?: AbortSignal): Promise<FinanceTransaction[]> {
  const all: FinanceTransaction[] = [];
  let cursor: string | null = null;
  do {
    const page: AdminListPage<FinanceTransaction> = await getTransactionsPage(
      { limit: 100, sort: "createdAt", vacancyId, ...(cursor ? { cursor } : {}) },
      signal,
    );
    all.push(...page.data);
    cursor = page.page.nextCursor;
  } while (cursor);
  return all;
}

// ─── Busca do topo (5.12) ───────────────────────────────────────────────────

const searchHits = z.array(z.object({ id: z.string(), title: z.string(), subtitle: z.string().nullable() }));
const searchGroup = z.enum(["contractors", "freelancers", "vacancies", "users"]);
const searchSchema = z.object({
  data: z.object({ contractors: searchHits, freelancers: searchHits, vacancies: searchHits, users: searchHits }),
  /** Grupos que este admin não pode ver. */
  hidden: z.array(searchGroup),
});
export type AdminSearchResponse = z.infer<typeof searchSchema>;
export type AdminSearchGroup = z.infer<typeof searchGroup>;
export type AdminSearchHit = z.infer<typeof searchHits>[number];

export async function getAdminSearch(q: string, signal?: AbortSignal): Promise<AdminSearchResponse> {
  const res = await api.get(`${BR}/search`, { params: { q }, signal });
  return searchSchema.parse(res.data);
}
