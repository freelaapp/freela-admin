import type { AdminArrivalSignal } from "./arrival-signal.types";
import type { ContractorSaveLocation } from "./address-review-api";
import type { DashboardRatio, DashboardValidVacancies } from "./dashboard-api";
import type { TermsAcceptanceAdminView } from "./contractor-terms-api";
import { isAxiosError } from "axios";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import type { OrientationStatus } from "./orientation-api";
import type { ApproveOnBehalfBody, ReserveApprovalRequest } from "./reserve-approvals-api";
import type { RotationView } from "./rotation-api";
import type { VacancyNfseInvoice } from "./vacancy-documents-api";
import type { VacancyOps } from "./vacancy-ops-api";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

const adminApi = createAuthedClient("/v1/bars-restaurants/admin");

// ─── Metrics ────────────────────────────────────────────────────────────────

export interface AdminMetrics {
  totalFreelancers: number;
  activeFreelancers: number;
  newFreelancersThisMonth: number;
  freelancersByRole: { role: string; count: number }[];
  totalCompanies: number;
  activeCompanies: number;
  newCompaniesThisMonth: number;
  topCompanies: { id: string; name: string; jobCount: number }[];
  openVacancies: number;
  closedVacancies: number;
  cancelledVacancies: number;
  /** Vagas criadas nos últimos 30 dias que fecharam todos os slots. Opcional
   * enquanto a API antiga (sem o campo) ainda pode estar no ar. */
  vacanciesFilled30d?: number;
  /** Vagas criadas nos últimos 30 dias que expiraram sem preencher. */
  vacanciesExpiredUnfilled30d?: number;
  /** Concluídas sobre vagas válidas em 30 dias, a conta do dashboard (API de 28/12/2026). */
  validVacancies30d?: DashboardValidVacancies;
  /** Vagas criadas desde o início real da operação (go-live). */
  vacanciesCreatedSinceLaunch?: number;
  /** Dessas, as que tiveram desfecho sem serviço concluído. */
  vacanciesNotCompletedSinceLaunch?: number;
  /** Data de corte do go-live (YYYY-MM-DD). */
  launchDate?: string;
  scheduledJobs: number;
  /**
   * Serviços iniciados e não encerrados (Empresa). Com `inProgressShiftEndedJobs` na resposta
   * (chave `ADMIN_VACANCY_OPS_ENABLED` da API), conta só o turno que ainda não acabou.
   */
  inProgressJobs: number;
  /**
   * Serviços iniciados com o turno já acabado, de qualquer dia, esperando a empresa (ou o suporte)
   * confirmar (Empresa). Só com a chave; `inProgressJobs` + este = o `inProgressJobs` de antes.
   */
  inProgressShiftEndedJobs?: number;
  completedJobs: number;
  cancelledJobs: number;
  jobsByCity: { city: string; count: number }[];
  jobsByMonth: { month: string; count: number }[];
  pendingCandidacies: number;
  acceptedCandidacies: number;
  rejectedCandidacies: number;
  totalUsers: number;
  /** LEGADO — só status da conta (não banida / não em exclusão). NÃO mede uso:
   * a base tem muita conta herdada. Para "quem realmente usa", ver `activeUsers6m`. */
  activeUsers: number;
  newUsersThisMonth: number;
  /** Usuários com MOVIMENTAÇÃO real na janela recente (6 meses), separados em
   * freelancers e contratantes. Opcional durante a janela de deploy da API. */
  activeUsers6m?: ActiveUsers6m;
  totalFeedbacks: number;
  averageRating: number | null;
  /** Avaliações contratante→freelancer (recebidas pelos freelancers),
   * BR+Casa, desde o go-live. Opcional durante janela de deploy da API. */
  feedbacksReceivedByProviders?: { count: number; averageRating: number | null };
  /** Avaliações freelancer→contratante (recebidas pelos contratantes). */
  feedbacksReceivedByContractors?: { count: number; averageRating: number | null };
  totalRevenue: number;
  pendingRepasses: number;
  completedRepasses: number;
  /** Listas completas (sempre, ignora o filtro ativo) para popular os dropdowns. */
  filterOptions: { cities: string[]; roles: string[] };
  /** Os 8 indicadores do painel simplificado (PMO). Opcional enquanto a API
   * antiga (sem o bloco) ainda puder estar no ar. */
  simplified?: SimplifiedDashboard;
  /** Janela de tempo que a API realmente aplicou (a barra de período pode ter
   * caído no default se o pedido veio inválido). Opcional na janela de deploy. */
  period?: ResolvedPeriod;
  /** Quebra Empresa × Casa dos KPIs detalhados. Os campos de topo
   * (openVacancies, completedJobs…) continuam sendo o número de EMPRESA. */
  byModule?: AdminMetricsByModule;
}

/** Presets da barra de período do dashboard. */
export type AdminMetricsPeriodPreset =
  | "today"
  | "yesterday"
  | "7d"
  | "30d"
  | "90d"
  | "this_month"
  | "last_month"
  | "custom";

/** Janela aplicada pela API: `start` inclusivo, `end` exclusivo. */
export interface ResolvedPeriod {
  preset: AdminMetricsPeriodPreset;
  start: string;
  end: string;
  previousStart: string;
  previousEnd: string;
  /** Rótulo pronto em pt-BR ("últimos 30 dias", "julho/2026", "01/07 a 10/07"). */
  label: string;
  previousLabel: string;
}

/** Par Empresa (Bares & Restaurantes) × Casa (Freela em Casa) de um indicador. */
export interface ModuleSplit {
  barsRestaurants: number;
  homeServices: number;
  total: number;
}

/** Quebra por módulo dos KPIs detalhados (mesma janela dos campos de topo). */
export interface AdminMetricsByModule {
  openVacancies: ModuleSplit;
  closedVacancies: ModuleSplit;
  cancelledVacancies: ModuleSplit;
  scheduledJobs: ModuleSplit;
  inProgressJobs: ModuleSplit;
  /** Só com a chave `ADMIN_VACANCY_OPS_ENABLED` da API (ver `AdminMetrics.inProgressShiftEndedJobs`). */
  inProgressShiftEndedJobs?: ModuleSplit;
  completedJobs: ModuleSplit;
  pendingCandidacies: ModuleSplit;
  acceptedCandidacies: ModuleSplit;
  rejectedCandidacies: ModuleSplit;
}

/** Uma linha da quebra por cidade de usuários ativos. `total` também é a
 * união distinta — nunca `freelancers + contractors` — igual ao bloco pai. */
export interface ActiveUsersByCityRow {
  city: string;
  freelancers: number;
  contractors: number;
  total: number;
}

/**
 * Quebra por cidade dos usuários ativos na janela (top 100, desc por `total`
 * — a API já ordena). Campo NOVO (branch `feat/ativos-por-cidade`, ainda não
 * deployado em produção) — sempre tratar como opcional/ausente = vazio.
 */
export interface ActiveUsersByCity {
  rows: ActiveUsersByCityRow[];
  /** Quantas cidades ficaram fora de `rows` (fora do top 100). */
  othersCities: number;
  /** Soma de `total` dessas cidades fora do top 100. */
  othersTotal: number;
  /** Ativos sem cidade cadastrada — nunca some silenciosamente. */
  withoutCity: number;
}

/**
 * Usuários com movimentação REAL nos últimos `windowMonths` meses.
 *
 * Quem é freelancer E contratante entra nos dois grupos, então `total` é a
 * UNIÃO DISTINCT — nunca `freelancers + contractors`.
 */
export interface ActiveUsers6m {
  freelancers: number;
  contractors: number;
  total: number;
  /** Tamanho da janela em meses (hoje 6). */
  windowMonths: number;
  /** Início da janela (ISO-8601). */
  since: string;
  /** Quebra por cidade. Opcional — API em produção ainda pode não ter o campo. */
  byCity?: ActiveUsersByCity;
}

/** Par mês-atual / mês-anterior dos cards do painel simplificado. */
export interface MonthOverMonth {
  current: number;
  previous: number;
}

/** Bloco dos 8 indicadores do painel gerencial simplificado (cross-módulo). */
export interface SimplifiedDashboard {
  /** Mês-CALENDÁRIO corrente — não muda com a barra de período (quem rotula a
   * janela escolhida é `AdminMetrics.period.label`). */
  currentMonth: string;
  previousMonth: string;
  contractors: { total: number; newThisMonth: number; newInPeriod?: number };
  freelancers: { total: number; newThisMonth: number; newInPeriod?: number };
  vacanciesCreated: MonthOverMonth;
  /** Foto do momento: não responde à barra de período. */
  openVacanciesWithoutProvider: number;
  completedJobs: MonthOverMonth & { total: number };
  /** Regra antiga: sem candidatura aceita hoje; inclui a que teve alguém (cancelar desfaz o aceite). */
  vacanciesCancelledWithoutProvider: MonthOverMonth;
  /** Canceladas que nunca tiveram freelancer escolhido (API de 28/12/2026). */
  vacanciesCancelledNeverChosen?: MonthOverMonth;
  noShows: MonthOverMonth & { jobsScheduledCurrent: number; jobsScheduledPrevious: number };
  platformRevenue: MonthOverMonth & { total: number; gmvCurrent: number };
  /**
   * Porcentagens com parte e todo do mesmo conjunto (API de 28/12/2026). Sem elas, a tela divide o
   * número do card pela base antiga.
   */
  shares?: {
    /** Das vagas publicadas na janela, quantas já foram canceladas sem nunca ter tido freelancer. */
    cancelledOfPublished: { current: DashboardRatio; previous: DashboardRatio };
    /** Dos serviços da janela que já começaram, quantos tiveram falta. */
    noShowOfStarted: { current: DashboardRatio; previous: DashboardRatio };
  };
  /** Quebra Empresa × Casa do valor do período corrente de cada card de vaga.
   * Cards de pessoas ficam de fora: cadastro é da plataforma, não do módulo. */
  byModule?: {
    vacanciesCreated: ModuleSplit;
    openVacanciesWithoutProvider: ModuleSplit;
    completedJobs: ModuleSplit;
    vacanciesCancelledWithoutProvider: ModuleSplit;
    vacanciesCancelledNeverChosen?: ModuleSplit;
    noShows: ModuleSplit;
    platformRevenue: ModuleSplit;
  };
}

export interface AdminMetricsParams {
  /** Cidade da vaga (BRVacancy.cityId — nome da cidade). */
  city?: string;
  /** Cargo/função da vaga (BRVacancy.serviceType). */
  role?: string;
  /** Janela dos indicadores de fluxo. Ausente = `this_month` na API. */
  period?: AdminMetricsPeriodPreset;
  /** Só com `period=custom`: YYYY-MM-DD (fuso de Brasília). `to` é INCLUSIVO. */
  from?: string;
  to?: string;
}

export async function getAdminMetrics(params?: AdminMetricsParams): Promise<AdminMetrics> {
  const custom = params?.period === "custom";
  const res = await adminApi.get("/metrics", {
    params: {
      ...(params?.city ? { city: params.city } : {}),
      ...(params?.role ? { role: params.role } : {}),
      ...(params?.period ? { period: params.period } : {}),
      ...(custom && params?.from ? { from: params.from } : {}),
      ...(custom && params?.to ? { to: params.to } : {}),
    },
  });
  return res.data.data;
}

// ─── Contractors (Empresas) ─────────────────────────────────────────────────

export interface ContractorItem {
  id: string;
  userId: string;
  companyName: string | null;
  /** Empresa no plano Premium. Só vem com GRANDES_REDES_BADGE_ENABLED ligada na API. */
  isGrandesRedes?: boolean;
  contactName: string;
  contactEmail: string | null;
  registrationEmail: string | null;
  contactPhone: string;
  /** Telefone da conta de login (E.164). Ausente em API anterior; null sem telefone. */
  accountPhone?: string | null;
  city: string;
  uf: string;
  /** Endereço completo. Opcional durante a janela de deploy da API. */
  cep?: string | null;
  street?: string | null;
  number?: string | null;
  neighborhood?: string | null;
  complement?: string | null;
  segment: string | null;
  cnpj: string | null;
  cpf: string | null;
  isActive: boolean;
  createdAt: string;
  jobs: number;
  ticketMedio: number | null;
  avaliacao: number | null;
  referredByConsultant?: { id: string; name: string; code: string } | null;
  referredByPartnership?: { id: string; name: string; code: string } | null;
  /** Origem completa do cadastro. Ausente = API anterior a 29/09/2026. */
  signupOrigin?: SignupOrigin | null;
  /**
   * Faturamento (API-3e): modo de cobrança efetivo (`PREPAID` com a chave
   * desligada), o rótulo do selo e desde quando vale. Ausentes em API anterior.
   */
  billingMode?: "PREPAID" | "INVOICED_7" | "INVOICED_15" | "INVOICED_30";
  billingModeLabel?: string;
  billingModeSince?: string | null;
  /** Bloqueio derivado das faturas vencidas (só com o bloqueio por atraso ligado). */
  billingStanding?: { blocked: boolean; overdueDays: number; blockEnabled: boolean } | null;
  /**
   * Risco trabalhista F4 (6.2, A8): o aceite da versão em vigor dos termos. Só com
   * `CONTRACTOR_TERMS_ACCEPTANCE_ENABLED` e uma versão publicada; ausente = a tela de hoje.
   */
  termsAcceptance?: TermsAcceptanceAdminView;
}

// ─── Origem do cadastro (API 29/09/2026) ────────────────────────────────────

export type SignupChannel = "web" | "app" | "import";

/** Origem completa devolvida pelas listagens admin. Várias fontes podem coexistir. */
export interface SignupOrigin {
  referral: {
    referrerName: string | null;
    code: string;
    status: "REGISTERED" | "QUALIFIED" | "REJECTED";
  } | null;
  consultant: { id: string; name: string } | null;
  partnership: { id: string; name: string } | null;
  campaign: { id: string; name: string } | null;
  social: "google" | "apple" | null;
  channel: SignupChannel | null;
  utm: { source: string | null; medium: string | null; campaign: string | null } | null;
}

/** Campos de origem de um item de listagem: o novo e os dois antigos (queda p/ API antiga). */
export interface SignupOriginSource {
  signupOrigin?: SignupOrigin | null;
  referredByPartnership?: { name: string; code?: string } | null;
  referredByConsultant?: { name: string; code?: string } | null;
}

export async function getAdminContractors(): Promise<ContractorItem[]> {
  const res = await adminApi.get("/contractors");
  return res.data.data;
}

/**
 * Campos que o painel pode corrigir. E-mail de LOGIN fica fora — tem fluxo
 * próprio (`updateAdminUserEmail`). `contactEmail` é outra coisa: é para onde
 * vão recibo e aviso de vaga.
 */
export interface UpdateAdminContractorPayload {
  companyName?: string;
  segment?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  /** CPF ou CNPJ — o mesmo campo que os gates fiscais leem. */
  document?: string;
  city?: string;
  uf?: string;
  cep?: string;
  street?: string;
  neighborhood?: string;
  number?: string;
  complement?: string;
}

/**
 * Resposta do salvar: a empresa (`data`) e, só com `ADMIN_ADDRESS_FIX_ENABLED` ligada na API, o
 * local no mapa antes e depois e as vagas próximas (`location`, ao lado de `data`). Sem a chave
 * (ou API anterior), `location` é nulo e a tela segue a de hoje.
 */
export interface UpdateAdminContractorResult {
  data: ContractorItem;
  location: ContractorSaveLocation | null;
}

export async function updateAdminContractor(
  id: string,
  payload: UpdateAdminContractorPayload,
): Promise<UpdateAdminContractorResult> {
  const res = await adminApi.patch(`/contractors/${id}`, payload);
  const location = res.data?.location;
  return {
    data: res.data?.data,
    location: location && typeof location === "object" && location.after ? location : null,
  };
}

// ─── Relatório do contratante (vagas + freelancers) ──────────────────────────

export interface ContractorReportHeader {
  id: string;
  companyName: string | null;
  cnpj: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  city: string | null;
  uf: string | null;
  createdAt: string;
}

export interface ContractorReportRepasse {
  amount: number;
  status: string;
  pixKey: string | null;
  pixKeyType: string | null;
  confirmedAt: string | null;
}

export interface ContractorReportRow {
  vacancy_id: string;
  title: string | null;
  vacancy_service: string | null;
  vacancy_status: string;
  date: string | null;
  start_time: string | null;
  end_time: string | null;
  created_at: string;
  base_amount_in_cents: number | null;
  freelancer_amount_in_cents: number | null;
  platform_fee_in_cents: number | null;
  /**
   * Decomposição all-inclusive (spec 2026-09-02, empresa,
   * DECOMPOSICAO_VALORES_ENABLED). Não-nulos só em vagas precificadas no
   * modelo novo — nesse caso o relatório mostra as linhas explícitas em vez
   * de derivar "Taxa = pago − repasse". Nulos = modelo legado. Espelha
   * `ContractorReportRow` do backend (get-contractor-report.handler.ts) e o
   * mesmo tipo em freela-web-v2 (contractor-report.api.ts).
   */
  taxa_servico_in_cents: number | null;
  seguro_in_cents: number | null;
  total_freelance_in_cents: number | null;
  inss_in_cents: number | null;
  repasse_liquido_in_cents: number | null;
  provides_meal: boolean | null;
  contractor_payment: { status: string; value: number } | string | null;
  /**
   * Centavos que voltaram para a CARTEIRA do contratante nesta vaga (corte por
   * atraso, ajuste) depois do pagamento. Valor pago líquido = value − isto.
   * Opcional: API anterior ao campo não manda (= 0).
   */
  wallet_refund_in_cents?: number | null;
  candidacy_id: string | null;
  candidacy_status: string | null;
  freelancer_name: string | null;
  freelancer_email: string | null;
  freelancer_phone: string | null;
  freelancer_cpf_casa: string | null;
  /**
   * CPF do freelancer, canônico (`provider_globals.cpf`), senão o do Freela em Casa. Risco
   * trabalhista, F4 (ruling do dono de 25/11): na linha da conta excluída com
   * `HIRING_RECORDS_ENABLED`, a API manda aqui o CPF e mascara só a `repasse.pixKey`. O PDF só lê
   * este campo quando o Pix do tipo CPF chega mascarado. API anterior ao campo: ausente.
   */
  freelancer_cpf?: string | null;
  candidacy_role: string | null;
  repasse: ContractorReportRepasse | string | null;
}

export interface ContractorReportResult {
  contractor: ContractorReportHeader;
  range: { from: string | null; to: string | null };
  rows: ContractorReportRow[];
}

export async function getContractorReport(
  id: string,
  from?: string,
  to?: string,
): Promise<ContractorReportResult> {
  const res = await adminApi.get(`/contractors/${id}/report`, { params: { from, to } });
  return res.data.data;
}

// ─── Providers (Freelancers) ────────────────────────────────────────────────

export interface ProviderItem {
  id: string;
  userId: string;
  /** Conta banida (shared.users). Opcional durante janela de deploy da API. */
  banned?: boolean;
  /** Identidade global do freelancer (chave de favoritos/bloqueios). */
  providerGlobalId?: string | null;
  name: string | null;
  phone: string | null;
  email: string | null;
  jobTitle: string | null;
  services: string[];
  bio: string | null;
  city: string | null;
  uf: string | null;
  isActive: boolean;
  createdAt: string;
  trabalhos: number;
  avaliacao: number | null;
  score: number;
  /**
   * Lista de baixa prioridade (avaliação < 3⭐ de contratante): candidaturas
   * dele aparecem por último pro contratante. Ausente/undefined = prioridade normal
   * (compatível com API anterior ao deploy do campo).
   */
  lowPriority?: boolean;
  /** Desde quando está em baixa prioridade (ISO), quando `lowPriority` = true. */
  lowPrioritySince?: string | null;
  /** Origem completa do cadastro. Ausente = API anterior a 29/09/2026. */
  signupOrigin?: SignupOrigin | null;
  /** Situação na aula obrigatória (null = sem identidade global). Ausente = API anterior ao campo. */
  orientationStatus?: OrientationStatus | null;
  /**
   * D5, fatia B: situação da conta, uma por pessoa (exclusão pedida → banida → perfil desativado
   * → ativa). Ausente = API antiga (a tela cai no `banned`/`isActive` de antes).
   */
  accountStatus?: ProviderAccountStatus;
  /** D5, fatia B: suspensa agora (só ativas); nulo = não. Ausente = API antiga. */
  suspension?: { endsAt: string | null; requiresConversation: boolean } | null;
}

export type ProviderAccountStatus = "ACTIVE" | "BANNED" | "DELETION_REQUESTED" | "PROFILE_INACTIVE";

/** D5, fatia B: os filtros de situação (os novos só com a API nova). */
export type ProviderStatusFilter =
  | "active"
  | "inactive"
  | "banned"
  | "deletion_requested"
  | "profile_inactive"
  | "suspended";

/** D5, fatia B: `GET /providers/status-counts` (cache de 5 min na API). */
export interface ProvidersStatusCounts {
  active: number;
  banned: number;
  deletionRequested: number;
  profileInactive: number;
  inactive: number;
  suspended: number;
  noOrientation: number;
  deleted: number;
  total: number;
  computedAt: string;
}

export async function getProvidersStatusCounts(): Promise<ProvidersStatusCounts> {
  const res = await adminApi.get("/providers/status-counts");
  return res.data.data;
}

export interface GetAdminProvidersParams {
  page?: number;
  limit?: number;
  search?: string;
  uf?: string;
  city?: string;
  service?: string;
  status?: ProviderStatusFilter;
  /** Situação na aula obrigatória (filtro no servidor). */
  orientation?: OrientationStatus;
}

export interface PagedProviders {
  data: ProviderItem[];
  total: number;
  page: number;
  limit: number;
}

export async function getAdminProviders(
  params: GetAdminProvidersParams = {},
): Promise<PagedProviders> {
  const res = await adminApi.get("/providers", { params });
  const total = res.data.meta?.total ?? res.data.data?.length ?? 0;
  const page = res.data.meta?.page ?? params.page ?? 1;
  const limit = res.data.meta?.limit ?? params.limit ?? 100;
  return { data: res.data.data, total, page, limit };
}

export interface ProvidersFilterOptions {
  ufs: string[];
  cities: string[];
  services: string[];
}

export async function getProvidersFilterOptions(): Promise<ProvidersFilterOptions> {
  const res = await adminApi.get("/providers/filter-options");
  return res.data.data;
}

/**
 * Percentual de cadastros de freelancer completos.
 *
 * "Completo" = tem função, telefone, CEP, currículo e chave PIX — os cinco
 * campos que bloqueiam alguma coisa de verdade (ver o handler na API). Vídeo e
 * avatar ficam de fora porque são opcionais.
 */
export interface ProvidersCompleteness {
  total: number;
  complete: number;
  /** 0–100, uma casa decimal. */
  percent: number;
  /** Quantos cadastros têm CADA campo — não é exclusivo. */
  filled: {
    services: number;
    phone: number;
    cep: number;
    curriculum: number;
    pixKey: number;
  };
}

export async function getProvidersCompleteness(): Promise<ProvidersCompleteness> {
  const res = await adminApi.get("/providers/completeness");
  return res.data.data;
}

// ─── Vacancies (Jobs/Vagas) ─────────────────────────────────────────────────

/**
 * Situação do local no "Iniciar serviço" (fluxo v2, fatia F2): a até o raio, fora, GPS
 * impreciso, local da vaga sem ponto exato, permissão negada, o celular não deu a posição,
 * app sem o envio (versão antiga ou site).
 */
export type VacancyStartLocationStatus =
  | "INSIDE"
  | "OUTSIDE"
  | "LOW_ACCURACY"
  | "NO_VACANCY_COORDS"
  | "NO_PERMISSION"
  | "UNAVAILABLE"
  | "NOT_SENT";

export interface VacancyStartLocation {
  status: VacancyStartLocationStatus;
  /** Metros do celular até o local da vaga; só com INSIDE, OUTSIDE e LOW_ACCURACY. */
  distanceMeters: number | null;
  /** Precisão que o GPS informou, em metros. */
  accuracyMeters: number | null;
  /** O raio usado naquele início (fotografado na API). */
  radiusMeters: number | null;
}

export type { AdminArrivalSignal } from "./arrival-signal.types";

export interface VacancyItem {
  id: string;
  /** Acerto do cancelamento (só nas canceladas, com a chave na API). Validar com `parseCancellationSettlement`. */
  cancellationSettlement?: unknown;
  contractorId: string;
  title: string;
  description: string | null;
  serviceType: string;
  date: string;
  /** Hora de PAREDE da cidade da vaga em -03:00 (ver `@/lib/vacancy-clock`). */
  startTime: string;
  endTime: string;
  /** Minutos a somar à parede para ter o instante (Manaus 60). Ausente = Brasília (0). */
  tzShiftMinutes?: number;
  payment: number;
  address: string | null;
  cityId: string | null;
  status: string;
  createdAt: string;
  contractorName?: string | null;
  contractorCompanyName?: string | null;
  /** Empresa no plano Premium. Só vem com GRANDES_REDES_BADGE_ENABLED ligada na API. */
  isGrandesRedes?: boolean;
  providerId?: string | null;
  providerName?: string | null;
  providerPhone?: string | null;
  providerEmail?: string | null;
  providerPixKeys?: ProviderPixKey[];
  freelancerAmountInCents?: number | null;
  platformFeeInCents?: number | null;
  /** Taxa fixa. Soma com a percentual na NOSSA receita — o financeiro usa as
   *  duas, e o painel precisa da mesma conta. Opcional na janela de deploy. */
  fixedFeeInCents?: number | null;
  /** Repasse líquido decomposto (INSS por cima, empresa+flag) — o que o
   *  freelancer REALMENTE recebe. Quando presente, o painel mostra ESTE e dele
   *  deriva o INSS provisionado. Nulo/ausente = Casa / flag OFF / vaga antiga →
   *  cai no `freelancerAmountInCents` legado. */
  repasseLiquidoInCents?: number | null;
  /**
   * Decomposição completa (api 09/09/2026, épico INSS por fora). Opcionais na
   * janela de deploy; o painel cai nos legados quando ausentes.
   */
  subscriptionDiscountInCents?: number | null;
  taxaServicoInCents?: number | null;
  seguroInCents?: number | null;
  totalFreelanceInCents?: number | null;
  inssInCents?: number | null;
  /** O que o freelancer recebe de fato (repasse real, ou net legado). */
  providerTakeInCents?: number | null;
  /** Margem real: taxa decomposta (líquida do desconto) ou bruta − desconto. */
  platformMarginInCents?: number | null;
  /** Quantidade de freelancers que se candidataram à vaga. */
  candidacyCount?: number;
  /** Só as candidaturas `PENDING` (`candidacyCount` conta também quem saiu). API anterior não manda. */
  pendingCandidacyCount?: number;
  /**
   * Job vinculado à vaga (presente apenas quando há job criado — pós-pagamento).
   * Vem no /closed-vacancies e, desde api #506, também no /open-vacancies —
   * uma vaga revivida pelo suporte fica OPEN com job IN_PROGRESS, e sem o job
   * o quadro a classificava como "falta escolher" com o freelancer trabalhando.
   */
  job?: {
    id: string;
    status: string;
    hasContractorFeedback?: boolean;
    hasProviderFeedback?: boolean;
  } | null;
  /** Consultor que indicou o contratante desta vaga (null quando não indicado). */
  referringConsultant?: { id: string; name: string; code: string } | null;
  /**
   * "Cheguei": último sinal de chegada do titular (só vagas fechadas e canceladas, só com a chave
   * ligada na API). Ausente = sem a chave ou API antiga; `null` = ainda sem sinal.
   */
  arrivalSignal?: AdminArrivalSignal | null;
  /**
   * Horários de cada etapa da linha do tempo (ISO). Presente nas vagas fechadas;
   * ausente nas abertas (que ainda não têm job). Campo nulo = evento não ocorreu.
   */
  timeline?: {
    createdAt: string;
    firstCandidacyAt: string | null;
    hiredAt: string | null;
    scheduledAt: string | null;
    startedAt: string | null;
    endedAt: string | null;
    reviewedAt: string | null;
  };
  /**
   * Local do "Iniciar serviço" do freelancer (fluxo v2, fatia F2; api com
   * `ARRIVAL_LOCATION_ENABLED`). Só a distância até o local da vaga, nunca o ponto.
   * Ausente = chave desligada ou API anterior; `null` = sem dado (a empresa iniciou,
   * o serviço não começou ou foi antes da F2). Em ambos, o painel não mostra nada.
   */
  startLocation?: VacancyStartLocation | null;
  /**
   * Estado dos quatro documentos da vaga (épico serviços §1e, api). `NA` = não
   * se aplica ainda (ex.: recibo antes do repasse). Ausente na janela de deploy
   * e em API anterior — o painel mostra "—" e não pinta nada.
   */
  documents?: VacancyDocuments;
  /** Motivo (texto) por documento, quando não está OK — vira tooltip. */
  documentsDetail?: VacancyDocumentsDetail;
  /**
   * Quando o anúncio saiu no grupo de WhatsApp (ISO). `null` = nunca saiu → selo
   * "Não divulgada". Ausente = API anterior ao campo (não afirma nada).
   */
  groupBroadcastAt?: string | null;
  /**
   * Meio do pagamento liquidado da vaga (API-3e): `PIX`, `WALLET`, `CREDIT_CARD`,
   * `INVOICE` (faturado)… `null` sem pagamento; ausente em API anterior.
   */
  paymentMethod?: string | null;
  /**
   * Situação do pagamento da vaga (api API-0b): `PAID` pagou (inclusive o
   * faturado), `PENDING` cobrança esperando o contratante, `NONE` nada pago nem
   * esperando. Ausente = API anterior ao campo (a tela não afirma "pagou").
   */
  paymentStatus?: "PAID" | "PENDING" | "NONE";
  /**
   * O pagamento voltou à empresa (cartão ddc518f7; `paymentStatus` segue `PAID`). Na faturada quer
   * dizer "não será cobrado"; no cancelamento pode ser só a metade. API anterior não manda.
   */
  paymentRefunded?: boolean;
  paymentRefundedAt?: string | null;
  /**
   * Vaga extra da cota do plano (api API-0b): R$ 10,00 da vaga além da cota do
   * mês. Na vaga decomposta já vem somada em `taxaServicoInCents` e em `payment`.
   */
  extraJobFeeInCents?: number | null;
  /**
   * Fórmula da taxa congelada na publicação (api #614/#619, planos 2026-10-22
   * §1.9): `NET` = % do plano sobre o valor do freelancer, por fora; `GROSS` = a
   * conta de antes (20% do bruto menos o desconto do plano). Ausente = API anterior.
   */
  feeBasis?: "GROSS" | "NET";
  /** Taxa do plano congelada na vaga (`locked_plan_fee_percent`; vaga antiga = 20). */
  lockedPlanFeePercent?: number | null;
  /**
   * Vaga faturada: a fatura da NFS-e (API-3g, N11). Ausente no pré-pago e em
   * API que ainda não manda o campo; `null` antes de a vaga entrar numa fatura.
   */
  nfseInvoice?: VacancyNfseInvoice | null;
  /**
   * Bloco operacional (lote da reunião de 30/11; API `ADMIN_VACANCY_OPS_ENABLED`):
   * presença, "Chegou?", fluxo "Compareceu?", casos na Fila, pagamento (só o
   * status), avaliações e candidatos pendentes. Ausente = chave desligada (a tela
   * é a de hoje); `null` = vaga com mais de 30 dias. Ver `vacancy-ops-api.ts`.
   */
  ops?: VacancyOps | null;
}

/** `WAIVED` = dispensado pelo contratante nas burocracias (contrato ou RPA). */
export type VacancyDocumentState = "OK" | "PENDING" | "FAILED" | "MISSING" | "NA" | "WAIVED";

export interface VacancyDocuments {
  contract: VacancyDocumentState;
  receipt: VacancyDocumentState;
  rpa: VacancyDocumentState;
  nfse: VacancyDocumentState;
  /**
   * Documentos da EMPRESA (api #626, plano 2026-10-22 TD2.3): só com
   * `DEBIT_NOTE_ENABLED` / `PAYMENT_PROOF_ENABLED`; ausentes = a resposta de hoje.
   * Sem linha, `NA` com o motivo em `documentsDetail` (nunca `MISSING`).
   */
  debitNote?: VacancyDocumentState;
  paymentProof?: VacancyDocumentState;
}

export type VacancyDocumentsDetail = Partial<Record<keyof VacancyDocuments, string>>;

export interface ProviderPixKey {
  keyType: string;
  keyValue: string;
  isDefault: boolean;
}

/** Recorte das listas de vaga. Datas = dia do serviço ("AAAA-MM-DD"), inclusive. */
export interface VacancyWindowParams {
  from?: string;
  to?: string;
  /** Quais vagas de antes de `from`, ainda sem desfecho, vêm junto. */
  pending?: "all" | "in_progress" | "none";
  /** Empresa, título ou começo do código. */
  q?: string;
}

export interface VacancyWindowResult {
  items: VacancyItem[];
  /** Vagas que existem com o mesmo filtro, mas fora das datas pedidas. */
  outside: number;
}

/** O máximo da API por página. */
const VACANCY_PAGE_SIZE = 500;

function matchesVacancySearch(v: VacancyItem, q: string): boolean {
  const needle = q.toLowerCase();
  return (
    [v.contractorCompanyName, v.contractorName, v.title].some((t) => t?.toLowerCase().includes(needle)) ||
    v.id.toLowerCase().startsWith(needle)
  );
}

/**
 * Uma das listas, com todas as páginas do recorte: as contagens da tela precisam dele inteiro. Com o
 * `signal` abortado, o axios recusa a página seguinte antes de pedi-la.
 */
async function getVacancyList(
  path: string,
  window: VacancyWindowParams,
  consultantId?: string,
  signal?: AbortSignal,
): Promise<VacancyWindowResult> {
  const items: VacancyItem[] = [];
  let outside = 0;
  let cursor: string | null = null;
  do {
    const res: {
      data: {
        data: VacancyItem[];
        meta?: { total: number | null; historyTotal: number | null; nextCursor: string | null };
      };
    } = await adminApi.get(path, {
      params: {
        ...(consultantId ? { consultantId } : {}),
        ...window,
        limit: VACANCY_PAGE_SIZE,
        ...(cursor ? { cursor } : {}),
      },
      signal,
    });
    const { data, meta } = res.data;
    // API anterior a 28/12/2026: ignora o recorte, manda a lista inteira e nenhum `meta`.
    if (!meta) {
      const { q } = window;
      return { items: q ? data.filter((v) => matchesVacancySearch(v, q)) : data, outside: 0 };
    }
    items.push(...data);
    if (meta.total !== null && meta.historyTotal !== null) {
      outside = Math.max(0, meta.historyTotal - meta.total);
    }
    cursor = meta.nextCursor;
  } while (cursor);
  return { items, outside };
}

/**
 * As abertas de ontem em diante, para o som de vaga nova. Ontem, e não hoje: em Manaus o dia vira
 * uma hora depois.
 */
export async function getAdminUpcomingOpenVacancies(now: Date = new Date()): Promise<VacancyItem[]> {
  const from = new Date(now.getTime() - 27 * 3_600_000).toISOString().slice(0, 10);
  return (await getVacancyList("/open-vacancies", { from, pending: "none" })).items;
}

/** Quem aprovou o freelancer (autoria do aceite). Ausente em aceites antigos. */
export interface VacancyCandidacyApprovedBy {
  userId: string;
  name: string | null;
  email: string | null;
  /** ADMIN = o suporte colocou o freelancer pelo painel ("Colocar na vaga"). */
  role: "OWNER" | "EMPLOYEE" | "ADMIN";
  employeeLabel: string | null;
}

/**
 * Quem é o candidato, para decidir sem abrir outra tela: o que a empresa vê na
 * lista dela e mais o que só o painel vê (score e baixa prioridade).
 */
/** A distância como a lista da empresa mostra (API: `provider.distance`). */
export interface CandidateDistance {
  km: number;
  kind: "ROUTE" | "ESTIMATE" | "STRAIGHT";
  approx: boolean;
  label: string;
}

export interface VacancyCandidacyProvider {
  /** Foto do perfil (URL assinada do S3; vence — não guardar). */
  profileImage: string | null;
  jobTitle: string | null;
  bio: string | null;
  /** BRONZE | PRATA | OURO. */
  tier: string;
  tierLabel: string;
  /** Média das avaliações recebidas; `null` enquanto não há nenhuma. */
  averageRating: number | null;
  totalRatings: number;
  /** Serviços concluídos na janela recente (o "N jobs" da lista da empresa). */
  completedServices: number;
  totalCompletedServices: number;
  age: number | null;
  /** Score de reputação (0–100); `null` sem histórico. */
  reputationScore: number | null;
  /** Baixa prioridade (avaliação abaixo de 3⭐): vai para o fim da lista da empresa. */
  lowPriority: boolean;
  /** Km em linha reta até a vaga; `null` quando seria aproximado (aí vale o bairro). */
  distanceInKm: number | null;
  distanceApprox: boolean;
  /**
   * "Distância real" (com DISTANCE_LEVELS_ENABLED na API): o mesmo texto que a empresa vê
   * ("15,4 km em linha reta", "cerca de 19 km em linha reta"); `null` = sem distância a mostrar.
   * Ausente com a chave desligada: vale `distanceInKm`.
   */
  distance?: CandidateDistance | null;
  neighborhood: string | null;
  city: string | null;
  uf: string | null;
  /** Currículo preenchido pelo freelancer (formato livre; ver `parseCurriculum`). */
  curriculum: unknown | null;
  /** Vídeo de apresentação (URL assinada do S3). */
  presentationVideoUrl: string | null;
  providerGlobalId: string | null;
  /**
   * Selo "VIP da loja": o freelancer está no grupo VIP da loja desta vaga. Só vem `true` (chave
   * `VIP_CANDIDATE_BADGE_ENABLED` na API); ausente = não é VIP, chave desligada ou API de antes.
   */
  isVipOfContractor?: boolean;
}

export interface VacancyCandidacyItem {
  id: string;
  providerId: string;
  providerName: string | null;
  providerPhone: string | null;
  providerEmail: string | null;
  /**
   * Dados do freelancer para decidir. Ausente = API anterior a 16/11/2026 ou
   * vertical que ainda não manda (Casa): o cartão fica como era.
   */
  provider?: VacancyCandidacyProvider;
  status: string;
  createdAt: string;
  // Opcionais: só presentes após o deploy da API de autoria do aceite (2026-07-17).
  acceptedAt?: string | null;
  approvedBy?: VacancyCandidacyApprovedBy | null;
  /**
   * De ONDE partiu o aceite (a partir de 13/08/2026). Quando o estabelecimento
   * inteiro usa o login do dono, "quem aprovou" responde sempre o mesmo nome e
   * não encerra discussão — o aparelho e o IP são o que separa duas pessoas na
   * mesma conta. Ausente nos aceites anteriores.
   */
  acceptedFrom?: { ip: string | null; device: string | null } | null;
  /** Quando o freelancer confirmou presença. Nulo = handshake ainda pendente. */
  confirmedAt?: string | null;
  /** in_app | magic_link | admin — `admin` é o painel confirmando por ele. */
  confirmationChannel?: string | null;
  /** Prazo do handshake. Vencido + sem confirmedAt = o prazo passou. */
  confirmDeadlineAt?: string | null;
  /**
   * Confirmação do dia ("Você vai mesmo?", 3 h antes) — pergunta diferente do
   * handshake acima. `null` = ainda não perguntado; ausente = API anterior.
   */
  prestartCheck?: VacancyPrestartCheck | null;
  /**
   * Nota de compatibilidade (0-100) do candidato com a vaga — mesmo cálculo do
   * painel do contratante, sem IA. Presente só com `FREELA_CANDIDATE_MATCH_ENABLED`
   * ligada no backend; `null` quando não há dado da vaga para comparar; ausente
   * quando o recurso está desligado. A lista já vem ordenada por essa nota.
   */
  matchScore?: number | null;
  /**
   * Rodízio (F3, risco trabalhista): o limite de turnos com a empresa desta vaga. Só nas vagas de
   * Empresas e só com `ROTATION_MODE` em `SHADOW`/`ENFORCE`; ausente = a linha fica como era.
   */
  rotation?: RotationView;
}

export interface AdminConfirmCandidacyResult {
  candidacyId: string;
  vacancyId: string;
  status: "confirmed" | "already_confirmed";
  confirmationChannel: string | null;
}

/**
 * Confirma a presença no lugar do freelancer.
 *
 * Não passa pelo prazo: a trava de horário existe para o freelancer sozinho, e
 * quem clica aqui já falou com ele. Continua exigindo candidatura ACEITA.
 */
export async function adminConfirmCandidacy(
  candidacyId: string,
): Promise<AdminConfirmCandidacyResult> {
  const res = await adminApi.post(`/candidacies/${candidacyId}/confirm`);
  return res.data.data;
}

/** SENT | CONFIRMED | DECLINED | NO_RESPONSE | SKIPPED | VOID */
export type PrestartCheckStatus =
  | "SENT"
  | "CONFIRMED"
  | "DECLINED"
  | "NO_RESPONSE"
  | "SKIPPED"
  | "VOID";

export interface VacancyPrestartCheck {
  status: PrestartCheckStatus | string;
  skipReason: string | null;
  voidReason: string | null;
  sentAt: string | null;
  deadlineAt: string | null;
  answeredAt: string | null;
  /** in_app | magic_link | whatsapp_button | admin */
  answerChannel: string | null;
  answeredLate: boolean;
  /** KEEP | RELEASE — o que a empresa decidiu depois do aviso. */
  contractorDecision: string | null;
}

/** Uma linha do painel "Confirmação do dia". */
export interface AdminPrestartCheckItem extends VacancyPrestartCheck {
  id: string;
  candidacyId: string;
  vacancyId: string;
  vacancyTitle: string;
  companyName: string | null;
  /** Hora de parede da cidade da vaga (-03:00); `tzShiftMinutes` leva ao instante. */
  startTime: string;
  tzShiftMinutes?: number;
  contractorAlertedAt: string | null;
  providerName: string | null;
  providerPhone: string | null;
  /** "Cheguei": ausente sem a chave na API; `null` = ainda sem sinal. */
  arrivalSignal?: AdminArrivalSignal | null;
}

/**
 * Confirmação do dia das vagas de um dia (Brasília). `pending` = só quem ainda
 * não respondeu, para o suporte ligar.
 */
export async function getAdminPrestartChecks(params: {
  day?: string;
  filter: "pending" | "all";
}): Promise<AdminPrestartCheckItem[]> {
  const res = await adminApi.get("/prestart-checks", { params });
  return res.data.data;
}

/**
 * "Confirmar por telefone" na confirmação do dia: o suporte ligou e o freelancer
 * disse que vai. Depois do prazo, a empresa recebe o aviso de que ele confirmou.
 */
export async function adminConfirmPrestartByPhone(
  candidacyId: string,
): Promise<{ status: "confirmed" | "already_confirmed"; late: boolean }> {
  const res = await adminApi.post(`/candidacies/${candidacyId}/prestart-check/confirm`);
  return res.data.data;
}

/** Quem está na lista de reservas ou pode entrar nela (mesmo cartão da empresa). */
export interface VacancyReservePerson {
  candidacyId: string;
  name: string;
  /** A pessoa (o mesmo em todas as vagas iguais); a API manda no cartão desde o rodízio. */
  providerGlobalId?: string | null;
  averageRating?: number | null;
  city?: string | null;
  matchScore?: number | null;
  /** Rodízio (F3): o limite de turnos com a empresa da vaga (Admin: `SHADOW` e `ENFORCE`). */
  rotation?: RotationView;
}

/**
 * F2 do risco trabalhista (só com `RESERVE_APPROVAL_REQUIRED_ENABLED` na API): o estado da
 * aprovação de uma linha da lista. Ausente = a tela é a de sempre.
 */
export interface VacancyReserveApproval {
  /** Sugestão do sistema (sem OK) ou aprovada. */
  status: "PROPOSED" | "APPROVED";
  /** COMPANY_LIST | COMPANY_APPROVED | AUTO_RULE | SUPPORT | null */
  basis: string | null;
  byName: string | null;
  at: string | null;
  /** O pedido vivo (OPEN/EXPIRED) desta linha, se houver. */
  requestId: string | null;
  requestStatus: string | null;
  deadlineAt: string | null;
  version: number | null;
  /**
   * Vagas iguais (revisão final da F2): a vaga dona do pedido, só quando é OUTRA vaga do grupo.
   * Ausente = o pedido é desta vaga. As rotas do OK aceitam o pedido pela vaga em que a tela está.
   */
  vacancyId?: string;
}

export interface VacancyReserveItem extends VacancyReservePerson {
  reserveId: string;
  position: number;
  /** HELD | OFFERED */
  status: string;
  /** CONTRACTOR | ADMIN | SYSTEM (SYSTEM só nas listas de antes de 28/10) */
  designatedBy: string;
  /** F2: só com a chave da API ligada. */
  approval?: VacancyReserveApproval;
  /**
   * Suplentes F3 (só com `RESERVE_CONSENT_ASK_ENABLED` na API): quando a pessoa disse "Aceito ser
   * suplente". Nulo = ainda não aceitou ou retirou o aceite. Ausente = a API não manda (chave
   * desligada ou API antiga): a tela não diz nada.
   */
  consentGivenAt?: string | null;
  /**
   * Fatia C1 (só com a chamada automática da confirmação do dia ligada): quando respondeu "Estou
   * pronto". Nulo = não respondeu. Ausente = a API não manda.
   */
  readyAt?: string | null;
}

export interface VacancyReserveCallView {
  callId: string;
  status: string;
  reason: string;
  closeReason: string | null;
  createdAt: string;
  offeredTo: { candidacyId: string; name: string | null; position: number; expiresAt: string } | null;
  /**
   * F2: a chamada aberta sem oferta espera o OK da empresa para o pedido `requestId`. Só com a
   * chave da API ligada.
   */
  awaitingApproval?: { requestId: string; reserveId: string; deadlineAt: string };
}

export interface VacancyReserveCallHistory {
  id: string;
  /** OPEN | FILLED | EXHAUSTED | CANCELLED */
  status: string;
  reason: string;
  note: string | null;
  closeReason: string | null;
  /** CONTRACTOR | ADMIN | SYSTEM */
  requestedByKind: string;
  replacedCandidacyId: string | null;
  filledByCandidacyId: string | null;
  createdAt: string;
  closedAt: string | null;
  offers: Array<{
    candidacyId: string;
    position: number;
    status: string;
    offeredAt: string | null;
    offerExpiresAt: string | null;
  }>;
}

export interface VacancyPrincipalChange {
  id: string;
  /** SUBSTITUTED | RELEASED */
  kind: string;
  fromCandidacyId: string | null;
  toCandidacyId: string | null;
  reason: string;
  note: string | null;
  actorKind: string;
  occurredAt: string;
  /**
   * Risco trabalhista F1: quem aprovou a troca. Ausentes só na API antiga. Com a chave
   * `STAFFING_APPROVAL_TRAIL_ENABLED` desligada a API manda os campos nulos e `approvedByLabel`
   * "Sem registro (troca anterior ao controle)"; `approvalBasis: null` = troca anterior ao controle.
   */
  approvalBasis?: "COMPANY_LIST" | "COMPANY_CALL" | "COMPANY_APPROVED" | "AUTO_RULE" | "SUPPORT" | "NONE" | null;
  approvedByKind?: string | null;
  approvedByUserId?: string | null;
  approvedAt?: string | null;
  reserveId?: string | null;
  /** Texto pronto da API, ex.: "Lista da empresa (fulano@x.com, 23/11/2026 14:05)". */
  approvedByLabel?: string | null;
}

/**
 * Reservas da vaga (Fase B): quem está guardado, a chamada aberta e o histórico
 * de chamadas e trocas. `enabled=false` = chave `VACANCY_RESERVES_ENABLED` desligada.
 *
 * Desde 28/10 (API #662) a empresa escolhe a lista: `chosen` (na ordem de
 * chamada, mesmo antes de pagar), `candidates`, `canChoose` e `canCall`. Com a
 * API anterior esses campos não vêm e valem `reserves`/`eligible`.
 */
export interface VacancyReservesView {
  enabled: boolean;
  max: number;
  holdUntil: string;
  principal: { candidacyId: string; name: string } | null;
  chosen?: VacancyReserveItem[];
  candidates?: VacancyReservePerson[];
  canChoose?: boolean;
  /** Com ele, depois do pagamento o sistema completa a lista de suplentes sozinho. */
  autoFill?: boolean;
  /** O "Chamar reserva" passa agora: vaga paga, com reserva, sem chamada aberta, com tempo. */
  canCall?: boolean;
  /**
   * E7: o "Recolocar como suplente" vale agora (a lista ainda vale e há lugar), com ou sem
   * chamada aberta. API anterior: ausente (o botão não aparece).
   */
  canReinstate?: boolean;
  /**
   * A lista do GRUPO de vagas iguais (mesma empresa, função e horário), uma linha por pessoa, na
   * posição do grupo. Quem está aqui e não em `chosen` é suplente de outra vaga igual. API
   * anterior: ausente.
   */
  groupReserves?: Array<{ position: number; name: string; providerGlobalId: string | null }>;
  /** @deprecated contrato antigo: `chosen` só com a vaga paga. */
  reserves: VacancyReserveItem[];
  /** @deprecated sempre vazio desde 28/10. */
  eligible: VacancyReservePerson[];
  openCall: VacancyReserveCallView | null;
  /**
   * F2 (só com a chave da API ligada): os pedidos de OK da vaga (vivos e os decididos há pouco).
   * Ausente = a tela é a de sempre.
   */
  approvalRequests?: ReserveApprovalRequest[];
  history: {
    calls: VacancyReserveCallHistory[];
    principalChanges: VacancyPrincipalChange[];
    /** Cada linha que já esteve na lista (API #664); a API anterior não manda. */
    reserveChanges?: VacancyReserveChange[];
  };
}

/**
 * Uma linha da lista de reservas da vaga: quem pôs, quem tirou e por quê. Linhas da
 * mesma troca têm o mesmo `designatedAt`/`releasedAt`.
 */
export interface VacancyReserveChange {
  reserveId: string;
  candidacyId: string;
  name: string;
  /** A posição de agora (anda quando alguém sai: o suplente 2 sobe para 1). */
  position: number;
  /**
   * Fluxo v2, lote 3: a posição de quando a pessoa entrou na lista (a da escolha). API anterior:
   * ausente (vale a de agora).
   */
  designatedPosition?: number;
  status: string;
  /** Virou oferta numa chamada: o desfecho está em `history.calls`. */
  callId: string | null;
  /** CONTRACTOR | ADMIN | SYSTEM */
  designatedBy: string;
  /** E-mail de quem pôs. */
  designatedByLabel: string | null;
  designatedAt: string;
  /** REPLACED_BY_CONTRACTOR | REORDERED | ACCEPTED_ELSEWHERE | CANDIDACY_GONE | HOLD_ENDED | CHOICE_UNDONE | … */
  releaseReason: string | null;
  /** CONTRACTOR | ADMIN quando alguém tirou; nulo nas saídas automáticas e antes de 29/10. */
  releasedBy: string | null;
  releasedByLabel: string | null;
  releasedAt: string | null;
  /**
   * E7: saída (recusou, deixou vencer, saiu) que o suporte perdoou ao recolocar a pessoa. Nulo
   * nas outras linhas e nas saídas ainda sem perdão. API anterior: ausente.
   */
  reinstatedAt?: string | null;
  /** F2 (só com a chave da API ligada): estado gravado, base e texto da trilha da linha. */
  approvalStatus?: string | null;
  approvalBasis?: string | null;
  approvalLabel?: string;
}

export async function getVacancyReserves(vacancyId: string): Promise<VacancyReservesView> {
  const res = await adminApi.get(`/vacancies/${vacancyId}/reserves`);
  return res.data.data;
}

/**
 * F2.1 do risco trabalhista (brecha F2-R7): quem da empresa autorizou o suporte, com os mesmos
 * campos do "Aprovar em nome da empresa". Só vai no reenvio depois do 422
 * `SUPPORT_AUTHORIZATION_REQUIRED` (a API só pede com a chave da F2 ligada).
 */
export type SupportAuthorizationBody = Omit<ApproveOnBehalfBody, "version" | "candidacyId">;

/**
 * O suporte escolhe as reservas a pedido da empresa (ponte até o app 1.0.45): mesma
 * regra do PUT da empresa; ordem = ordem de chamada; lista vazia tira todas. F2.1: com a chave da
 * F2 a API pede `authorization` (422 `SUPPORT_AUTHORIZATION_REQUIRED`); sem ela, o corpo é o de
 * sempre.
 */
export async function adminReplaceReserves(
  vacancyId: string,
  candidacyIds: string[],
  authorization?: SupportAuthorizationBody,
): Promise<VacancyReservesView> {
  const res = await adminApi.put(
    `/vacancies/${vacancyId}/reserves`,
    authorization ? { candidacyIds, authorization } : { candidacyIds },
  );
  return res.data.data;
}

/**
 * E7: recoloca como suplente quem recusou o chamado, deixou vencer ou saiu da lista (`reserveId` =
 * a linha da saída). Mesmas conferências da designação; entra no fim da lista. F2.1 (ruling de
 * completude de 25/11): com a chave da F2 a API pede quem da empresa autorizou (422
 * `SUPPORT_AUTHORIZATION_REQUIRED`), e o reenvio leva o corpo `{ authorization }`; sem ela, o POST
 * sai sem corpo, como sempre.
 */
export async function adminReinstateReserve(
  vacancyId: string,
  reserveId: string,
  authorization?: SupportAuthorizationBody,
): Promise<VacancyReservesView> {
  const url = `/vacancies/${vacancyId}/reserves/${reserveId}/reinstate`;
  const res = authorization
    ? await adminApi.post(url, { authorization })
    : await adminApi.post(url);
  return res.data.data;
}

export type AdminReserveCallReason =
  | "PRESTART_NO_RESPONSE"
  | "PRESTART_DECLINED"
  | "PRINCIPAL_UNCONFIRMED"
  | "CONTRACTOR_CHOICE";

/**
 * "Chamar reserva" pelo suporte, no lugar da empresa (mesma regra dela). F2.1: a oferta a um
 * suplente posto pelo suporte pede `authorization` com a chave da F2 (422
 * `SUPPORT_AUTHORIZATION_REQUIRED`; a mesma chave de idempotência serve no reenvio).
 */
export async function adminOpenReserveCall(
  vacancyId: string,
  body: {
    reason: AdminReserveCallReason;
    note?: string;
    authorization?: SupportAuthorizationBody;
  },
  idempotencyKey: string,
): Promise<VacancyReserveCallView> {
  const res = await adminApi.post(`/vacancies/${vacancyId}/reserve-calls`, body, {
    headers: { "Idempotency-Key": idempotencyKey },
  });
  return res.data.data;
}

/** Cancela a chamada aberta: o escolhido continua na vaga. */
export async function adminCancelReserveCall(vacancyId: string, callId: string): Promise<void> {
  await adminApi.post(`/vacancies/${vacancyId}/reserve-calls/${callId}/cancel`);
}

export interface AdminReinstateCandidacyResult {
  candidacyId: string;
  vacancyId: string;
  providerId: string;
  vacancyClosed: boolean;
}

/**
 * Recoloca na vaga quem foi aprovado e desalocado por não confirmar no link.
 *
 * Confirma a presença junto (canal `admin`): o prazo da pessoa já passou, e sem
 * confirmar a varredura a cortaria de novo em minutos.
 */
export async function adminReinstateCandidacy(
  candidacyId: string,
): Promise<AdminReinstateCandidacyResult> {
  const res = await adminApi.post(`/candidacies/${candidacyId}/reinstate`);
  return res.data.data;
}

export interface AdminAcceptCandidacyResult {
  candidacyId: string;
  vacancyId: string;
  providerId: string;
  status: string;
}

/**
 * Coloca na vaga um candidato PENDENTE, no lugar do contratante.
 *
 * É o mesmo aceite do cliente: a vaga fecha, os outros candidatos são
 * dispensados e o contratante recebe o aviso para pagar. O admin fica gravado
 * como quem aprovou.
 */
export async function adminAcceptCandidacy(
  candidacyId: string,
  authorization?: SupportAuthorizationBody,
): Promise<AdminAcceptCandidacyResult> {
  // K9 (aderência): com a chave da F2 ligada a API pede quem da empresa autorizou (422
  // `SUPPORT_AUTHORIZATION_REQUIRED`); o reenvio leva `{ authorization }`. Sem ela, o POST sai sem corpo.
  const url = `/candidacies/${candidacyId}/accept`;
  const res = authorization
    ? await adminApi.post(url, { authorization })
    : await adminApi.post(url);
  return res.data.data;
}

export interface AdminRestoreCandidacyResult {
  candidacyId: string;
  vacancyId: string;
  providerId: string;
  status: "PENDING";
}

/**
 * "Voltar para candidatos": devolve a PENDENTE quem foi recusado ou não
 * selecionado, com a vaga aberta. Não aprova nem cobra — para colocar na vaga,
 * é o "Colocar na vaga" depois.
 */
export async function adminRestoreCandidacy(
  candidacyId: string,
): Promise<AdminRestoreCandidacyResult> {
  const res = await adminApi.post(`/candidacies/${candidacyId}/restore`);
  return res.data.data;
}

// Finalização admin da vaga — endpoint COMPARTILHADO (empresa + Casa), base
// própria `/v1/admins/vacancies` (não o prefixo de módulo).
const adminsVacanciesApi = createAuthedClient("/v1/admins/vacancies");

/** Resultado da finalização admin da vaga (job concluído + repasse disparado). */
export interface AdminFinalizeVacancyResult {
  jobId: string;
  jobCompleted: boolean;
  /** Repasse ao freelancer: COMPLETED = PIX saiu; FAILED = ver failureReason; NONE = sem repasse. */
  repasseStatus: string;
  failureReason: string | null;
}

/**
 * Finaliza a vaga pelo painel: marca o job concluído + vaga fechada e dispara o
 * repasse (PIX) ao freelancer, que também emite os documentos fiscais.
 * Idempotente (não paga em dobro). Vale para vaga de empresa e de Casa.
 */
export async function adminFinalizeVacancy(
  vacancyId: string,
): Promise<AdminFinalizeVacancyResult> {
  const res = await adminsVacanciesApi.post(`/${vacancyId}/finalize`);
  return res.data.data;
}

export async function getVacancyCandidacies(vacancyId: string): Promise<VacancyCandidacyItem[]> {
  const res = await adminApi.get(`/vacancies/${vacancyId}/candidacies`);
  return res.data.data;
}

/** Motivo de cada (re)precificação — rótulo da entrada no histórico. */
export type PricingChangeReason =
  | "CREATE"
  | "UPDATE"
  | "PROPOSAL_ACCEPT"
  | "COUNTER_ACCEPT"
  | "RAISE_SUGGESTION_ACCEPT"
  | (string & {});

/**
 * Uma linha do histórico de preço da vaga (endpoint `pricing-history`).
 * Cada entrada é uma (re)precificação: criação, ajuste ou negociação de valor.
 */
export interface VacancyPriceHistoryEntry {
  /** Quando o preço foi (re)calculado (ISO). */
  calculatedAt: string;
  /** CREATE | UPDATE | PROPOSAL_ACCEPT | COUNTER_ACCEPT | RAISE_SUGGESTION_ACCEPT | null (logs antigos). */
  changeReason: PricingChangeReason | null;
  /** Proposta que originou a mudança, quando veio da negociação. */
  proposalId: string | null;
  /** Valor de serviço (base), em centavos. */
  baseAmountInCents: number;
  /** Total que o contratante paga, em centavos. */
  chargeAmountInCents: number;
  /** Líquido do freelancer (repasse) — o que ele recebe, em centavos. */
  freelancerAmountInCents: number;
}

/**
 * Histórico cronológico de preço da vaga: cada (re)precificação com o motivo, o
 * total pago pelo contratante e o líquido do freelancer. Endpoint compartilhado
 * (empresa + Casa) sob a permissão `JOBS`. Vazio (`[]`) quando a flag de
 * negociação está desligada e o backend responde 404.
 */
export async function getVacancyPriceHistory(
  vacancyId: string,
): Promise<VacancyPriceHistoryEntry[]> {
  try {
    const res = await adminsVacanciesApi.get(`/${vacancyId}/pricing-history`);
    return res.data.data;
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) return [];
    throw error;
  }
}

export interface VacancyFeedbackEntry {
  rating: number;
  comment: string | null;
  createdAt: string;
  authorName: string | null;
}

export interface VacancyFeedbacksResponse {
  jobId: string | null;
  jobStatus: string | null;
  /** Avaliação do contratante sobre o freelancer. */
  contractor: VacancyFeedbackEntry | null;
  /** Avaliação do freelancer sobre o contratante. */
  provider: VacancyFeedbackEntry | null;
}

export async function getVacancyFeedbacks(
  vacancyId: string,
): Promise<VacancyFeedbacksResponse> {
  const res = await adminApi.get(`/vacancies/${vacancyId}/feedbacks`);
  return res.data.data;
}

/**
 * Tipo de estorno escolhido pelo admin ao cancelar a vaga:
 * - `FULL`: devolve tudo (menos a taxa Pix).
 * - `PARTIAL_50`: devolve metade.
 * - `NONE`: sem estorno.
 * Quando omitido, o backend aplica a regra legada por tempo.
 */
export type RefundType = "FULL" | "PARTIAL_50" | "NONE";

export interface AdminCancelVacancyResult {
  vacancyId: string;
  refundAmount: number;
  refundType: RefundType;
  cancelledCandidacies: number;
  /**
   * Só com CONTRACTOR_SHORT_NOTICE_CANCEL_ENABLED na API e vaga paga: o acerto do cancelamento.
   * Ausente com a chave desligada.
   */
  cancellation?: {
    settlementId: string;
    tier: "FREE" | "SHORT_NOTICE";
    freelancerReceivesInCents: number;
    refundToContractorInCents: number;
    appRetainsInCents: number;
    alreadyDone: boolean;
  };
}

/**
 * `refundType` "RULE" = o valor da regra do contrato (só com a chave na API). Outro valor, quando
 * diverge da regra, pede `overrideReason` (5 letras ou mais); sem a chave a API ignora o campo.
 */
export async function adminCancelVacancy(
  vacancyId: string,
  reason: string,
  refundType?: RefundType | "RULE",
  overrideReason?: string,
): Promise<AdminCancelVacancyResult> {
  const res = await adminApi.post(`/vacancies/${vacancyId}/cancel`, {
    reason,
    ...(refundType ? { refundType } : {}),
    ...(overrideReason ? { overrideReason } : {}),
  });
  return res.data.data;
}

/** Resultado do reinício do Freela em Casa (o de Empresas foi desativado em 05/11/2026). */
export interface AdminRestartVacancyResult {
  vacancyId: string;
  reopened: boolean;
  /** O valor pago NÃO é estornado — fica retido para o freelancer substituto. */
  retainedPayment: boolean;
  cancelledCandidacies: number;
  restoredCandidacies: number;
  jobReset: boolean;
  checkinsCleared: number;
}

/** Banir (definitivo) ou desbanir um freelancer pelo userId. Bloqueia/libera o login. */
export async function adminSetFreelancerBanned(
  userId: string,
  banned: boolean,
  /**
   * D5, fatia C3: o motivo (lista fixa) e a nota interna. A API antiga recusa campo desconhecido
   * (400): a API com a C3 tem de subir ANTES deste admin.
   */
  access?: { reason: string; note?: string },
): Promise<{ userId: string; banned: boolean }> {
  const res = await adminApi.post(
    `/providers/${userId}/${banned ? "ban" : "unban"}`,
    access ? { reason: access.reason, ...(access.note ? { note: access.note } : {}) } : undefined,
  );
  return res.data.data;
}

/** D5, fatia C3: um registro de banir/desbanir (quem, quando, motivo). */
export interface FreelancerAccessEvent {
  id: string;
  action: "BAN" | "UNBAN";
  /** Chave da lista fixa, ou UNSPECIFIED (tela antiga). */
  reason: string;
  note: string | null;
  adminName: string | null;
  createdAt: string;
}

/** D5, fatia C3: o histórico de banir/desbanir. API antiga (404) = lista vazia. */
export async function getFreelancerAccessEvents(userId: string): Promise<FreelancerAccessEvent[]> {
  try {
    const res = await adminApi.get(`/providers/${userId}/access-events`);
    return res.data.data ?? [];
  } catch (err) {
    if ((err as { response?: { status?: number } })?.response?.status === 404) return [];
    throw err;
  }
}

/**
 * Restaura a prioridade normal do freelancer (remove da lista de baixa
 * prioridade). Mesma resolução de id do ban (userId). Retorna 204.
 */
export async function clearProviderLowPriority(id: string): Promise<void> {
  await adminApi.delete(`/providers/${id}/low-priority`);
}

export interface AdminRemoveCandidacyResult {
  vacancyId: string;
  candidacyId: string;
  providerId: string;
  vacancyReopened: boolean;
  /** A API abriu a chamada do suplente. Ausente na API anterior (vale `false`). Não diz se ele já assumiu. */
  reserveCalled?: boolean;
}

export async function adminRemoveCandidacy(
  vacancyId: string,
  candidacyId: string,
  reason?: string,
): Promise<AdminRemoveCandidacyResult> {
  const res = await adminApi.post(
    `/vacancies/${vacancyId}/candidacies/${candidacyId}/remove`,
    reason ? { reason } : {},
  );
  return res.data.data;
}

/** As vagas do recorte, das três listas (abertas, fechadas e canceladas). */
export async function getAdminVacancyWindow(
  window: VacancyWindowParams,
  consultantId?: string,
  signal?: AbortSignal,
): Promise<VacancyWindowResult> {
  // Canceladas eram invisiveis: so open+closed eram buscadas, o filtro
  // "Canceladas" ficava eternamente (0) e vaga cancelada sumia da tela.
  // A API antiga (sem /cancelled-vacancies) devolve 404 -> degrada para [].
  // Só o 404: 500, timeout ou 403 sobem para a tela mostrar o erro — engolir
  // tudo fazia as canceladas sumirem em silêncio, com o chip em (0).
  const lists = await Promise.all([
    getVacancyList("/open-vacancies", window, consultantId, signal),
    getVacancyList("/closed-vacancies", window, consultantId, signal),
    getVacancyList("/cancelled-vacancies", window, consultantId, signal).catch((err: unknown) => {
      if (isAxiosError(err) && err.response?.status === 404) return { items: [], outside: 0 };
      throw err;
    }),
  ]);
  // A vaga pode mudar de lista entre um pedido e outro: fica uma só, a da situação mais nova.
  const byId = new Map(lists.flatMap((l) => l.items).map((v) => [v.id, v]));
  return { items: [...byId.values()], outside: lists.reduce((sum, l) => sum + l.outside, 0) };
}

/** O id da vaga ou o começo dele, com as 8 letras do cartão ou mais. */
export function isVacancyCode(text: string): boolean {
  return /^[0-9a-f]{8}[0-9a-f-]*$/i.test(text);
}

/** Uma vaga de qualquer data, pelo id inteiro ou pelo código do cartão (as 8 primeiras letras). */
export async function findAdminVacancy(idOrCode: string): Promise<VacancyItem | null> {
  const { items } = await getAdminVacancyWindow({ q: idOrCode });
  const wanted = idOrCode.toLowerCase();
  return (
    items.find((v) => v.id.toLowerCase() === wanted) ??
    (wanted.length >= 8 ? items.find((v) => v.id.toLowerCase().startsWith(wanted)) : undefined) ??
    null
  );
}

// ─── Users ──────────────────────────────────────────────────────────────────

export interface UserItem {
  id: string;
  email: string;
  /** Nome do perfil. Ausente = API anterior a 29/09/2026. */
  name?: string | null;
  /** Telefone da conta (E.164). Ausente = API anterior a 29/09/2026. */
  phone?: string | null;
  isActive: boolean;
  emailConfirmed: boolean;
  status: string;
  deletionFeedback: string | null;
  deletionRequestedAt: string | null;
  deletionScheduledAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  referredByConsultant?: { id: string; name: string; code: string } | null;
  referredByPartnership?: { id: string; name: string; code: string } | null;
  /** Origem completa do cadastro. Ausente = API anterior a 29/09/2026. */
  signupOrigin?: SignupOrigin | null;
}

export interface AdminUsersQuery {
  page?: number;
  limit?: number;
  /** Busca por e-mail (substring, case-insensitive). */
  search?: string;
  /** Filtro das abas: "DELETED" = excluídos; "PENDING" = exclusão pendente/suspensa. */
  status?: "DELETED" | "PENDING";
}

export interface AdminUsersPage {
  data: UserItem[];
  total: number;
  page: number;
  limit: number;
}

/**
 * Lista usuários PAGINADA. A base passou de 190k — o endpoint antigo puxava tudo e
 * travava a tela ("carregando infinito"). Agora page/limit/search/status são
 * server-side.
 */
export async function getAdminUsers(params: AdminUsersQuery = {}): Promise<AdminUsersPage> {
  const res = await adminApi.get("/users", {
    params: {
      page: params.page,
      limit: params.limit,
      search: params.search || undefined,
      status: params.status,
    },
  });
  return {
    data: res.data.data ?? [],
    total: res.data.total ?? res.data.data?.length ?? 0,
    page: res.data.page ?? params.page ?? 1,
    limit: res.data.limit ?? params.limit ?? 50,
  };
}

export interface UpdateUserBasicDataPayload {
  name?: string;
  email?: string;
  /** E.164; `null` limpa (a API só aceita se a conta tiver e-mail). */
  phone?: string | null;
}

/**
 * Corrige nome, e-mail de login e/ou telefone de uma conta (só os campos
 * enviados mudam). 409 = e-mail/telefone de outra conta ou conta excluída.
 */
export async function updateUserBasicData(
  userId: string,
  payload: UpdateUserBasicDataPayload,
): Promise<{ id: string; name: string | null; email: string | null; phone: string | null }> {
  const res = await adminApi.patch(`/users/${userId}`, payload);
  return res.data.data;
}

export interface DeletionStats {
  totalDeleted: number;
  pendingDeletion: number;
  suspendedDeletion: number;
  deletedThisMonth: number;
  feedbackBreakdown: { reason: string; count: number }[];
  deletionsByMonth: { month: string; count: number }[];
}

export async function getAdminDeletionStats(): Promise<DeletionStats> {
  const res = await adminApi.get("/deletion-stats");
  return res.data.data;
}

// ─── Feedbacks ──────────────────────────────────────────────────────────────

export interface FeedbackItem {
  id: string;
  jobId: string;
  authorId: string;
  role: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  authorName: string | null;
  jobTitle: string | null;
  // Perfil do avaliador — campos aditivos; podem estar ausentes antes do deploy da API
  authorEmail?: string | null;
  authorPhone?: string | null;
  authorAvatarUrl?: string | null;
  authorCompanyName?: string | null;
  authorCity?: string | null;
  authorUf?: string | null;
  authorJobTitle?: string | null;
  // Perfil do AVALIADO (outra ponta do job) — campos aditivos; podem estar ausentes antes do deploy da API
  targetUserId?: string | null;
  targetName?: string | null;
  targetEmail?: string | null;
  targetPhone?: string | null;
  targetAvatarUrl?: string | null;
  targetCompanyName?: string | null;
  targetCity?: string | null;
  targetUf?: string | null;
  targetJobTitle?: string | null;
}

export async function getAdminFeedbacks(): Promise<FeedbackItem[]> {
  const res = await adminApi.get("/feedbacks");
  return res.data.data;
}

// ─── Financials ─────────────────────────────────────────────────────────────

export interface PaymentItem {
  id: string;
  status: string;
  value: number;
  serviceAmountInCents: number;
  correlationId: string;
  paymentLinkUrl: string | null;
  createdAt: string;
  /** Meio (API-3e): `PIX`, `WALLET`, `INVOICE` (faturado, não é caixa)… Ausente em API anterior. */
  method?: string | null;
  provider?: string | null;
  vacancyId?: string | null;
  /** Empresa da vaga (Bares e Restaurantes). Nula sem vaga, em vaga do Casa ou em API anterior. */
  companyName?: string | null;
  contractorUserId?: string | null;
}

export async function getAdminPayments(): Promise<PaymentItem[]> {
  const res = await adminApi.get("/payments");
  return res.data.data;
}

export interface RepasseItem {
  id: string;
  vacancyId: string;
  jobId: string;
  providerGlobalId: string;
  pixKey: string;
  pixKeyType: string;
  amountInCents: number;
  status: string;
  confirmedAt: string | null;
  createdAt: string;
  /** Aditivos (23/11/2026). API de antes não manda: a tela cai no id. */
  failureReason?: string | null;
  freelancerName?: string | null;
  vacancyTitle?: string | null;
  /**
   * "Pago por fora": o dono pagou do próprio bolso. O `status` segue `COMPLETED`;
   * é este bloco que troca o selo para "Pago por fora".
   */
  paidExternally?: {
    at: string;
    amountPaidInCents: number;
    reason: string;
    proof: string | null;
    adminId: string;
    adminName: string | null;
  } | null;
}

export async function getAdminRepasses(): Promise<RepasseItem[]> {
  const res = await adminApi.get("/repasses");
  return res.data.data;
}

// ─── Dashboard financeiro (saldo ao vivo + fluxo) ────────────────────────────

/**
 * Resumo financeiro (centavos). Saldos vêm AO VIVO dos gateways (Woovi + Asaas);
 * `null` = indisponível no momento (fail-open, não quebra o painel). O resto é
 * calculado do nosso banco, cross-módulo, filtrado pelo período.
 */
export interface FinanceSummary {
  saldoWooviCents: number | null;
  saldoAsaasCents: number | null;
  saldoTotalCents: number | null;
  entradasCents: number;
  saidasCents: number;
  estornosCents: number;
  /** Taxa da plataforma das vagas pagas − taxa de gateway − bônus pagos. */
  lucroCents: number;
  gatewayFeesCents: number;
  entradasCount: number;
  saidasCount: number;
  estornosCount: number;
  /**
   * Faturado (API-3e). O pagamento `INVOICE` é venda, não caixa: sai de entradas
   * e estornos; a fatura paga entra nas entradas pela data do pagamento.
   * Opcionais: ausentes em API anterior.
   */
  invoicedCents?: number;
  invoicedCount?: number;
  invoicePaymentsCents?: number;
  /** A receber do faturado AGORA: faturas em aberto + ainda não faturado. `null` sem a leitura. */
  receivableCents?: number | null;
  lucroBasis?: "COMPETENCIA";
  lucroLabel?: string;
  /** A conta de cada número (regra: todo número com a conta e a fonte). */
  calc?: {
    entradas: string;
    estornos: string;
    lucro: string;
    receivable: string | null;
    /** Faturado no período (não é caixa), saídas e líquido. Ausentes em API anterior. */
    invoiced?: string;
    saidas?: string;
    liquido?: string;
  };
  /**
   * Cada card aberto em linhas que somam o número grande (API 09/12/2026). Ausente em API
   * anterior, `null` se a leitura das parcelas falhar: a tela volta aos cards de sempre.
   */
  breakdown?: FinanceBreakdown | null;
  /**
   * Regras de 13/12/2026 (API nova; ausentes na anterior, `null` se a leitura falhar):
   * Líquido pelo caixa da Woovi; Lucro e Faturado pela data do serviço.
   */
  liquidoCaixaCents?: number | null;
  lucroServicoCents?: number | null;
  invoicedServicoCents?: number | null;
}

/** Uma linha de um card aberto. `cents` já vem com o sinal com que entra na conta. */
export interface FinanceLine {
  key: string;
  label: string;
  cents: number;
  count: number | null;
  /** O que é e de onde vem (o "?" da linha). */
  help: string;
}

/** Um card aberto: as linhas somam `totalCents`; `outside` fica ao lado, fora da soma. */
export interface FinanceBlock {
  totalCents: number;
  totalLabel: string;
  lines: FinanceLine[];
  outside: FinanceLine[];
  note: string | null;
}

export interface FinanceBreakdown {
  entradas: FinanceBlock;
  saidas: FinanceBlock;
  estornos: FinanceBlock;
  liquido: FinanceBlock;
  /** Do "Líquido no período" ao dinheiro que mexeu na Woovi (pelo nosso banco). */
  caixaWoovi: FinanceBlock;
  faturado: FinanceBlock;
  lucro: FinanceBlock;
  /**
   * Regras de 13/12/2026. Ausentes na API anterior: a tela usa os blocos de antes.
   * - `liquidoCaixa`: o Líquido pelo caixa da Woovi (entrou − saiu da conta).
   * - `lucroServico`: pela data do serviço, com mensalidades, cupom/cortesia e serviço não cobrado.
   * - `faturadoServico`: pela data do serviço.
   */
  liquidoCaixa?: FinanceBlock;
  lucroServico?: FinanceBlock | null;
  faturadoServico?: FinanceBlock | null;
  receber: FinanceBlock | null;
  /** O que tem dentro do saldo da Woovi agora. */
  saldoWoovi: FinanceBlock | null;
}

export interface FinanceTransaction {
  id: string;
  type: "entrada" | "saida" | "estorno";
  /** charge | repasse | bonus | refund_admin_br | refund_admin_casa | refund_cancel */
  kind: string;
  amountInCents: number;
  status: string;
  provider: string | null;
  method: string | null;
  vacancyId: string | null;
  reference: string | null;
  createdAt: string;
  /**
   * Quem está do outro lado do dinheiro. Preenchido nas ENTRADAS (o contratante
   * que pagou); nulo nas saídas, porque o repasse aponta para o provider global
   * e o nome do freelancer não está na vaga — melhor vazio do que mostrar o
   * contratante como se fosse quem recebeu.
   */
  party?: string | null;
  /** `false` no faturado (venda, não caixa). Ausente em API anterior. */
  isCash?: boolean;
  /** Rótulo pronto da API ("Faturado (não é entrada de caixa)", "Fatura FAT-… paga (Pix)"). */
  label?: string | null;
  /** A vaga por trás da transação, com custo e nossa receita já resolvidos. */
  vacancy?: {
    id: string;
    module: string;
    serviceType: string | null;
    date: string | null;
    contractorName: string | null;
    providerName: string | null;
    baseAmountInCents: number | null;
    freelancerAmountInCents: number | null;
    platformRevenueInCents: number | null;
  } | null;
}

export interface FinancePeriodParams {
  /** Dia local (YYYY-MM-DD). Vazio/omitido = sem limite inferior. */
  from?: string;
  /** Dia local (YYYY-MM-DD), inclusivo. Vazio/omitido = sem limite superior. */
  to?: string;
}

export interface FinanceTransactionParams extends FinancePeriodParams {
  type?: "entrada" | "saida" | "estorno";
  provider?: string;
  vacancyId?: string;
}

/**
 * Converte um dia local (YYYY-MM-DD) nos extremos do dia em Brasília (UTC-3),
 * pro filtro de data ser inclusivo do dia inteiro escolhido (o backend faz
 * `new Date(...)`, então mandamos o instante ISO com offset explícito).
 */
function toRangeParams(p: FinancePeriodParams): Record<string, string> {
  return {
    ...(p.from ? { from: `${p.from}T00:00:00.000-03:00` } : {}),
    ...(p.to ? { to: `${p.to}T23:59:59.999-03:00` } : {}),
  };
}

export async function getFinanceSummary(
  params: FinancePeriodParams = {},
): Promise<FinanceSummary> {
  const res = await adminApi.get("/finance/summary", { params: toRangeParams(params) });
  return res.data.data;
}

export async function getFinanceTransactions(
  params: FinanceTransactionParams = {},
): Promise<{ items: FinanceTransaction[]; truncated: boolean }> {
  const res = await adminApi.get("/finance/transactions", {
    params: {
      ...toRangeParams(params),
      ...(params.type ? { type: params.type } : {}),
      ...(params.provider ? { provider: params.provider } : {}),
      ...(params.vacancyId ? { vacancyId: params.vacancyId } : {}),
    },
  });
  return res.data.data;
}

// ─── Provider Job History ──────────────────────────────────────────────────────

export interface ProviderHistoryItem {
  vacancyId: string;
  title: string;
  date: string;
  payment: number;
  status: string;
  rating: number | null;
  comment: string | null;
  authorName: string | null;
  // Perfil do avaliador (sempre contratante) — campos aditivos; podem estar ausentes antes do deploy da API
  authorId?: string | null;
  authorEmail?: string | null;
  authorPhone?: string | null;
  authorAvatarUrl?: string | null;
  authorCompanyName?: string | null;
  authorCity?: string | null;
  authorUf?: string | null;
  authorJobTitle?: string | null;
}

export async function getProviderHistory(providerId: string): Promise<ProviderHistoryItem[]> {
  const res = await adminApi.get(`/providers/${providerId}/history`);
  return res.data.data;
}

// ─── Tipo de conta (redação do aviso de exclusão) ───────────────────────────

/** Tipo de conta — define a redação da notificação de exclusão (empresa vs freelancer). */
export type HardDeleteAccountType = "contractor" | "freelancer";

// ─── Exclusão pelo painel: apaga (sem histórico) ou anonimiza (com histórico) ──

/**
 * HARD = conta sem histórico, será apagada de vez; SOFT = tem histórico, será
 * desativada e anonimizada; BLOCKED = há serviço em andamento ou dinheiro
 * pendente; ALREADY_DELETED = já excluída.
 */
export type UserDeletionMode = "HARD" | "SOFT" | "BLOCKED" | "ALREADY_DELETED";

export interface UserHistoryCounts {
  vacancies: number;
  candidacies: number;
  fixedJobs: number;
  repasses: number;
  walletEntries: number;
  referralsMade: number;
  referralRewards: number;
  paidSubscriptionCharges: number;
}

export interface UserDeletionPreview {
  userId: string;
  mode: UserDeletionMode;
  history: UserHistoryCounts;
  historyTotal: number;
  /** Motivos (em português) que impedem excluir agora. */
  blockers: string[];
  /**
   * Risco trabalhista F4 (6.3, A7): o que fica guardado depois da exclusão. Só com
   * `HIRING_RECORDS_ENABLED`. `retainedUntil` (AAAA-MM-DD) = a data de guarda mais longa da pessoa;
   * `null` sem registro. `held` = há retenção por processo aberta. Ausente = o texto de hoje.
   */
  records?: { vacancies: number; retainedUntil: string | null; held: boolean };
}

export async function getUserDeletionPreview(userId: string): Promise<UserDeletionPreview> {
  const res = await adminApi.get(`${API_BASE_URL}/v1/admin/users/${userId}/deletion-preview`);
  return res.data.data;
}

/**
 * Exclui a conta pelo painel. A API decide: sem histórico apaga, com histórico
 * anonimiza. 422 USER_DELETE_BLOCKED (com os motivos) / 409 USER_ALREADY_DELETED.
 */
export async function adminDeleteUser(
  userId: string,
  reason: string,
  accountType?: HardDeleteAccountType,
): Promise<{ mode: "HARD" | "SOFT" }> {
  const res = await adminApi.delete(`${API_BASE_URL}/v1/admin/users/${userId}`, {
    data: { reason, ...(accountType ? { accountType } : {}) },
  });
  return res.data.data;
}

export default adminApi;

// ─── Freelancer: correção de cadastro pelo painel ────────────────────────────

/**
 * Vive fora de `adminApi` porque a rota é do Shared Kernel (`/v1/admins`), não
 * do admin de um módulo: identidade de prestador é global, e o cargo tem de
 * valer no Empresa e no Casa ao mesmo tempo.
 */
const providersAdminApi = createAuthedClient("/v1/admins/providers");

export interface UpdateAdminProviderPayload {
  jobTitle?: string;
  /** Os cargos que o freelancer aceita. É o que o filtro do mural usa. */
  services?: string[];
  bio?: string;
  city?: string;
  uf?: string;
}

export async function updateAdminProvider(
  userId: string,
  payload: UpdateAdminProviderPayload,
): Promise<unknown> {
  const res = await providersAdminApi.patch(`/${userId}`, payload);
  return res.data.data;
}
