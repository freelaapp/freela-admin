import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => import("@/modules/shared/application/fake-next-navigation"));
vi.mock("@/modules/admin/application/use-casa-admin-feedbacks", () => ({
  useCasaAdminFeedbacks: () => ({ data: [], isLoading: false, isError: false }),
}));
vi.mock("@/modules/admin/infrastructure/admin-lists-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/admin-lists-api")>()),
  getFeedbacksPage: vi.fn(),
  getFeedbackCounters: vi.fn(),
  getFeedbackDetail: vi.fn(),
}));

import {
  getFeedbackCounters,
  getFeedbackDetail,
  getFeedbacksPage,
  type FeedbackCounters,
  type FeedbackRow,
} from "@/modules/admin/infrastructure/admin-lists-api";
import AvaliacoesPage from "../page";

const side = (name: string | null) => ({
  name,
  avatarUrl: null,
  companyName: null,
  jobTitle: null,
  city: "Jundiaí",
  uf: "SP",
});

const ROW: FeedbackRow = {
  id: "f1",
  jobId: "job-1",
  createdAt: "2026-12-10T15:00:00.000Z",
  role: "CONTRACTOR",
  rating: 4,
  comment: "Chegou no horário.",
  authorId: "u1",
  vacancyTitle: "Garçom de sábado",
  author: { ...side("Bar Exemplo"), companyName: "Bar Exemplo Ltda" },
  target: side("Ana Modelo"),
  scores: { punctuality: 4, instructions: null, courtesy: null, rehire: null, system: null },
};

const DETAIL = {
  ...ROW,
  author: { ...ROW.author, email: "bar@exemplo.com", phone: "11999990000" },
  target: { ...ROW.target!, email: "ana@exemplo.com", phone: null },
};

const COUNTERS: FeedbackCounters = {
  total: 1147,
  byRating: [
    { rating: 1, count: 7 },
    { rating: 2, count: 10 },
    { rating: 3, count: 30 },
    { rating: 4, count: 100 },
    { rating: 5, count: 1000 },
  ],
  received: {
    freelancers: { count: 3, sum: 12, average: 4 },
    contractors: { count: 2, sum: 7, average: 3.5 },
  },
};

const pageOf = (data: FeedbackRow[], nextCursor: string | null = null, total = data.length) => ({
  data,
  page: { limit: 50, nextCursor },
  total: { value: total, approx: false },
});

const httpError = (status: number, code?: string) =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: code ? { error: { code, message: "x" } } : {},
  });

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AvaliacoesPage />
    </QueryClientProvider>,
  );
}

const notas = () => screen.getByRole("radiogroup", { name: "Nota" });

describe("/avaliacoes: Bares e Restaurantes em páginas (L05)", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/avaliacoes");
    vi.mocked(getFeedbacksPage).mockReset().mockResolvedValue(pageOf([ROW], "c2", 1147));
    vi.mocked(getFeedbackCounters).mockReset().mockResolvedValue(COUNTERS);
    vi.mocked(getFeedbackDetail).mockReset().mockResolvedValue(DETAIL);
  });
  afterEach(cleanup);

  it("mostra a linha, o rodapé com o total do banco e nenhum contato", async () => {
    renderPage();
    expect(await screen.findByText("Ana Modelo")).toBeInTheDocument();
    expect(screen.getByText("Garçom de sábado")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Nota 4 de 5" })).toBeInTheDocument();
    expect(screen.getByText("Mostrando 1 de 1.147 avaliações")).toBeInTheDocument();
    expect(screen.queryByText(/exemplo\.com/)).not.toBeInTheDocument();
    expect(getFeedbackDetail).not.toHaveBeenCalled();
  });

  it("os botões de nota somam o número de Todas, da 5 para a 1", async () => {
    renderPage();
    await screen.findByText("Ana Modelo");
    const labels = await waitFor(() => {
      const all = within(notas()).getAllByRole("radio").map((b) => b.textContent);
      expect(all[0]).toBe("Todas (1.147)");
      return all;
    });
    expect(labels.slice(1)).toEqual([
      "5 estrelas (1.000)",
      "4 estrelas (100)",
      "3 estrelas (30)",
      "2 estrelas (10)",
      "1 estrela (7)",
    ]);
  });

  it("filtrar por nota vai para a API; os contadores nunca levam a nota", async () => {
    renderPage();
    await screen.findByText("Ana Modelo");
    fireEvent.click(await within(notas()).findByRole("radio", { name: "1 estrela (7)" }));
    await waitFor(() =>
      expect(vi.mocked(getFeedbacksPage).mock.lastCall?.[0]).toMatchObject({ rating: "1", sort: "-createdAt" }),
    );
    for (const call of vi.mocked(getFeedbackCounters).mock.calls) {
      expect(call[0]).not.toHaveProperty("rating");
    }
  });

  it("as médias são da base inteira e não mudam com a busca", async () => {
    vi.mocked(getFeedbackCounters).mockImplementation(async (params) =>
      params.q
        ? { ...COUNTERS, total: 2, byRating: COUNTERS.byRating.map((r) => ({ ...r, count: r.rating === 5 ? 2 : 0 })) }
        : COUNTERS,
    );
    renderPage();
    expect(await screen.findByText("4,00")).toBeInTheDocument();
    expect(screen.getByText("3,50")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: "ana" } });
    fireEvent.keyDown(screen.getByLabelText("Buscar"), { key: "Enter" });
    expect(await within(notas()).findByRole("radio", { name: "Todas (2)" })).toBeInTheDocument();
    expect(getFeedbackCounters).toHaveBeenCalledWith({ q: "ana" }, expect.anything());
    expect(screen.getByText("4,00")).toBeInTheDocument();
    expect(screen.getByText("3,50")).toBeInTheDocument();
  });

  it("busca curta não pede nada com q", async () => {
    renderPage();
    await screen.findByText("Ana Modelo");
    fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: "an" } });
    fireEvent.keyDown(screen.getByLabelText("Buscar"), { key: "Enter" });
    for (const call of vi.mocked(getFeedbackCounters).mock.calls) expect(call[0]).not.toHaveProperty("q");
  });

  it("contadores que falham não viram zero", async () => {
    vi.mocked(getFeedbackCounters).mockRejectedValue(httpError(500));
    renderPage();
    expect(await screen.findByText("Não conseguimos carregar as médias e as contagens.")).toBeInTheDocument();
    expect(within(notas()).getByRole("radio", { name: "5 estrelas" })).toBeInTheDocument();
    expect(within(notas()).getByRole("radio", { name: "Todas" })).toBeInTheDocument();

    vi.mocked(getFeedbackCounters).mockResolvedValue(COUNTERS);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("4,00")).toBeInTheDocument();
  });

  it("se só a contagem filtrada falha, a tela diz que as médias estão certas", async () => {
    vi.mocked(getFeedbackCounters).mockImplementation(async (params) => {
      if (params.q) throw httpError(500);
      return COUNTERS;
    });
    renderPage();
    await screen.findByText("4,00");
    fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: "ana" } });
    fireEvent.keyDown(screen.getByLabelText("Buscar"), { key: "Enter" });
    expect(
      await screen.findByText("Não conseguimos carregar as contagens por nota. As médias estão certas."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Não conseguimos carregar as médias e as contagens.")).not.toBeInTheDocument();
    expect(screen.getByText("4,00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it("o contato é lido só ao abrir quem escreveu", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Ver perfil de Bar Exemplo/ }));
    expect(await screen.findByText("bar@exemplo.com")).toBeInTheDocument();
    expect(screen.getByText("(11) 99999-0000")).toBeInTheDocument();
    expect(getFeedbackDetail).toHaveBeenCalledWith("f1", expect.anything());
  });

  it("quem recebeu mostra o contato do outro lado", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Ver perfil de Ana Modelo/ }));
    expect(await screen.findByText("ana@exemplo.com")).toBeInTheDocument();
    expect(screen.queryByText("bar@exemplo.com")).not.toBeInTheDocument();
  });

  it("contato que falha tem Tentar de novo", async () => {
    vi.mocked(getFeedbackDetail).mockRejectedValueOnce(httpError(500));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Ver perfil de Bar Exemplo/ }));
    expect(await screen.findByText("Não conseguimos carregar o contato.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("bar@exemplo.com")).toBeInTheDocument();
  });

  it("avaliação que não existe mais (404)", async () => {
    vi.mocked(getFeedbackDetail).mockRejectedValue(httpError(404, "FEEDBACK_NOT_FOUND"));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Ver perfil de Bar Exemplo/ }));
    expect(await screen.findByText("Esta avaliação não existe mais.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
  });

  it("404 sem o código (rota ausente, proxy) é erro, com Tentar de novo", async () => {
    vi.mocked(getFeedbackDetail).mockRejectedValue(httpError(404));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Ver perfil de Bar Exemplo/ }));
    expect(await screen.findByText("Não conseguimos carregar o contato.")).toBeInTheDocument();
    expect(screen.queryByText("Esta avaliação não existe mais.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it("sem nome vira Sem nome, sem código; sem o outro lado, travessão", async () => {
    vi.mocked(getFeedbacksPage).mockResolvedValue(
      pageOf([{ ...ROW, author: side(null), target: null, vacancyTitle: null }]),
    );
    renderPage();
    expect(await screen.findByText("Sem nome")).toBeInTheDocument();
    expect(screen.queryByText(/Usuário \(/)).not.toBeInTheDocument();
  });

  it("vazio de verdade", async () => {
    vi.mocked(getFeedbacksPage).mockResolvedValue(pageOf([]));
    renderPage();
    expect(await screen.findByText("Nenhuma avaliação ainda.")).toBeInTheDocument();
    expect(screen.getByText("Elas aparecem quando o serviço termina.")).toBeInTheDocument();
  });

  it("Atualizar relê a lista e os contadores", async () => {
    renderPage();
    await screen.findByText("4,00");
    const before = vi.mocked(getFeedbackCounters).mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await waitFor(() => expect(vi.mocked(getFeedbackCounters).mock.calls.length).toBeGreaterThan(before));
    await waitFor(() => expect(getFeedbacksPage).toHaveBeenCalledTimes(2));
  });

  it("Freela em Casa segue na tabela antiga, com as médias, e a moderação continua como estava", async () => {
    renderPage();
    await screen.findByText("Ana Modelo");
    fireEvent.click(screen.getByRole("button", { name: "Freela em Casa" }));
    expect(screen.getByPlaceholderText("Buscar por autor...")).toBeInTheDocument();
    expect(screen.getByText("Nota dada por contratantes · 0 avaliações · Freela em Casa")).toBeInTheDocument();
    expect(screen.queryByText("Ana Modelo")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Aguardando Moderação/ }));
    expect(screen.getByText("Dados fictícios")).toBeInTheDocument();
  });
});
