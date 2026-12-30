"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { apiErrorOf } from "../infrastructure/api-error";
import {
  abandonInvoiceOperation,
  cancelInvoice,
  closeInvoiceOperation,
  retryInvoiceOperation,
  type AdminInvoiceDetail,
  type InvoiceOperationDecision,
  mergeInvoice,
  previewInvoiceOperation,
  type InvoiceOperationKind,
  type InvoiceOperationRequest,
  type InvoiceOperationView,
  closeInvoiceNow,
  createBillingAdjustment,
  getAdminInvoice,
  getBillingCompanies,
  getBillingSummary,
  issueSecondCopy,
  listAdminInvoices,
  markInvoicePaid,
  refreshInvoiceDebitNote,
  reissueInvoiceNfse,
  resendInvoice,
  waiveInvoiceBlock,
  type AdjustmentInput,
  type AdminInvoiceListParams,
  type DebitNoteRefreshInput,
  type ResendChannel,
  type SummaryPeriod,
} from "../infrastructure/billing-api";
import type { DateKey } from "../infrastructure/billing-mode-api";

export const billingKeys = {
  all: ["admin", "billing"] as const,
  list: (params: AdminInvoiceListParams) => ["admin", "billing", "invoices", params] as const,
  detail: (id: string) => ["admin", "billing", "invoice", id] as const,
  summary: (params: { period?: SummaryPeriod; from?: DateKey; to?: DateKey }) =>
    ["admin", "billing", "summary", params] as const,
  companies: ["admin", "billing", "companies"] as const,
};

/** 4xx não muda tentando de novo (403 sem FINANCE, 404 rota fora do ar ou fatura). */
function retryUnlessClientError(failureCount: number, error: unknown): boolean {
  const status = apiErrorOf(error).status;
  if (status !== null && status >= 400 && status < 500) return false;
  return failureCount < 2;
}

export function useAdminInvoices(params: AdminInvoiceListParams) {
  return useQuery({
    queryKey: billingKeys.list(params),
    queryFn: () => listAdminInvoices(params),
    placeholderData: keepPreviousData,
    staleTime: 15000,
    retry: retryUnlessClientError,
  });
}

/** De quanto em quanto a fatura é relida com uma operação rodando (contrato 07, 10). */
export const OPERATION_POLL_MS = 5000;

const operationRunning = (detail: AdminInvoiceDetail | undefined) =>
  detail?.operation?.status === "RUNNING";

/**
 * A fatura. Com uma operação `RUNNING`, relê sozinha enquanto a aba está visível
 * e ao voltar para ela; em qualquer outra situação, não consulta.
 */
export function useAdminInvoice(
  id: string,
  options: { onOperationFinished?: (operation: InvoiceOperationView) => void } = {},
) {
  const onFinished = useRef(options.onOperationFinished);
  useEffect(() => {
    onFinished.current = options.onOperationFinished;
  });
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: billingKeys.detail(id),
    queryFn: () => getAdminInvoice(id),
    enabled: !!id,
    staleTime: 15000,
    retry: retryUnlessClientError,
    refetchInterval: (q) => (operationRunning(q.state.data) ? OPERATION_POLL_MS : false),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: (q) => (operationRunning(q.state.data) ? "always" : false),
  });

  // A operação saiu de `RUNNING`: a lista, os indicadores e a outra fatura mudaram.
  const operation = query.data?.operation;
  const status = operation?.status;
  const previous = useRef({ id, status });
  useEffect(() => {
    const before = previous.current;
    previous.current = { id, status };
    if (before.id === id && before.status === "RUNNING" && status && status !== "RUNNING") {
      void invalidateAfterAction(qc);
      if (operation) onFinished.current?.(operation);
    }
    // Só a mudança de situação interessa: a `operation` de cada releitura é outro objeto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qc, id, status]);

  return query;
}

export function useBillingSummary(
  params: { period?: SummaryPeriod; from?: DateKey; to?: DateKey } = {},
) {
  return useQuery({
    queryKey: billingKeys.summary(params),
    queryFn: () => getBillingSummary(params),
    placeholderData: keepPreviousData,
    staleTime: 15000,
    retry: retryUnlessClientError,
  });
}

/**
 * Aba "Empresas faturadas". Sob o prefixo `admin/billing`: toda ação de fatura
 * e a troca do modo de cobrança a recarregam. Recarrega sozinha a cada minuto
 * (o painel não recarrega ao voltar para a aba do navegador).
 */
export function useBillingCompanies(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: billingKeys.companies,
    queryFn: getBillingCompanies,
    enabled: options.enabled ?? true,
    staleTime: 15000,
    refetchInterval: 60000,
    retry: retryUnlessClientError,
  });
}

/**
 * Depois de qualquer ação: a lista, o detalhe e os indicadores (prefixo
 * `admin/billing`), o resumo do Financeiro (baixa manual vira entrada) e a
 * lista de Empresas (o selo "bloqueada").
 */
function invalidateAfterAction(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: billingKeys.all }),
    qc.invalidateQueries({ queryKey: ["admin", "finance"] }),
    qc.invalidateQueries({ queryKey: ["admin", "contractors"] }),
  ]);
}

/**
 * Erros que dizem que a tela está velha (a fatura já foi paga ou cancelada, a
 * chave foi desligada, não havia nada a faturar; na reemissão da nota: a nota
 * já não está recusada, outra reemissão está em andamento, a fatura não está
 * paga, a nota sumiu ou a emissão está desligada): recarrega tudo, para o
 * detalhe não seguir com as ações ligadas.
 */
const STALE_CODES = new Set([
  "INVOICE_NOT_OPEN",
  "FEATURE_DISABLED",
  "NOTHING_TO_INVOICE",
  "INVOICE_NOT_PAID",
  "NFSE_NOT_FOUND",
  "NFSE_NOT_FAILED",
  "NFSE_REISSUE_IN_PROGRESS",
  "NFSE_DISABLED",
  "DEBIT_NOTE_NOT_FOUND",
  "INVOICE_CANCELLED",
  "INVOICE_CHANGED",
  "INVOICE_ALREADY_PAID",
  "INVOICE_OPERATION_IN_PROGRESS",
]);

function refreshIfStale(qc: QueryClient, error: unknown) {
  const code = apiErrorOf(error).code;
  if (code && STALE_CODES.has(code)) return invalidateAfterAction(qc);
}

export function useResendInvoice(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { reason: string; channels?: ResendChannel[] }) => resendInvoice(id, input),
    onSuccess: () => invalidateAfterAction(qc),
    onError: (error) => refreshIfStale(qc, error),
  });
}

export function useIssueSecondCopy(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { reason: string }) => issueSecondCopy(id, input),
    onSuccess: () => invalidateAfterAction(qc),
    onError: (error) => refreshIfStale(qc, error),
  });
}

export function useMarkInvoicePaid(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { reason: string; paidAt?: DateKey; amountInCents?: number }) =>
      markInvoicePaid(id, input),
    onSuccess: () => invalidateAfterAction(qc),
    onError: (error) => refreshIfStale(qc, error),
  });
}

export function useWaiveInvoiceBlock(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { reason: string; until: DateKey }) => waiveInvoiceBlock(id, input),
    onSuccess: () => invalidateAfterAction(qc),
    onError: (error) => refreshIfStale(qc, error),
  });
}

export function useBillingAdjustment(contractorUserId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AdjustmentInput) => createBillingAdjustment(contractorUserId, input),
    onSuccess: () => invalidateAfterAction(qc),
    onError: (error) => refreshIfStale(qc, error),
  });
}

export function useCloseInvoiceNow(contractorUserId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { reason: string }) => closeInvoiceNow(contractorUserId, input),
    onSuccess: () => invalidateAfterAction(qc),
    onError: (error) => refreshIfStale(qc, error),
  });
}

/**
 * A fatura lida agora na API, para o que depende do estado no momento do clique
 * (o que a tela tem em memória pode estar velho). Atualiza a tela quando dá certo;
 * quando falha, não põe a página em erro.
 */
export function useFreshInvoice(id: string) {
  const qc = useQueryClient();
  return async () => {
    const detail = await getAdminInvoice(id);
    qc.setQueryData(billingKeys.detail(id), detail);
    return detail;
  };
}

/** "Reemitir nota": a NFS-e recusada da fatura vai de novo para a prefeitura. */
export function useReissueInvoiceNfse(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { reason: string }) => reissueInvoiceNfse(id, input),
    onSuccess: () => invalidateAfterAction(qc),
    onError: (error) => refreshIfStale(qc, error),
  });
}

/** "Atualizar Nota de Débito": a loja passa a baixar a versão nova. */
export function useRefreshDebitNote(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: DebitNoteRefreshInput) => refreshInvoiceDebitNote(id, input),
    onSuccess: () => invalidateAfterAction(qc),
    onError: (error) => refreshIfStale(qc, error),
  });
}

/**
 * A prévia de juntar ou cancelar. Fora do prefixo `admin/billing` e sem
 * recarregar sozinha: a confirmação leva o `expected` do que está na tela. Só
 * muda quando a pessoa troca de fatura ou pede de novo.
 */
export function useInvoiceOperationPreview(
  id: string,
  input: { kind: InvoiceOperationKind; targetInvoiceId?: string },
  options: { enabled: boolean },
) {
  return useQuery({
    queryKey: ["admin", "billing-operation-preview", id, input],
    queryFn: () => previewInvoiceOperation(id, input),
    enabled: options.enabled,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
}

/** Confirma a operação: juntar (com `targetInvoiceId`) ou cancelar. */
export function useStartInvoiceOperation(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: InvoiceOperationRequest & { targetInvoiceId?: string }) =>
      input.targetInvoiceId
        ? mergeInvoice(id, { ...input, targetInvoiceId: input.targetInvoiceId })
        : cancelInvoice(id, input),
    onSuccess: () => invalidateAfterAction(qc),
    onError: (error) => refreshIfStale(qc, error),
  });
}

/** Tentar de novo, desistir ou encerrar. Com erro ou sem, a fatura é lida de novo. */
export function useInvoiceOperationDecision(operationId: string, decision: InvoiceOperationDecision) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { reason: string }) => {
      if (decision === "retry") return retryInvoiceOperation(operationId, input);
      if (decision === "abandon") return abandonInvoiceOperation(operationId, input);
      return closeInvoiceOperation(operationId, input);
    },
    onSettled: () => invalidateAfterAction(qc),
  });
}

/** Relê o que depende da fatura (pedido que ficou sem resposta). */
export function useRefreshBilling() {
  const qc = useQueryClient();
  return () => invalidateAfterAction(qc);
}
