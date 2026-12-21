import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/admin/infrastructure/support-requests-api", () => ({
  listSupportRequests: vi.fn(),
}));

import { listSupportRequests } from "@/modules/admin/infrastructure/support-requests-api";
import { supportRequestList } from "@/modules/admin/application/support-requests.test-fixtures";
import { SupportRequestsLink } from "../_components/support-requests-link";

function featureDisabled() {
  return new AxiosError("404", "ERR_BAD_REQUEST", undefined, undefined, {
    status: 404,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code: "FEATURE_DISABLED", message: "x" } },
  });
}

const LIST_KEY = ["admin", "support-requests", "list"];

function renderLink(enabled = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  render(
    <QueryClientProvider client={client}>
      <SupportRequestsLink enabled={enabled} />
    </QueryClientProvider>,
  );
  return client;
}

const link = () => screen.queryByRole("link", { name: /^Solicitações:/ });

beforeEach(() => vi.clearAllMocks());
// Vários arquivos de teste no mesmo processo (singleFork): a limpeza automática da Testing Library
// só se registra para o primeiro deles. Aqui ela é pedida às claras, para valer em qualquer ordem.
afterEach(() => {
  cleanup();
});

describe('atalho "Solicitações N" do cabeçalho da Fila do suporte', () => {
  it("mostra quantas esperam resposta e leva à tela das solicitações", async () => {
    vi.mocked(listSupportRequests).mockResolvedValue(
      supportRequestList({ items: [], counts: { open: 1, answered: 0, closed: 0 } }),
    );
    renderLink();
    expect(link()).toBeNull();
    const found = await screen.findByRole("link", { name: "Solicitações: 1 esperando resposta" });
    expect(found).toHaveAttribute("href", "/fila-do-suporte/solicitacoes");
    expect(found).toHaveTextContent("Solicitações 1");
  });

  it("falha de rede numa atualização não esconde o atalho: fica o último número; desligadas (404) esconde", async () => {
    vi.mocked(listSupportRequests).mockResolvedValue(
      supportRequestList({ items: [], counts: { open: 3, answered: 0, closed: 0 } }),
    );
    const client = renderLink();
    await screen.findByRole("link", { name: "Solicitações: 3 esperando resposta" });

    vi.mocked(listSupportRequests).mockRejectedValue(new Error("Network Error"));
    await act(async () => {
      await client.refetchQueries({ queryKey: LIST_KEY });
    });
    // A lista foi pedida de novo (com as novas tentativas dela) e falhou.
    expect(vi.mocked(listSupportRequests).mock.calls.length).toBeGreaterThan(1);
    expect(link()).toHaveTextContent("Solicitações 3");

    vi.mocked(listSupportRequests).mockRejectedValue(featureDisabled());
    await act(async () => {
      await client.refetchQueries({ queryKey: LIST_KEY });
    });
    await waitFor(() => expect(link()).toBeNull());
  });

  it("nunca respondeu (erro na primeira leitura) ou sem a permissão de Vagas: sem atalho", async () => {
    vi.mocked(listSupportRequests).mockRejectedValue(new Error("Network Error"));
    renderLink();
    await waitFor(() => expect(listSupportRequests).toHaveBeenCalled());
    expect(link()).toBeNull();

    cleanup();
    vi.clearAllMocks();
    renderLink(false);
    expect(link()).toBeNull();
    expect(listSupportRequests).not.toHaveBeenCalled();
  });
});
