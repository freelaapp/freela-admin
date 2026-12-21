import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../infrastructure/support-requests-api", () => ({
  listSupportRequests: vi.fn(),
  getSupportRequest: vi.fn(),
  replySupportRequest: vi.fn(),
  closeSupportRequest: vi.fn(),
  getUserRecentVacancies: vi.fn(),
}));

import {
  closeSupportRequest,
  getSupportRequest,
  getUserRecentVacancies,
  listSupportRequests,
  replySupportRequest,
} from "../infrastructure/support-requests-api";
import {
  openSupportRequestDetail,
  recentVacancy,
  supportRequestDetail,
  supportRequestItem,
  supportRequestList,
} from "./support-requests.test-fixtures";
import {
  SUPPORT_REQUEST_THREAD_POLL_MS,
  SUPPORT_REQUESTS_LIST_POLL_MS,
  supportRequestQueryOptions,
  supportRequestsQueryOptions,
  useCloseSupportRequest,
  useReplySupportRequest,
  useSupportRequest,
  useSupportRequests,
  useSupportRequestsEnabled,
  useUserRecentVacancies,
} from "./use-support-requests";

function apiError(status: number, code: string) {
  return new AxiosError(String(status), "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message: "x" } },
  });
}
const featureDisabled = () => apiError(404, "FEATURE_DISABLED");

/** O pedaço da `Query` que as funções de ritmo leem. */
const queryWith = (state: { error?: unknown; data?: unknown }) =>
  ({ state: { error: null, data: undefined, ...state } }) as never;

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

beforeEach(() => vi.clearAllMocks());
// Vários arquivos de teste no mesmo processo (singleFork): a limpeza automática da Testing Library
// só se registra para o primeiro deles. Aqui ela é pedida às claras, para valer em qualquer ordem.
afterEach(() => {
  cleanup();
});

describe("ritmo de atualização da lista das solicitações", () => {
  const options = supportRequestsQueryOptions("open", true);
  const interval = options.refetchInterval as (q: never) => number | false;
  const onFocus = options.refetchOnWindowFocus as (q: never) => boolean;

  it("a cada 30 s, recarrega ao voltar para a aba e considera a lista velha depois de 15 s", () => {
    expect(SUPPORT_REQUESTS_LIST_POLL_MS).toBe(30_000);
    expect(interval(queryWith({}))).toBe(30_000);
    expect(onFocus(queryWith({}))).toBe(true);
    expect(options.staleTime).toBe(15_000);
    expect(options.queryKey).toEqual(["admin", "support-requests", "list", "open"]);
  });

  it("solicitações desligadas (404 FEATURE_DISABLED): não insiste nem no relógio nem no foco", () => {
    expect(interval(queryWith({ error: featureDisabled() }))).toBe(false);
    expect(onFocus(queryWith({ error: featureDisabled() }))).toBe(false);
    const retry = options.retry as (count: number, error: unknown) => boolean;
    expect(retry(0, featureDisabled())).toBe(false);
    // Erro de rede comum continua no ritmo normal, com até 2 novas tentativas.
    expect(interval(queryWith({ error: new Error("Network Error") }))).toBe(30_000);
    expect(retry(0, new Error("Network Error"))).toBe(true);
    expect(retry(2, new Error("Network Error"))).toBe(false);
  });

  it("cada aba pede a sua lista à API", async () => {
    vi.mocked(listSupportRequests).mockResolvedValue(supportRequestList());
    const { wrapper } = setup();
    const { result } = renderHook(() => useSupportRequests("closed", true), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(listSupportRequests).mock.calls[0][0]).toBe("closed");
  });
});

describe("ritmo de atualização da conversa aberta", () => {
  const options = supportRequestQueryOptions("req-1", true);
  const interval = options.refetchInterval as (q: never) => number | false;
  const onFocus = options.refetchOnWindowFocus as (q: never) => boolean;

  it("a cada 15 s e ao voltar para a aba, enquanto o pedido não está encerrado", () => {
    expect(SUPPORT_REQUEST_THREAD_POLL_MS).toBe(15_000);
    expect(interval(queryWith({}))).toBe(15_000);
    expect(interval(queryWith({ data: openSupportRequestDetail() }))).toBe(15_000);
    expect(interval(queryWith({ data: supportRequestDetail() }))).toBe(15_000);
    expect(onFocus(queryWith({ data: supportRequestDetail() }))).toBe(true);
    expect(options.queryKey).toEqual(["admin", "support-requests", "detail", "req-1"]);
  });

  it("pedido encerrado, pedido que não existe ou solicitações desligadas: para de consultar", () => {
    const closed = supportRequestDetail({
      request: supportRequestItem({ status: "CLOSED", closedAt: "2026-12-21T13:00:00.000Z" }),
    });
    expect(interval(queryWith({ data: closed }))).toBe(false);
    expect(onFocus(queryWith({ data: closed }))).toBe(false);
    expect(interval(queryWith({ error: apiError(404, "SUPPORT_REQUEST_NOT_FOUND") }))).toBe(false);
    expect(interval(queryWith({ error: featureDisabled() }))).toBe(false);
    const retry = options.retry as (count: number, error: unknown) => boolean;
    expect(retry(0, apiError(404, "SUPPORT_REQUEST_NOT_FOUND"))).toBe(false);
    expect(retry(0, featureDisabled())).toBe(false);
    // Erro de rede: segue tentando no ritmo normal.
    expect(interval(queryWith({ error: new Error("Network Error") }))).toBe(15_000);
    expect(retry(0, new Error("Network Error"))).toBe(true);
  });

  it("sem o id do pedido (ou sem a permissão) não consulta", () => {
    expect(supportRequestQueryOptions("", true).enabled).toBe(false);
    expect(supportRequestQueryOptions("req-1", false).enabled).toBe(false);
    expect(options.enabled).toBe(true);
  });
});

describe("responder e encerrar", () => {
  it("responder: o pedido devolvido entra na conversa aberta, sem nova leitura, e as listas recarregam", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(openSupportRequestDetail());
    vi.mocked(listSupportRequests).mockResolvedValue(supportRequestList());
    vi.mocked(replySupportRequest).mockResolvedValue(supportRequestDetail());
    const { wrapper } = setup();
    const { result } = renderHook(
      () => ({
        detail: useSupportRequest("req-1", true),
        list: useSupportRequests("open", true),
        reply: useReplySupportRequest("req-1"),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.detail.data?.request.status).toBe("OPEN"));
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));

    await act(async () => {
      await result.current.reply.mutateAsync({ content: "Oi!", clientMessageId: "id-12345678" });
    });

    expect(replySupportRequest).toHaveBeenCalledWith("req-1", {
      content: "Oi!",
      clientMessageId: "id-12345678",
    });
    await waitFor(() => expect(result.current.detail.data?.request.status).toBe("ANSWERED"));
    expect(result.current.detail.data?.messages).toHaveLength(2);
    expect(getSupportRequest).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(listSupportRequests).toHaveBeenCalledTimes(2));
  });

  it("encerrar que a API recusou (outra pessoa encerrou antes): a conversa é lida de novo", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(supportRequestDetail());
    vi.mocked(closeSupportRequest).mockRejectedValue(apiError(409, "SUPPORT_REQUEST_CLOSED"));
    const { wrapper } = setup();
    const { result } = renderHook(
      () => ({
        detail: useSupportRequest("req-1", true),
        close: useCloseSupportRequest("req-1"),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.detail.isSuccess).toBe(true));

    await act(async () => {
      await expect(result.current.close.mutateAsync()).rejects.toBeInstanceOf(AxiosError);
    });

    expect(closeSupportRequest).toHaveBeenCalledWith("req-1");
    await waitFor(() => expect(getSupportRequest).toHaveBeenCalledTimes(2));
  });

  it("escrita gravada com resposta fora do formato (null): a conversa é lida de novo", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(supportRequestDetail());
    vi.mocked(closeSupportRequest).mockResolvedValue(null);
    const { wrapper } = setup();
    const { result } = renderHook(
      () => ({
        detail: useSupportRequest("req-1", true),
        close: useCloseSupportRequest("req-1"),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.detail.isSuccess).toBe(true));
    await act(async () => {
      await result.current.close.mutateAsync();
    });
    await waitFor(() => expect(getSupportRequest).toHaveBeenCalledTimes(2));
  });
});

describe("vagas recentes da pessoa", () => {
  it("lê pelo id do usuário, sem insistir quando falha", async () => {
    vi.mocked(getUserRecentVacancies).mockResolvedValue([recentVacancy()]);
    const { wrapper } = setup();
    const { result } = renderHook(() => useUserRecentVacancies("user-1", true), { wrapper });
    await waitFor(() => expect(result.current.data).toHaveLength(1));
    expect(vi.mocked(getUserRecentVacancies).mock.calls[0][0]).toBe("user-1");
  });

  it("sem o id do usuário não consulta", () => {
    const { wrapper } = setup();
    renderHook(() => useUserRecentVacancies("", true), { wrapper });
    expect(getUserRecentVacancies).not.toHaveBeenCalled();
  });
});

describe("as solicitações estão ligadas? (item do menu)", () => {
  it("a lista respondeu: ligadas", async () => {
    vi.mocked(listSupportRequests).mockResolvedValue(supportRequestList());
    const { wrapper } = setup();
    const { result } = renderHook(() => useSupportRequestsEnabled(true), { wrapper });
    expect(result.current).toEqual({ enabled: false, isLoading: true });
    await waitFor(() => expect(result.current).toEqual({ enabled: true, isLoading: false }));
    expect(vi.mocked(listSupportRequests).mock.calls[0][0]).toBe("open");
  });

  it("chave desligada (404 FEATURE_DISABLED) ou sem resposta: desligadas, sem insistir", async () => {
    vi.mocked(listSupportRequests).mockRejectedValue(featureDisabled());
    const { wrapper } = setup();
    const { result } = renderHook(() => useSupportRequestsEnabled(true), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.enabled).toBe(false);
    expect(listSupportRequests).toHaveBeenCalledTimes(1);
  });

  it("já respondeu uma vez: falha de rede na atualização não desliga; a resposta de desligadas (404), sim", async () => {
    vi.mocked(listSupportRequests).mockResolvedValue(supportRequestList());
    const { client, wrapper } = setup();
    const { result } = renderHook(() => useSupportRequestsEnabled(true), { wrapper });
    await waitFor(() => expect(result.current.enabled).toBe(true));

    const key = ["admin", "support-requests", "list", "open"];
    vi.mocked(listSupportRequests).mockRejectedValue(new Error("Network Error"));
    await act(async () => {
      await client.refetchQueries({ queryKey: key });
    });
    await waitFor(() => expect(client.getQueryState(key)?.status).toBe("error"));
    expect(listSupportRequests).toHaveBeenCalledTimes(2);
    expect(result.current.enabled).toBe(true);

    vi.mocked(listSupportRequests).mockRejectedValue(featureDisabled());
    await act(async () => {
      await client.refetchQueries({ queryKey: key });
    });
    await waitFor(() => expect(result.current.enabled).toBe(false));
    expect(listSupportRequests).toHaveBeenCalledTimes(3);
  });

  it("quem não tem a área Vagas nem pergunta à API", () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => useSupportRequestsEnabled(false), { wrapper });
    expect(result.current).toEqual({ enabled: false, isLoading: false });
    expect(listSupportRequests).not.toHaveBeenCalled();
  });
});
