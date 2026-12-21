"use client";

import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  closeSupportRequest,
  getCompanyPublishedVacancies,
  getSupportRequest,
  getUserRecentVacancies,
  listSupportRequests,
  replySupportRequest,
  type SupportReplyBody,
  type SupportRequestDetail,
  type SupportRequestFilter,
} from "../infrastructure/support-requests-api";
import {
  isSupportRequestNotFound,
  isSupportRequestsDisabled,
} from "./support-requests-presentation";

const KEY = ["admin", "support-requests"] as const;
const LIST_KEY = [...KEY, "list"] as const;
const detailKey = (id: string) => [...KEY, "detail", id] as const;

/** De quanto em quanto a lista se atualiza sozinha, com a aba do navegador aberta (como a Fila). */
export const SUPPORT_REQUESTS_LIST_POLL_MS = 30_000;
/** De quanto em quanto a conversa aberta se atualiza sozinha. */
export const SUPPORT_REQUEST_THREAD_POLL_MS = 15_000;
/** Trocar de aba (Abertas / Respondidas / Encerradas) com a lista mais velha que isto recarrega. */
const SUPPORT_REQUESTS_STALE_MS = 15_000;

/**
 * A lista das solicitações acompanha o que as pessoas escrevem, sem tempo real:
 *  - a cada 30 s com a aba do navegador visível (em segundo plano o TanStack pausa);
 *  - na volta para a aba do navegador (o padrão global desliga isso; aqui liga);
 *  - ao trocar de aba da lista, se ela tem mais de 15 s.
 * Solicitações desligadas na API (404 `FEATURE_DISABLED`): não tenta de novo nem recarrega; a tela
 * diz que ainda não estão ligadas.
 */
export function useSupportRequests(filter: SupportRequestFilter, enabled: boolean) {
  return useQuery(supportRequestsQueryOptions(filter, enabled));
}

/** As opções da lista (exportadas para o teste do ritmo de atualização). */
export function supportRequestsQueryOptions(filter: SupportRequestFilter, enabled: boolean) {
  return queryOptions({
    queryKey: [...LIST_KEY, filter],
    queryFn: ({ signal }) => listSupportRequests(filter, signal),
    enabled,
    staleTime: SUPPORT_REQUESTS_STALE_MS,
    retry: (count, error) => !isSupportRequestsDisabled(error) && count < 2,
    refetchInterval: (query) =>
      isSupportRequestsDisabled(query.state.error) ? false : SUPPORT_REQUESTS_LIST_POLL_MS,
    refetchOnWindowFocus: (query) => !isSupportRequestsDisabled(query.state.error),
  });
}

/**
 * As solicitações estão ligadas na API (`SUPPORT_REQUESTS_ENABLED`)? Desligadas ou sem nenhuma
 * resposta = falso: o menu esconde o item. `enabled = false` não consulta (quem não tem a área
 * Vagas). Lê a mesma lista de "Abertas" da tela (uma chamada só quando as duas estão montadas), sem
 * relógio próprio: no menu basta saber se a rota responde.
 * Depois que a lista respondeu uma vez, uma atualização que falha por rede não esconde o item: só a
 * resposta de "desligadas" (404) esconde.
 */
export function useSupportRequestsEnabled(enabled: boolean = true): {
  enabled: boolean;
  isLoading: boolean;
} {
  const query = useQuery({
    ...supportRequestsQueryOptions("open", enabled),
    staleTime: 60_000,
    retry: 0,
    refetchInterval: false,
    refetchOnWindowFocus: false,
  });
  return {
    enabled: query.data !== undefined && !isSupportRequestsDisabled(query.error),
    isLoading: enabled && query.isPending,
  };
}

/**
 * Um pedido aberto na tela: a conversa e os dados da pessoa. Atualiza a cada 15 s e na volta para a
 * aba do navegador. Para de consultar quando não há mais o que mudar: pedido encerrado, pedido que
 * não existe ou solicitações desligadas na API.
 */
export function useSupportRequest(id: string, enabled: boolean) {
  return useQuery(supportRequestQueryOptions(id, enabled));
}

/** `true` = esta conversa não muda mais (ou não existe): sem relógio e sem recarga no foco. */
function threadIsSettled(state: { data?: SupportRequestDetail; error: unknown }): boolean {
  return (
    isSupportRequestsDisabled(state.error) ||
    isSupportRequestNotFound(state.error) ||
    state.data?.request.status === "CLOSED"
  );
}

/** As opções da conversa (exportadas para o teste do ritmo de atualização). */
export function supportRequestQueryOptions(id: string, enabled: boolean) {
  return queryOptions({
    queryKey: detailKey(id),
    queryFn: ({ signal }) => getSupportRequest(id, signal),
    enabled: enabled && !!id,
    staleTime: 5_000,
    retry: (count, error) =>
      !isSupportRequestsDisabled(error) && !isSupportRequestNotFound(error) && count < 2,
    refetchInterval: (query) =>
      threadIsSettled(query.state) ? false : SUPPORT_REQUEST_THREAD_POLL_MS,
    refetchOnWindowFocus: (query) => !threadIsSettled(query.state),
  });
}

/**
 * As vagas recentes da pessoa, para o painel ao lado da conversa. Leitura à parte: se falhar, o
 * painel mostra o aviso e a conversa continua funcionando.
 */
export function useUserRecentVacancies(userId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, "recent-vacancies", userId],
    queryFn: ({ signal }) => getUserRecentVacancies(userId, signal),
    enabled: enabled && !!userId,
    staleTime: 60_000,
    retry: 0,
  });
}

/**
 * Fatia 3: as vagas que a empresa do pedido publicou e o cadastro dela, para o pedido de empresa.
 * `contractorUserId` é o `company.contractorUserId` do detalhe. Leitura à parte, como a das vagas
 * recentes: se falhar, só o painel avisa e a conversa continua funcionando.
 */
export function useCompanyPublishedVacancies(contractorUserId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, "published-vacancies", contractorUserId],
    queryFn: ({ signal }) => getCompanyPublishedVacancies(contractorUserId, signal),
    enabled: enabled && !!contractorUserId,
    staleTime: 60_000,
    retry: 0,
  });
}

/**
 * Responder e encerrar devolvem o pedido atualizado: ele entra direto na conversa aberta e as
 * listas recarregam. Se a API recusou (ex.: outra pessoa encerrou antes), ou gravou e respondeu fora
 * do formato, a conversa é lida de novo.
 */
function useSupportRequestWrite(id: string) {
  const queryClient = useQueryClient();
  return {
    onSuccess: (detail: SupportRequestDetail | null) => {
      if (detail) {
        queryClient.setQueryData<SupportRequestDetail>(detailKey(id), detail);
      } else {
        void queryClient.invalidateQueries({ queryKey: detailKey(id) });
      }
      void queryClient.invalidateQueries({ queryKey: LIST_KEY });
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: detailKey(id) });
      void queryClient.invalidateQueries({ queryKey: LIST_KEY });
    },
  };
}

/**
 * Responder à pessoa. `clientMessageId` é o id deste envio: repetir o mesmo não duplica.
 * `attachmentIds` só quando há foto (a função da API não manda o campo vazio).
 */
export function useReplySupportRequest(id: string) {
  const write = useSupportRequestWrite(id);
  return useMutation({
    mutationFn: (body: SupportReplyBody) => replySupportRequest(id, body),
    ...write,
  });
}

/** Encerrar o pedido (só depois de responder). */
export function useCloseSupportRequest(id: string) {
  const write = useSupportRequestWrite(id);
  return useMutation({
    mutationFn: () => closeSupportRequest(id),
    ...write,
  });
}
