import "@testing-library/jest-dom";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, put: vi.fn(), post: vi.fn() }),
}));
const nav = vi.hoisted(() => ({ pathname: "/dashboard" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

import { META_HEALTH_REFETCH_MS, META_HEALTH_STATUS_KEY } from "@/modules/admin/application/use-meta-health-status";
import { MetaHealthStrip } from "./meta-health-strip";

const failing = {
  state: "FAILING",
  since: "2026-12-04T11:28:00.000Z", // 04/12, 08h28 em Brasília
  lastOkAt: null,
  lastError: { code: 131042, text: "Business eligibility payment issue" },
  last24h: { attempts: 300, sent: 0, failed: 300 },
};

function axiosError(status: number): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("falhou", String(status), config, null, {
    status,
    statusText: "",
    headers: {},
    config,
    data: { error: { code: "NOT_FOUND", message: "Cannot GET" } },
  });
}

function renderStrip() {
  // Sem `retry: false` aqui de propósito: quem desliga a nova tentativa é o próprio hook.
  const qc = new QueryClient();
  render(
    <QueryClientProvider client={qc}>
      <MetaHealthStrip />
    </QueryClientProvider>,
  );
  return qc;
}

async function settled(qc: QueryClient) {
  await waitFor(() => expect(qc.getQueryState(META_HEALTH_STATUS_KEY)?.status).not.toBe("pending"));
}

/** Faixa vermelha do topo (07/12/2026): só com a Meta recusando tudo; nunca quebra a página. */
describe("MetaHealthStrip", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    nav.pathname = "/dashboard";
  });

  it("FAILING: mostra desde quando, o motivo e o link para Configurações › Mensagens", async () => {
    get.mockResolvedValue({ data: { data: failing } });
    renderStrip();
    const strip = await screen.findByRole("alert");
    expect(get).toHaveBeenCalledWith("/meta-health", expect.anything());
    // Linha curta do celular e a completa (o CSS escolhe qual aparece).
    expect(strip).toHaveTextContent("WhatsApp oficial parado desde 04/12");
    expect(strip).toHaveTextContent("WhatsApp oficial parado desde 04/12 às 08h28.");
    expect(strip).toHaveTextContent("A Meta está recusando as mensagens por pagamento pendente na conta (erro 131042).");
    expect(strip).toHaveTextContent("as pessoas recebem só o push e, se têm e-mail, o e-mail.");
    expect(screen.getByRole("link", { name: "Ver detalhes" })).toHaveAttribute("href", "/configuracoes");
  });

  it("também aparece nas outras abas de Configurações", async () => {
    nav.pathname = "/configuracoes/regras";
    get.mockResolvedValue({ data: { data: failing } });
    renderStrip();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("na aba Mensagens não aparece (lá já tem o aviso detalhado)", async () => {
    nav.pathname = "/configuracoes/";
    get.mockResolvedValue({ data: { data: failing } });
    const qc = renderStrip();
    await settled(qc);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["OK", { ...failing, state: "OK", since: null, lastError: null }],
    ["UNKNOWN", { ...failing, state: "UNKNOWN", since: null, lastError: null }],
  ])("%s: não mostra nada", async (_state, view) => {
    get.mockResolvedValue({ data: { data: view } });
    const qc = renderStrip();
    await settled(qc);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("API sem a rota (404): não mostra nada e não tenta de novo", async () => {
    get.mockRejectedValue(axiosError(404));
    const qc = renderStrip();
    await settled(qc);
    expect(qc.getQueryState(META_HEALTH_STATUS_KEY)?.status).toBe("error");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("erro de rede: não mostra nada", async () => {
    get.mockRejectedValue(new Error("Network Error"));
    const qc = renderStrip();
    await settled(qc);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("resposta fora do contrato (data inválida): não mostra nada em vez de quebrar o layout", async () => {
    get.mockResolvedValue({ data: { data: { ...failing, since: "ontem" } } });
    const qc = renderStrip();
    await settled(qc);
    expect(qc.getQueryState(META_HEALTH_STATUS_KEY)?.status).toBe("error");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("confere a cada 5 min e quando a janela volta ao foco", async () => {
    get.mockResolvedValue({ data: { data: failing } });
    const qc = renderStrip();
    await settled(qc);
    const observer = qc.getQueryCache().find({ queryKey: META_HEALTH_STATUS_KEY })?.observers[0];
    expect(META_HEALTH_REFETCH_MS).toBe(5 * 60 * 1000);
    expect(observer?.options.refetchInterval).toBe(META_HEALTH_REFETCH_MS);
    expect(observer?.options.refetchOnWindowFocus).toBe(true);
  });
});
