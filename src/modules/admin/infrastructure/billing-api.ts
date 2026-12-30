import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import { apiErrorOf } from "./api-error";
import type { BillingMode, DateKey } from "./billing-mode-api";

/**
 * Faturas do faturado no painel (aba Faturas do Financeiro; API #587, API-3e).
 * Todas as rotas sob `/v1/admin/billing` exigem FINANCE (403 sem ela). Toda
 * escrita leva `reason` (>= 5 caracteres; 422 `REASON_REQUIRED`) e fica na trilha
 * `billing_admin_actions` com o admin do token.
 *
 * Os textos já vêm prontos da API (situação, conta e fonte de cada número,
 * rótulos da régua, porquê de cada ação desabilitada): a tela não recalcula.
 */
const billingApi = createAuthedClient("/v1/admin");

// ─── Tipos (espelham a API-3e) ───────────────────────────────────────────────

export type AdminInvoiceSituationCode =
  | "A_VENCER"
  | "VENCE_HOJE"
  | "VENCIDA"
  | "BLOQUEADA"
  | "LIBERADA"
  | "PAGA"
  | "PAGA_MANUAL"
  | "QUITADA"
  | "CANCELADA";

export type InvoiceStatus = "ISSUED" | "PAID" | "SETTLED_BY_CREDIT" | "CANCELLED";

export type DunningStep =
  | "ISSUED"
  | "D_MINUS_1"
  | "D0"
  | "D_PLUS_1"
  | "D_PLUS_2"
  | "D_PLUS_3"
  | "BLOCKED"
  | "PAID"
  | "MANUAL_PAID"
  | "RESEND"
  | "SECOND_COPY"
  | "WAIVED"
  | "DOUBLE_PAYMENT";

export interface AdminInvoiceSituation {
  code: AdminInvoiceSituationCode;
  /** O texto da coluna "Situação" (UX 7.7), pronto. */
  label: string;
  /** Hoje − vencimento, em dias de Brasília; 0 se não venceu ou não está em aberto. */
  overdueDays: number;
  waivedUntil: string | null;
}

/** Resultado por canal: `sent`, `failed:<motivo>`, `skipped:<motivo>`. */
export type ChannelResults = Record<string, string>;

export interface AdminInvoiceListItem {
  id: string;
  /** "FAT-2026-000123". */
  number: string;
  /** O tomador fotografado no fechamento. */
  company: { contractorUserId: string; name: string | null; document: string | null };
  mode: BillingMode;
  modeLabel: string;
  periodStart: DateKey;
  periodEnd: DateKey;
  closedAt: string;
  dueDate: DateKey;
  totalInCents: number;
  /** "R$ 1.248,60". */
  total: string;
  status: InvoiceStatus;
  situation: AdminInvoiceSituation;
  paidAt: string | null;
  paidVia: "PIX" | "MANUAL" | null;
  lastMessage: {
    step: DunningStep;
    label: string;
    at: string;
    by: "SYSTEM" | "ADMIN" | "CONTRACTOR";
    channels: ChannelResults | null;
  } | null;
}

export interface AdminInvoiceList {
  items: AdminInvoiceListItem[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

export interface AdminInvoiceListParams {
  situation?: AdminInvoiceSituationCode;
  mode?: BillingMode;
  contractorUserId?: string;
  /** Nome do tomador ou CNPJ/CPF, com ou sem pontuação. */
  search?: string;
  /** Fechamento de/até (dias de Brasília, inclusive). */
  closedFrom?: DateKey;
  closedTo?: DateKey;
  page?: number;
}

/** Uma linha do relatório: o número, a conta e a fonte. */
export interface InvoiceReportItem {
  lineId: string;
  kind: string;
  serviceDate: DateKey | null;
  title: string;
  /** "R$ 124,81" (créditos com "− "). */
  amount: string;
  amountInCents: number;
  calc: string;
  source: string | null;
  feeCalc?: string | null;
}

export interface InvoiceReport {
  header: {
    title: string;
    number: string;
    mode: string;
    status: string;
    statusCode: InvoiceStatus;
    period: string;
    closed: string;
    due: string;
    closeReason: string | null;
  };
  taker: { name: string | null; document: string | null; address: string | null; email: string | null };
  services: InvoiceReportItem[];
  additionalHours: InvoiceReportItem[];
  adjustments: InvoiceReportItem[];
  credits: InvoiceReportItem[];
  totals: {
    debitsInCents: number;
    creditsInCents: number;
    totalInCents: number;
    carryOverInCents: number;
    total: string;
    calc: string;
  };
  payment: { lines: string[] };
  /** "Em conferência": serviços do período ainda sem presença confirmada. */
  pending: string | null;
  supportLine: string;
  footer: string;
}

export interface AdminInvoiceCharge {
  id: string;
  attempt: number;
  chargeType: string;
  valueInCents: number;
  dueDate: DateKey | null;
  expiresAt: string | null;
  status: string;
  brCode: string | null;
  paymentLinkUrl: string | null;
  createdAt: string;
  paidAt: string | null;
  /** "Sistema", "Empresa" ou o nome do admin. */
  createdBy: string;
}

export interface ActionState {
  enabled: boolean;
  /** Por que está desabilitada (texto pronto). */
  reason: string | null;
}

/** Outra fatura em aberto, com o mesmo CNPJ e vencimento, que pode receber esta. */
export interface MergeCandidate {
  id: string;
  number: string;
  totalInCents: number;
  dueDate: DateKey;
}

export interface InvoiceMergeAction extends ActionState {
  candidates: MergeCandidate[];
}

export interface TakerSnapshot {
  name: string | null;
  document: string | null;
  address: {
    cep: string | null;
    street: string | null;
    number: string | null;
    neighborhood: string | null;
    city: string | null;
    uf: string | null;
  };
  email: string | null;
  phone: string | null;
  capturedAt: string;
}

/**
 * A nota fiscal (NFS-e) da fatura no admin (API-3g, plano §17; UX 6.10.3). Uma
 * nota por fatura paga ou quitada com crédito, com a competência no dia do
 * fechamento (Brasília). `NONE` = taxa líquida zero: não há nota, só a conta.
 */
export type InvoiceNfseStatus = "PENDING" | "ISSUED" | "FAILED" | "NONE";

export interface AdminInvoiceNfse {
  status: InvoiceNfseStatus;
  number: string | null;
  pdfUrl: string | null;
  issuedAt: string | null;
  /** Valor da nota. `null` = a API mandou um valor que não é centavos (a tela mostra "—"). */
  amountInCents: number | null;
  /** Dia do fechamento da fatura, em Brasília (`AAAA-MM-DD`). `null` = fora do formato ("—"). */
  competenceDate: DateKey | null;
  /** A conta da nota: Σ das taxas das linhas SERVICE, menos cupom e estorno parcial automático. */
  calc: string;
  /** A fonte da conta (texto pronto da API). */
  source: string;
  /** Só na FAILED: o motivo que a emissora devolveu. */
  failureReason: string | null;
  /**
   * Último dia (Brasília) da janela de 14 dias depois do pagamento em que a
   * varredura ainda reenvia. `null` = sem reenvio automático (6 reenvios feitos,
   * ou falha que reenviar não resolve, como tomador sem CPF/CNPJ).
   */
  retryUntil: DateKey | null;
  /** A partir de quando sai o próximo reenvio automático (ISO). `null` = nenhum pendente. */
  nextRetryAt: string | null;
  /** Só na FAILED cancelada de propósito na prefeitura (contrato 07, 6.1). Ausente nas outras. */
  cancelled?: true;
  /** Uma operação aberta cancelou a nota e vai trocá-la (contrato 07, 9.6). Vem com `PENDING`. */
  replacing?: true;
}

/**
 * Nota da mensalidade do plano cobrada na fatura (contrato 07, 5.3): uma por
 * linha, em campo próprio (o `nfse` é a nota da taxa). Os textos vêm prontos.
 */
export interface AdminInvoiceSubscriptionNfse {
  lineId: string;
  planName: string | null;
  /** `WAITING_PAYMENT` | `PENDING` | `ISSUED` | `FAILED`. */
  status: string;
  label: string;
  statusLabel: string;
  number: string | null;
  pdfUrl: string | null;
  issuedAt: string | null;
  amountInCents: number | null;
  calc: string;
  source: string;
  /** Só o painel recebe o motivo da falha. */
  failureReason: string | null;
  /** Cancelada na prefeitura de propósito. */
  cancelled?: true;
}

const NFSE_STATUSES: ReadonlySet<string> = new Set(["PENDING", "ISSUED", "FAILED", "NONE"]);

const textOrNull = (value: unknown): string | null =>
  typeof value === "string" && value !== "" ? value : null;

/** Centavos: inteiro, não negativo. Qualquer outra coisa é dado quebrado. */
const centsOrNull = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;

const DATE_KEY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const dateKeyOrNull = (value: unknown): DateKey | null =>
  typeof value === "string" && DATE_KEY.test(value) ? value : null;

/**
 * O link do PDF vai para um `href`: só `https:` passa. `javascript:`, `data:`,
 * `http:` ou texto que não é URL viram `null` (a tela diz que o PDF não está
 * disponível, em vez de abrir algo perigoso).
 */
function httpsUrlOrNull(value: unknown): string | null {
  const text = textOrNull(value)?.trim();
  if (!text) return null;
  try {
    return new URL(text).protocol === "https:" ? text : null;
  } catch {
    return null;
  }
}

/**
 * Lê o `nfse` do detalhe. Ausente (API anterior à 3g), nulo ou com situação
 * desconhecida → `null` (a tela diz quando a nota sai). Os campos só do admin
 * que faltarem ficam `null`; valor, competência ou PDF malformados também
 * (a situação da nota continua valendo).
 */
export function adminInvoiceNfseOf(raw: unknown): AdminInvoiceNfse | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.status !== "string" || !NFSE_STATUSES.has(r.status)) return null;
  return {
    status: r.status as InvoiceNfseStatus,
    number: textOrNull(r.number),
    pdfUrl: httpsUrlOrNull(r.pdfUrl),
    issuedAt: textOrNull(r.issuedAt),
    amountInCents: centsOrNull(r.amountInCents),
    competenceDate: dateKeyOrNull(r.competenceDate),
    calc: typeof r.calc === "string" ? r.calc : "",
    source: typeof r.source === "string" ? r.source : "",
    failureReason: textOrNull(r.failureReason),
    retryUntil: textOrNull(r.retryUntil),
    nextRetryAt: textOrNull(r.nextRetryAt),
    ...(r.status === "FAILED" && r.cancelled === true ? { cancelled: true as const } : {}),
    ...(r.status === "PENDING" && r.replacing === true ? { replacing: true as const } : {}),
  };
}

/** Lê o `subscriptionNfse` item a item: o quebrado sai da lista, os outros ficam. */
function adminSubscriptionNfseOf(raw: unknown): AdminInvoiceSubscriptionNfse[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item: unknown) => {
    const r = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const lineId = textOrNull(r.lineId);
    const status = textOrNull(r.status);
    const label = textOrNull(r.label);
    const statusLabel = textOrNull(r.statusLabel);
    if (!lineId || !status || !label || !statusLabel) return [];
    return [
      {
        lineId,
        planName: textOrNull(r.planName),
        status,
        label,
        statusLabel,
        number: textOrNull(r.number),
        pdfUrl: httpsUrlOrNull(r.pdfUrl),
        issuedAt: textOrNull(r.issuedAt),
        amountInCents: centsOrNull(r.amountInCents),
        calc: typeof r.calc === "string" ? r.calc : "",
        source: typeof r.source === "string" ? r.source : "",
        failureReason: textOrNull(r.failureReason),
        ...(status === "FAILED" && r.cancelled === true ? { cancelled: true as const } : {}),
      },
    ];
  });
}

/** Uma versão anterior da Nota de Débito, guardada antes da troca (contrato 07, 8.2). */
export interface DebitNoteVersion {
  version: number;
  number: string | null;
  issuedAt: string | null;
  replacedAt: string;
  reason: string;
}

export interface AdminInvoiceDebitNote {
  /** O que a Nota de Débito não acompanha, em frases prontas da API. Vazio = está certa. */
  outdated: string[];
  versions: DebitNoteVersion[];
}

/** Lê o `debitNote` do detalhe: o que vier quebrado sai, sem derrubar a fatura. */
function adminDebitNoteOf(raw: unknown): AdminInvoiceDebitNote | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const outdated = Array.isArray(r.outdated)
    ? r.outdated.flatMap((item: unknown) => textOrNull(item) ?? [])
    : [];
  const versions = (Array.isArray(r.versions) ? r.versions : []).flatMap((item: unknown) => {
    const v = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const replacedAt = textOrNull(v.replacedAt);
    if (typeof v.version !== "number" || !Number.isSafeInteger(v.version) || v.version < 1) {
      return [];
    }
    if (!replacedAt) return [];
    return [
      {
        version: v.version,
        number: textOrNull(v.number),
        issuedAt: textOrNull(v.issuedAt),
        replacedAt,
        reason: textOrNull(v.reason) ?? "",
      },
    ];
  });
  return { outdated, versions };
}

export interface AdminInvoiceDetail {
  invoice: Omit<AdminInvoiceListItem, "lastMessage"> & {
    closeReason: string | null;
    debitsInCents: number;
    creditsInCents: number;
    carryOverInCents: number;
    paidAmountInCents: number | null;
    dueAt: string;
    blockFrom: string;
    blockWaivedUntil: string | null;
    blockWaiver: { reason: string | null; by: string | null } | null;
    manualPayment: { reason: string | null; by: string | null } | null;
    taker: TakerSnapshot | null;
  };
  situation: AdminInvoiceSituation;
  /** Faixa vermelha: pagamento em dobro para devolver. */
  alerts: Array<{ code: "DOUBLE_PAYMENT"; at: string; text: string; note: string | null }>;
  report: InvoiceReport;
  charges: AdminInvoiceCharge[];
  inReview: { count: number; text: string | null };
  history: Array<{
    step: DunningStep;
    label: string;
    at: string;
    by: string;
    note: string | null;
    channels: ChannelResults | null;
    pending: boolean;
  }>;
  auditTrail: Array<{
    action: string;
    label: string;
    at: string;
    by: string;
    reason: string;
    before: Record<string, unknown>;
    after: Record<string, unknown>;
  }>;
  actions: {
    resend: ActionState;
    secondCopy: ActionState;
    markPaid: ActionState & { defaultAmountInCents: number; defaultPaidDate: DateKey };
    waiveBlock: ActionState & { suggestedUntil: DateKey; maxUntil: DateKey };
    /**
     * "Reemitir nota" da NFS-e RECUSADA da fatura. Ausente = API anterior à
     * reemissão manual: a tela não mostra o botão.
     */
    nfseReissue?: ActionState & {
      /** Frase pronta da API quando a nota vai sair com outro valor (contrato 07, 6.3). */
      notice?: string;
    };
    /**
     * Juntar e cancelar (contrato 07, 9.7): só com `INVOICE_OPERATIONS_ENABLED`
     * na API. Ausente = a tela não mostra o botão.
     */
    merge?: InvoiceMergeAction;
    cancel?: ActionState;
  };
  /**
   * A NFS-e da fatura (API-3g). `null` antes do pagamento, na cancelada, na
   * paga cuja nota ainda não foi pedida, ou com a API anterior ao campo.
   */
  nfse: AdminInvoiceNfse | null;
  /**
   * A operação de juntar ou cancelar aberta, ou a última (contrato 07, 9.7).
   * Só com `INVOICE_OPERATIONS_ENABLED` na API: ausente = tela de hoje.
   */
  operation?: InvoiceOperationView | null;
  /** A fatura que ficou no lugar desta. */
  mergedInto?: InvoiceRef | null;
  /** Ausente = API anterior ao campo. Lista vazia = fatura sem mensalidade. */
  subscriptionNfse?: AdminInvoiceSubscriptionNfse[];
  /**
   * Só com `INVOICE_DEBIT_NOTE_REFRESH_ENABLED` na API: ausente = desligada (ou
   * API anterior), `null` = a fatura não tem Nota de Débito.
   */
  debitNote?: AdminInvoiceDebitNote | null;
  /**
   * `chargePdfRoute` e `debitNotePdfRoute` só com `INVOICE_DOCUMENTS_V2_ENABLED`
   * (api #629, plano 2026-10-22 TD3.5); com eles, `pdfRoute` é o Fechamento
   * financeiro. A tela usa a presença como sinal e monta a URL com `invoicePath`.
   */
  links: {
    pdfRoute: string;
    contractorWebUrl: string;
    chargePdfRoute?: string;
    debitNotePdfRoute?: string;
  };
}

/** Um número do topo: valor, a conta (`calc`/`meta`) e a fonte (`source`/`help`). */
export interface SummaryCard {
  label: string;
  valueInCents: number;
  count: number;
  calc: string;
  source: string;
  meta: string;
  help: string;
}

/** Uma fatia de um número: quantos e quanto. */
export interface CountAndValue {
  count: number;
  valueInCents: number;
}

/**
 * O "Adiantado aos freelancers" separado pelo motivo de o Pix ter saído antes da
 * fatura paga (ADR-017, API #603): no encerramento (vaga de antes da regra ou
 * troca de modo), no teto, pelo "Pagar agora" do admin, ou com a fatura
 * cancelada. A soma das quatro é o valor do card.
 */
export interface AdvancedBreakdown {
  onCompletion: CountAndValue;
  deadline: CountAndValue;
  admin: CountAndValue;
  invoiceCancelled: CountAndValue;
}

/** Card "Retido aguardando a fatura" do resumo (ADR-017, API #603). */
export interface HeldSummaryCard extends SummaryCard {
  dueIn48hInCents: number;
  dueIn48hCount: number;
  overdueInCents: number;
  overdueCount: number;
  nextDeadlineAt: string | null;
}

export interface BillingSummary {
  period: { preset: string; start: string; end: string; label: string };
  generatedAt: string;
  cards: {
    upcoming: SummaryCard & { nextDueDate: DateKey | null };
    overdue: SummaryCard & { companies: number; oldestDays: number };
    blockedCompanies: SummaryCard & { blockEnabled: boolean };
    received: SummaryCard & {
      pix: { count: number; valueInCents: number };
      manual: { count: number; valueInCents: number };
    };
    unbilled: SummaryCard & { companies: number; lineCount: number };
    advanced: SummaryCard & {
      frontedInCents: number;
      frontedCount: number;
      coveredInCents: number;
      coveredCount: number;
      /** Aditivo (API #603). Ausente na API de antes: a composição não aparece. */
      breakdown?: AdvancedBreakdown;
    };
    /** Aditivo (API #603). Ausente na API de antes: o card não aparece. */
    held?: HeldSummaryCard;
  };
  receivableTotal: { label: string; valueInCents: number; calc: string; source: string };
  doublePayments: {
    count: number;
    text: string | null;
    calc: string;
    source: string;
    latest: Array<{ invoiceId: string; number: string; companyName: string | null; at: string }>;
  };
}

// ─── Empresas faturadas (aba do Financeiro) ──────────────────────────────────

/** Um número da linha da empresa: pronto para a célula, com a conta e a fonte. */
export interface CompanyFigure {
  valueInCents: number;
  count: number;
  /** "2 vagas · R$ 249,62". */
  label: string;
  calc: string;
  source: string;
}

export type BillingCompanyStandingCode = "EM_DIA" | "VENCIDA" | "BLOQUEADA";

export interface BillingCompanyItem {
  /** User.id do dono da empresa. */
  contractorUserId: string;
  name: string | null;
  /** CNPJ (ou CPF) só com dígitos. */
  document: string | null;
  mode: BillingMode;
  /** "Faturado semanal"; "Pré-pago (com pendência)" para quem voltou ao pré-pago. */
  modeLabel: string;
  modeSince: string | null;
  nextClose: {
    closeDate: DateKey;
    dueDate: DateKey;
    /** "sex 16/10, 08:00 · vence seg 19/10". */
    label: string;
    /** Aviso quando, por enquanto, nada cai neste fechamento. */
    note: string | null;
    calc: string;
    source: string;
  } | null;
  openPeriod: CompanyFigure & { debitsInCents: number; creditsInCents: number };
  acceptedUpcoming: CompanyFigure & { nextServiceDate: DateKey | null };
  inReview: CompanyFigure;
  /** Terminou há mais de 35 dias sem desfecho (precisa do suporte). Ausente em API anterior. */
  stale?: CompanyFigure & { oldestEndDate: DateKey | null };
  openInvoices: CompanyFigure & { nextDueDate: DateKey | null };
  standing: {
    code: BillingCompanyStandingCode;
    /** "Em dia", "Vencida há 3 dias", "Bloqueada · vencida há 5 dias". */
    label: string;
    overdueDays: number;
    calc: string | null;
  };
}

/** Corpo do `GET /v1/admin/billing/companies`. */
export interface BillingCompanies {
  generatedAt: string;
  /** `false` com a chave do faturamento desligada (lista vazia). */
  invoicingEnabled: boolean;
  blockEnabled?: boolean;
  /** "06:00" ou "08:00" (plano 2026-10-22 §2.8). Ausente na API de antes: vale "08:00". */
  closeHourLabel?: string;
  cards: {
    companies: SummaryCard & {
      weekly: number;
      biweekly: number;
      monthly: number;
      prepaidWithPending: number;
    };
    unbilled: SummaryCard;
    accepted: SummaryCard & {
      inReviewCount: number;
      inReviewInCents: number;
      staleCount?: number;
      staleInCents?: number;
    };
  };
  items: BillingCompanyItem[];
}

export type SummaryPeriod =
  | "today"
  | "yesterday"
  | "7d"
  | "30d"
  | "90d"
  | "this_month"
  | "last_month"
  | "custom";

export type ResendChannel = "push" | "email";

export interface ResendResult {
  copy: string;
  label: string;
  channels: ChannelResults;
}

export interface SecondCopyResult {
  attempt: number;
  brCode: string | null;
  qrCodeImage: string | null;
  paymentLinkUrl: string | null;
  dueDate: DateKey | null;
  status: string;
}

export interface MarkPaidResult {
  invoice: {
    id: string;
    number: string;
    status: InvoiceStatus;
    paidVia: "PIX" | "MANUAL" | null;
    paidAt: string | null;
    paidAmountInCents: number | null;
    totalInCents: number;
  };
  /** O Pix pendente na Woovi: cancelado, nenhum, sem o gateway ligado, ou falhou. */
  pendingCharge: "CANCELLED" | "NONE" | "NO_PROVIDER" | "FAILED";
}

export interface WaiveBlockResult {
  invoice: { id: string; number: string; status: InvoiceStatus; blockWaivedUntil: string | null };
  until: DateKey;
  situation: AdminInvoiceSituation;
}

/** Situação da nota logo depois da reemissão. */
export type InvoiceNfseReissueStatus = "PENDING" | "ISSUED" | "FAILED";

export interface InvoiceNfseReissueResult {
  /**
   * PENDING = enviada à prefeitura (responde em minutos); ISSUED = emitida na
   * hora; FAILED = recusada de novo. `null` = a API mandou outra coisa (a tela
   * não afirma o resultado, só recarrega a nota).
   */
  status: InvoiceNfseReissueStatus | null;
  number: string | null;
  failureReason: string | null;
  /** Só com o recálculo ligado na API: o valor enviado agora e o anterior. */
  amountInCents?: number;
  previousAmountInCents?: number;
}

const REISSUE_STATUSES: ReadonlySet<string> = new Set(["PENDING", "ISSUED", "FAILED"]);

export interface AdjustmentInput {
  /** DEBIT = cobrança, CREDIT = desconto. */
  direction: "DEBIT" | "CREDIT";
  amountInCents: number;
  reason: string;
  vacancyId?: string | null;
  /** Gerado UMA vez ao abrir o diálogo: clique duplo não lança duas vezes. */
  requestId: string;
}

export interface AdjustmentResult {
  line: { id: string; kind: string; direction: "DEBIT" | "CREDIT"; amountInCents: number };
  /** O mesmo pedido já tinha sido gravado (clique duplo, nova tentativa). */
  replayed: boolean;
}

// ─── Funções ────────────────────────────────────────────────────────────────

const invoicePath = (id: string) => `/billing/invoices/${encodeURIComponent(id)}`;
const contractorPath = (contractorUserId: string) =>
  `/billing/contractors/${encodeURIComponent(contractorUserId)}`;

/** Tira filtro vazio (a API recusa campo inválido e "" não é filtro). */
function compact(params: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    const clean = typeof value === "string" ? value.trim() : value;
    if (clean === "") continue;
    out[key] = clean;
  }
  return out;
}

export async function listAdminInvoices(params: AdminInvoiceListParams = {}): Promise<AdminInvoiceList> {
  const res = await billingApi.get("/billing/invoices", { params: compact({ ...params }) });
  const meta = res.data.meta ?? {};
  return {
    items: res.data.data ?? [],
    page: meta.page ?? 1,
    pageSize: meta.pageSize ?? 20,
    total: meta.total ?? 0,
    hasMore: meta.hasMore ?? false,
  };
}

function actionStateOf(raw: unknown): ActionState | undefined {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return typeof r.enabled === "boolean" ? { enabled: r.enabled, reason: textOrNull(r.reason) } : undefined;
}

/** `actions.merge`/`cancel` conferidos; o que vier quebrado sai, com os outros botões intactos. */
function operationActionsOf(actions: Record<string, unknown>): Record<string, unknown> {
  const { merge: rawMerge, cancel: rawCancel, ...rest } = actions;
  const merge = actionStateOf(rawMerge);
  const cancel = actionStateOf(rawCancel);
  const list = (rawMerge as { candidates?: unknown } | undefined)?.candidates;
  const candidates = (Array.isArray(list) ? list : []).flatMap((item: unknown) => {
    const c = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const id = textOrNull(c.id);
    const number = textOrNull(c.number);
    const totalInCents = centsOrNull(c.totalInCents);
    const dueDate = dateKeyOrNull(c.dueDate);
    if (!id || !number || totalInCents === null || !dueDate) return [];
    return [{ id, number, totalInCents, dueDate }];
  });
  return {
    ...rest,
    ...(merge ? { merge: { ...merge, candidates } } : {}),
    ...(cancel ? { cancel } : {}),
  };
}

export async function getAdminInvoice(id: string): Promise<AdminInvoiceDetail> {
  const res = await billingApi.get(invoicePath(id));
  const detail = res.data.data;
  return {
    ...detail,
    nfse: adminInvoiceNfseOf(detail?.nfse),
    ...(detail?.subscriptionNfse === undefined
      ? {}
      : { subscriptionNfse: adminSubscriptionNfseOf(detail.subscriptionNfse) }),
    ...(detail?.debitNote === undefined ? {} : { debitNote: adminDebitNoteOf(detail.debitNote) }),
    ...(detail?.actions?.merge === undefined && detail?.actions?.cancel === undefined
      ? {}
      : { actions: operationActionsOf(detail.actions) }),
    ...(detail?.operation === undefined ? {} : { operation: operationViewOf(detail.operation) }),
    ...(detail?.mergedInto === undefined ? {} : { mergedInto: invoiceRefOf(detail.mergedInto) }),
  };
}

/** O PDF precisa do token: baixa como blob pelo cliente autenticado. */
export async function downloadAdminInvoicePdf(id: string): Promise<Blob> {
  const res = await billingApi.get(`${invoicePath(id)}/pdf`, { responseType: "blob" });
  return res.data;
}

/** Cobrança (Pix) da fatura em PDF, a mesma da empresa (api #629). */
export async function downloadAdminInvoiceChargePdf(id: string): Promise<Blob> {
  const res = await billingApi.get(`${invoicePath(id)}/charge.pdf`, { responseType: "blob" });
  return res.data;
}

/** Nota de Débito da fatura em PDF (api #629). Sem ND, 404 `DEBIT_NOTE_NOT_FOUND`. */
export async function downloadAdminInvoiceDebitNotePdf(id: string): Promise<Blob> {
  const res = await billingApi.get(`${invoicePath(id)}/debit-note.pdf`, { responseType: "blob" });
  return res.data;
}

/** A Nota de Débito de uma versão anterior, em PDF. */
export async function downloadAdminInvoiceDebitNoteVersionPdf(
  id: string,
  version: number,
): Promise<Blob> {
  const res = await billingApi.get(`${invoicePath(id)}/debit-note-versions/${version}.pdf`, {
    responseType: "blob",
  });
  return res.data;
}

export interface DebitNoteRefreshInput {
  reason: string;
  /** As frases de `outdated` que a tela mostrou: diferente do de agora, a API recusa (409 `INVOICE_CHANGED`). */
  expected: { changes: string[] };
}

export interface DebitNoteRefreshResult {
  /** `null` = a API mandou outra coisa (a tela só recarrega). */
  status: "UPDATED" | "UNCHANGED" | null;
  number: string | null;
  previousNumber: string | null;
  /** O que mudou, em frases prontas da API. */
  changes: string[];
}

/** "Atualizar Nota de Débito" (FINANCE): a versão de agora fica guardada na API. */
export async function refreshInvoiceDebitNote(
  id: string,
  input: DebitNoteRefreshInput,
): Promise<DebitNoteRefreshResult> {
  const res = await billingApi.post(`${invoicePath(id)}/debit-note/refresh`, {
    reason: input.reason.trim(),
    expected: input.expected,
  });
  const raw = (res.data?.data ?? {}) as Record<string, unknown>;
  return {
    status: raw.status === "UPDATED" || raw.status === "UNCHANGED" ? raw.status : null,
    number: textOrNull(raw.number),
    previousNumber: textOrNull(raw.previousNumber),
    changes: Array.isArray(raw.changes)
      ? raw.changes.flatMap((item: unknown) => textOrNull(item) ?? [])
      : [],
  };
}

export async function resendInvoice(
  id: string,
  input: { reason: string; channels?: ResendChannel[] },
): Promise<ResendResult> {
  const res = await billingApi.post(`${invoicePath(id)}/resend`, {
    reason: input.reason.trim(),
    ...(input.channels ? { channels: input.channels } : {}),
  });
  return res.data.data;
}

/** 2ª via do Pix. `null` = a API não devolveu cobrança (sem o gateway, vem 503 antes). */
export async function issueSecondCopy(
  id: string,
  input: { reason: string },
): Promise<SecondCopyResult | null> {
  const res = await billingApi.post(`${invoicePath(id)}/charges`, { reason: input.reason.trim() });
  return res.data.data ?? null;
}

export async function markInvoicePaid(
  id: string,
  input: { reason: string; paidAt?: DateKey; amountInCents?: number },
): Promise<MarkPaidResult> {
  const res = await billingApi.post(
    `${invoicePath(id)}/mark-paid`,
    compact({ reason: input.reason, paidAt: input.paidAt, amountInCents: input.amountInCents }),
  );
  return res.data.data;
}

export async function waiveInvoiceBlock(
  id: string,
  input: { reason: string; until: DateKey },
): Promise<WaiveBlockResult> {
  const res = await billingApi.post(
    `${invoicePath(id)}/waive-block`,
    compact({ reason: input.reason, until: input.until }),
  );
  return res.data.data;
}

export async function createBillingAdjustment(
  contractorUserId: string,
  input: AdjustmentInput,
): Promise<AdjustmentResult> {
  const res = await billingApi.post(
    `${contractorPath(contractorUserId)}/adjustments`,
    compact({
      direction: input.direction,
      amountInCents: input.amountInCents,
      reason: input.reason,
      vacancyId: input.vacancyId,
      requestId: input.requestId,
    }),
  );
  return res.data.data;
}

/**
 * Reemite a NFS-e RECUSADA da fatura (FINANCE). A nota vai de novo para a
 * prefeitura com os dados ATUAIS da empresa; a fatura não muda. A resposta é
 * lida campo a campo: situação desconhecida vira `null`, nunca um "emitida".
 */
export async function reissueInvoiceNfse(
  id: string,
  input: { reason: string },
): Promise<InvoiceNfseReissueResult> {
  const res = await billingApi.post(`${invoicePath(id)}/nfse/reissue`, {
    reason: input.reason.trim(),
  });
  const raw = (res.data?.data ?? {}) as Record<string, unknown>;
  const amount = centsOrNull(raw.amountInCents);
  const previous = centsOrNull(raw.previousAmountInCents);
  return {
    ...(amount !== null && previous !== null
      ? { amountInCents: amount, previousAmountInCents: previous }
      : {}),
    status:
      typeof raw.status === "string" && REISSUE_STATUSES.has(raw.status)
        ? (raw.status as InvoiceNfseReissueStatus)
        : null,
    number: textOrNull(raw.number),
    failureReason: textOrNull(raw.failureReason),
  };
}

// ─── Juntar e cancelar fatura (contrato 07, 9.7) ──────────────────────────────

export type InvoiceOperationKind = "MERGE" | "CANCEL";

/** Uma fatura como está ou como ficaria, na prévia. */
export interface InvoiceSide {
  id: string;
  number: string;
  status: string;
  periodStart: DateKey;
  periodEnd: DateKey;
  dueDate: DateKey;
  lineCount: number;
  serviceCount: number;
  totalInCents: number;
}

/** Os números que a pessoa viu: voltam para a API junto com a confirmação. */
export interface InvoiceOperationExpected {
  sourceTotalInCents: number;
  sourceLineCount: number;
  targetTotalInCents: number | null;
  targetLineCount: number | null;
}

/** A parte da prévia que a tela mostra. Os textos vêm prontos da API. */
export interface InvoiceOperationPreview {
  kind: InvoiceOperationKind;
  allowed: boolean;
  blockers: Array<{ code: string; message: string }>;
  source: { before: InvoiceSide; after: InvoiceSide };
  /** Só ao juntar. */
  target: { before: InvoiceSide; after: InvoiceSide } | null;
  totalCalc: string;
  effects: string[];
  expected: InvoiceOperationExpected;
}

export type InvoiceOperationStatus = "RUNNING" | "ATTENTION" | "DONE" | "ABORTED" | "CLOSED";

/** A resposta do pedido: só o que o aviso de depois precisa. */
export interface InvoiceOperationResult {
  /** `null` = a API mandou outra coisa (a tela não afirma o resultado). */
  status: InvoiceOperationStatus | null;
  steps: Array<{ key: string; label: string; state: string; detail: string | null }>;
  sourceInvoice: InvoiceRef | null;
  targetInvoice: InvoiceRef | null;
}

export interface InvoiceRef {
  id: string;
  number: string;
}

/** O andamento como o painel o mostra: textos, passos e botões são os da API. */
export interface InvoiceOperationView extends InvoiceOperationResult {
  id: string;
  kind: InvoiceOperationKind | null;
  statusLabel: string | null;
  requestedBy: string | null;
  reason: string | null;
  createdAt: string | null;
  finishedAt: string | null;
  canRetry: boolean;
  canAbandon: boolean;
  canClose: boolean;
}

const OPERATION_STATUSES: ReadonlySet<string> = new Set([
  "RUNNING",
  "ATTENTION",
  "DONE",
  "ABORTED",
  "CLOSED",
]);

const recordOf = (value: unknown): Record<string, unknown> =>
  (value && typeof value === "object" ? value : {}) as Record<string, unknown>;

/**
 * A prévia é o que a pessoa confirma: qualquer pedaço quebrado derruba a
 * leitura inteira (a tela mostra erro, nunca uma prévia pela metade).
 */
function previewOf(raw: unknown): InvoiceOperationPreview {
  const broken = () => new Error("Prévia fora do formato.");
  const text = (value: unknown): string => {
    if (typeof value !== "string" || value === "") throw broken();
    return value;
  };
  const cents = (value: unknown): number => {
    const read = centsOrNull(value);
    // Total negativo não existe em fatura; contagem também não.
    if (read === null) throw broken();
    return read;
  };
  const side = (value: unknown): InvoiceSide => {
    const s = recordOf(value);
    return {
      id: text(s.id),
      number: text(s.number),
      status: text(s.status),
      periodStart: text(s.periodStart),
      periodEnd: text(s.periodEnd),
      dueDate: text(s.dueDate),
      lineCount: cents(s.lineCount),
      serviceCount: cents(s.serviceCount),
      totalInCents: cents(s.totalInCents),
    };
  };
  const pair = (value: unknown) => {
    const p = recordOf(value);
    return { before: side(p.before), after: side(p.after) };
  };

  const r = recordOf(raw);
  if (r.kind !== "MERGE" && r.kind !== "CANCEL") throw broken();
  if (typeof r.allowed !== "boolean" || !Array.isArray(r.blockers) || !Array.isArray(r.effects)) {
    throw broken();
  }
  const merge = r.kind === "MERGE";
  const e = recordOf(r.expected);
  return {
    kind: r.kind,
    allowed: r.allowed,
    blockers: r.blockers.map((item: unknown) => ({
      code: text(recordOf(item).code),
      message: text(recordOf(item).message),
    })),
    source: pair(r.source),
    target: merge ? pair(r.target) : null,
    totalCalc: text(r.totalCalc),
    effects: r.effects.map(text),
    expected: {
      sourceTotalInCents: cents(e.sourceTotalInCents),
      sourceLineCount: cents(e.sourceLineCount),
      targetTotalInCents: merge ? cents(e.targetTotalInCents) : null,
      targetLineCount: merge ? cents(e.targetLineCount) : null,
    },
  };
}

function invoiceRefOf(value: unknown): InvoiceRef | null {
  const id = textOrNull(recordOf(value).id);
  const number = textOrNull(recordOf(value).number);
  return id && number ? { id, number } : null;
}

function operationResultOf(raw: unknown): InvoiceOperationResult {
  const r = recordOf(raw);
  return {
    status:
      typeof r.status === "string" && OPERATION_STATUSES.has(r.status)
        ? (r.status as InvoiceOperationStatus)
        : null,
    steps: (Array.isArray(r.steps) ? r.steps : []).map((item: unknown) => {
      const s = recordOf(item);
      return {
        key: textOrNull(s.key) ?? "",
        label: textOrNull(s.label) ?? "",
        state: textOrNull(s.state) ?? "",
        detail: textOrNull(s.detail),
      };
    }),
    sourceInvoice: invoiceRefOf(r.sourceInvoice),
    targetInvoice: invoiceRefOf(r.targetInvoice),
  };
}

/** Sem `id` não há o que mostrar nem o que pedir: `null`. */
function operationViewOf(raw: unknown): InvoiceOperationView | null {
  const r = recordOf(raw);
  const id = textOrNull(r.id);
  if (!id) return null;
  return {
    ...operationResultOf(r),
    id,
    kind: r.kind === "MERGE" || r.kind === "CANCEL" ? r.kind : null,
    statusLabel: textOrNull(r.statusLabel),
    requestedBy: textOrNull(r.requestedBy),
    reason: textOrNull(r.reason),
    createdAt: textOrNull(r.createdAt),
    finishedAt: textOrNull(r.finishedAt),
    canRetry: r.canRetry === true,
    canAbandon: r.canAbandon === true,
    canClose: r.canClose === true,
  };
}

export type InvoiceOperationDecision = "retry" | "abandon" | "close";

async function decideInvoiceOperation(
  operationId: string,
  decision: InvoiceOperationDecision,
  reason: string,
): Promise<InvoiceOperationView | null> {
  const res = await billingApi.post(
    `/billing/invoice-operations/${encodeURIComponent(operationId)}/${decision}`,
    { reason: reason.trim() },
  );
  return operationViewOf(res.data?.data);
}

/** "Tentar de novo": continua a operação parada. */
export const retryInvoiceOperation = (operationId: string, input: { reason: string }) =>
  decideInvoiceOperation(operationId, "retry", input.reason);

/** "Desistir": só antes de as faturas mudarem. */
export const abandonInvoiceOperation = (operationId: string, input: { reason: string }) =>
  decideInvoiceOperation(operationId, "abandon", input.reason);

/** "Encerrar com pendência": nada mais é feito sozinho. */
export const closeInvoiceOperation = (operationId: string, input: { reason: string }) =>
  decideInvoiceOperation(operationId, "close", input.reason);

/** O que aconteceria. Não grava nada. */
export async function previewInvoiceOperation(
  id: string,
  input: { kind: InvoiceOperationKind; targetInvoiceId?: string },
): Promise<InvoiceOperationPreview> {
  const res = await billingApi.get(`${invoicePath(id)}/operation-preview`, {
    params: compact({ kind: input.kind, targetInvoiceId: input.targetInvoiceId }),
  });
  return previewOf(res.data?.data);
}

export interface InvoiceOperationRequest {
  /** O mesmo pedido repetido (clique duplo, queda de rede) não cria outra operação. */
  requestId: string;
  reason: string;
  expected: InvoiceOperationExpected;
}

/** A fatura `id` entra na `targetInvoiceId` e deixa de existir. */
export async function mergeInvoice(
  id: string,
  input: InvoiceOperationRequest & { targetInvoiceId: string },
): Promise<InvoiceOperationResult> {
  const res = await billingApi.post(`${invoicePath(id)}/merge`, {
    requestId: input.requestId,
    targetInvoiceId: input.targetInvoiceId,
    reason: input.reason.trim(),
    expected: input.expected,
  });
  return operationResultOf(res.data?.data);
}

export async function cancelInvoice(
  id: string,
  input: InvoiceOperationRequest,
): Promise<InvoiceOperationResult> {
  const res = await billingApi.post(`${invoicePath(id)}/cancel`, {
    requestId: input.requestId,
    reason: input.reason.trim(),
    expected: input.expected,
  });
  return operationResultOf(res.data?.data);
}

/** Fecha agora uma fatura extraordinária com o que está aberto. */
export async function closeInvoiceNow(
  contractorUserId: string,
  input: { reason: string },
): Promise<Omit<AdminInvoiceListItem, "lastMessage">> {
  const res = await billingApi.post(`${contractorPath(contractorUserId)}/close-now`, {
    reason: input.reason.trim(),
  });
  return res.data.data;
}

/** Indicadores do topo. O período vale só para o "Recebido" (padrão: o mês corrente). */
export async function getBillingSummary(
  params: { period?: SummaryPeriod; from?: DateKey; to?: DateKey } = {},
): Promise<BillingSummary> {
  const res = await billingApi.get("/billing/summary", { params: compact({ ...params }) });
  return res.data.data;
}

/** Empresas no faturado (e quem voltou ao pré-pago com pendência), com os números de cada uma. */
export async function getBillingCompanies(): Promise<BillingCompanies> {
  const res = await billingApi.get("/billing/companies");
  return res.data.data;
}

/** Erro de uma rota de faturamento: o que a tela precisa para decidir o texto. */
export function billingErrorOf(err: unknown): {
  status: number | null;
  code: string | null;
  message: string | null;
} {
  const { status, code, message } = apiErrorOf(err);
  return { status, code, message };
}
