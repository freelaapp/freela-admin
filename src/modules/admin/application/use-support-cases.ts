"use client";

import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  assumeSupportCase,
  closeSupportCase,
  decideNotArrivedReview,
  getSupportCase,
  listSupportCases,
  recordSupportContact,
  type SupportCaseFilter,
} from "../infrastructure/support-cases-api";
import { adminConfirmPrestartByPhone } from "../infrastructure/admin-api";
import { getVacancyOperations } from "../infrastructure/vacancy-ops-api";
import { isSupportQueueDisabled } from "./support-queue-presentation";

const KEY = ["admin", "support-cases"] as const;

/** De quanto em quanto a fila se atualiza sozinha, com a aba aberta (noite 17→18/11, C3). */
export const SUPPORT_QUEUE_POLL_MS = 30_000;
/** Trocar de aba (Abertos / Comigo / Fechados hoje) com a lista mais velha que isto recarrega. */
const SUPPORT_QUEUE_STALE_MS = 15_000;

/**
 * A fila do suporte acompanha as vagas (noite 17→18/11, C3; antes era 60 s e o padrão global de
 * 5 min sem recarga ao voltar para a aba):
 *  - a cada 30 s com a aba do navegador visível (em segundo plano o TanStack pausa);
 *  - na volta para a aba do navegador (o padrão global desliga isso; aqui liga);
 *  - ao trocar de aba da fila, se a lista tem mais de 15 s.
 * Chave desligada na API (404 `FEATURE_DISABLED`): não tenta de novo nem recarrega; a página diz
 * que a fila ainda não está ligada.
 */
export function useSupportCases(filter: SupportCaseFilter, enabled: boolean) {
  return useQuery(supportCasesQueryOptions(filter, enabled));
}

/** As opções da lista (exportadas para o teste do ritmo de atualização). */
export function supportCasesQueryOptions(
  filter: SupportCaseFilter,
  enabled: boolean,
) {
  return queryOptions({
    queryKey: [...KEY, "list", filter],
    queryFn: () => listSupportCases(filter),
    enabled,
    staleTime: SUPPORT_QUEUE_STALE_MS,
    retry: (count, error) => !isSupportQueueDisabled(error) && count < 2,
    refetchInterval: (query) =>
      isSupportQueueDisabled(query.state.error) ? false : SUPPORT_QUEUE_POLL_MS,
    refetchOnWindowFocus: (query) => !isSupportQueueDisabled(query.state.error),
  });
}

/** Um caso (contatos, quem está na lista e os dados das mensagens), quando um diálogo abre. */
export function useSupportCase(id: string | null) {
  return useQuery(supportCaseQueryOptions(id));
}

/** As opções de um caso (exportadas para ler vários de uma vez com o mesmo pedido). */
export function supportCaseQueryOptions(id: string | null) {
  return queryOptions({
    queryKey: [...KEY, "detail", id],
    queryFn: () => getSupportCase(id as string),
    enabled: !!id,
    retry: false,
  });
}

/**
 * 17/12: "Manter o freelancer" no caso da confirmação do dia sem resposta. É o "Confirmar por
 * telefone" da vaga (a empresa recebe o aviso de que ele confirmou); recarrega a Fila (o caso fecha
 * sozinho em até 1 minuto), o painel da confirmação do dia e a vaga aberta, se houver.
 */
export function useKeepPrestartFreelancer(vacancyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (candidacyId: string) => adminConfirmPrestartByPhone(candidacyId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: KEY });
      void queryClient.invalidateQueries({ queryKey: ["admin", "prestart-checks"] });
      void queryClient.invalidateQueries({
        queryKey: ["admin", "vacancy-candidacies", vacancyId],
      });
    },
  });
}

/** Assumir, registrar contato e fechar mudam a fila: recarrega a lista e o caso. */
function useRefreshSupportCases() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: KEY });
}

export function useAssumeSupportCase() {
  const refresh = useRefreshSupportCases();
  return useMutation({
    mutationFn: (id: string) => assumeSupportCase(id),
    onSettled: refresh,
  });
}

export function useRecordSupportContact() {
  const refresh = useRefreshSupportCases();
  return useMutation({
    mutationFn: (input: {
      id: string;
      body: Parameters<typeof recordSupportContact>[1];
    }) => recordSupportContact(input.id, input.body),
    onSuccess: refresh,
  });
}

export function useCloseSupportCase() {
  const refresh = useRefreshSupportCases();
  return useMutation({
    mutationFn: (input: {
      id: string;
      body: Parameters<typeof closeSupportCase>[1];
    }) => closeSupportCase(input.id, input.body),
    onSettled: refresh,
  });
}

/**
 * Item 4 (01/12): "Falta confirmada" ou "Não foi falta". Em qualquer resposta (inclusive o 409 de
 * "o sistema já fechou" ou "o suporte já decidiu"), recarrega a fila e o caso.
 */
export function useDecideNotArrivedReview() {
  const refresh = useRefreshSupportCases();
  return useMutation({
    mutationFn: (input: {
      id: string;
      body: Parameters<typeof decideNotArrivedReview>[1];
    }) => decideNotArrivedReview(input.id, input.body),
    onSettled: refresh,
  });
}

/**
 * Item 4 (01/12): o detalhe operacional da vaga de um "Não chegou" a conferir, para o cartão dizer
 * se o suplente foi chamado e o sinal de chegada. A mesma leitura do modal da vaga
 * (`/vacancies/:id/operations`); com a chave da API desligada ela vira `null` e não é pedida de novo.
 */
export function useNotArrivedVacancyOperations(vacancyId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "vacancy-operations", vacancyId],
    queryFn: ({ signal }) => getVacancyOperations(vacancyId, signal),
    enabled,
    retry: false,
    // `null` = a chave do detalhe está desligada: não pede de novo nem ao remontar o cartão.
    staleTime: (query) => (query.state.data === null ? Infinity : 15_000),
    refetchInterval: (query) => (query.state.data === null || query.state.error ? false : 60_000),
  });
}
