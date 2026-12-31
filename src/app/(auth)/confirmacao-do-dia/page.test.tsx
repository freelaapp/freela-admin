import "@testing-library/jest-dom";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AdminPrestartCheckItem } from "@/modules/admin/infrastructure/admin-api";

const { getChecks } = vi.hoisted(() => ({ getChecks: vi.fn() }));

vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/admin/application/use-admin-cancel-vacancy", () => ({ getAxiosErrorMessage: () => "erro" }));
vi.mock("@/modules/admin/application/use-vacancy-candidacies", () => ({
  useConfirmPrestartByPhone: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/modules/admin/infrastructure/admin-api", () => ({ getAdminPrestartChecks: getChecks }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import ConfirmacaoDoDiaPage from "./page";

const check = (over: Partial<AdminPrestartCheckItem> = {}): AdminPrestartCheckItem => ({
  id: "pc-1",
  candidacyId: "cand-1",
  vacancyId: "vac-1",
  vacancyTitle: "Garçom",
  companyName: "Bar do Zé",
  startTime: "2026-11-09T21:00:00.000Z",
  contractorAlertedAt: null,
  providerName: "Ana Souza",
  providerPhone: "+5511999990000",
  status: "SENT",
  skipReason: null,
  voidReason: null,
  sentAt: "2026-11-09T18:00:00.000Z",
  deadlineAt: "2026-11-09T19:30:00.000Z",
  answeredAt: null,
  answerChannel: null,
  answeredLate: false,
  contractorDecision: null,
  ...over,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ConfirmacaoDoDiaPage />
    </QueryClientProvider>,
  );
}

describe("/confirmacao-do-dia: sinal de chegada", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("com arrivalSignal: o texto aparece discreto no cartão do freelancer", async () => {
    getChecks.mockResolvedValue({ items: [check({ arrivalSignal: { text: "Sem leitura às 17h32: permissão de localização negada (site)" } })] });
    renderPage();
    expect(await screen.findByText("Ana Souza")).toBeInTheDocument();
    expect(screen.getByTestId("arrival-signal")).toHaveTextContent(
      "Sem leitura às 17h32: permissão de localização negada (site)",
    );
  });

  it("sem o campo (API antiga) ou com null: nada aparece", async () => {
    getChecks.mockResolvedValue({ items: [check(), check({ id: "pc-2", candidacyId: "cand-2", arrivalSignal: null })] });
    renderPage();
    expect((await screen.findAllByText("Ana Souza")).length).toBe(2);
    expect(screen.queryByTestId("arrival-signal")).not.toBeInTheDocument();
  });
});

describe("/confirmacao-do-dia: quando a pergunta sai", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("não promete \"3 h antes\": no dia, ou na véspera para turno cedo", async () => {
    getChecks.mockResolvedValue({ items: [] });
    renderPage();
    expect(
      await screen.findByText(
        /No dia da vaga, ou na véspera para turno cedo, o freelancer recebe “Você vai mesmo\?”\./,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/3 h antes/)).not.toBeInTheDocument();
  });
});

describe("/confirmacao-do-dia: em páginas (L07)", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  const pageOf = (ids: string[], nextCursor: string | null, total: number | null) => ({
    items: ids.map((id) => check({ id, candidacyId: `cand-${id}`, providerName: `Pessoa ${id}` })),
    page: { limit: 50, nextCursor },
    total: total === null ? null : { value: total, approx: false },
  });

  it("o número é o total do banco, com Mostrando X de Y e Carregar mais", async () => {
    getChecks.mockResolvedValueOnce(pageOf(["a", "b"], "c2", 3)).mockResolvedValueOnce(pageOf(["c"], null, null));
    renderPage();
    expect(await screen.findByText("Mostrando 2 de 3 freelancers")).toBeInTheDocument();
    expect(screen.getByTestId("prestart-count")).toHaveTextContent("3 freelancers");

    fireEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
    expect(await screen.findByText("Mostrando todos os 3 freelancers")).toBeInTheDocument();
    expect(screen.getByText("Pessoa c")).toBeInTheDocument();
    expect(getChecks.mock.lastCall?.[0]).toMatchObject({ filter: "pending", cursor: "c2" });
    expect(screen.getByTestId("prestart-count")).toHaveTextContent("3 freelancers");
  });

  it("API antiga (sem page e total): conta o que veio, sem Carregar mais", async () => {
    getChecks.mockResolvedValue({ items: [check()] });
    renderPage();
    expect(await screen.findByText("Ana Souza")).toBeInTheDocument();
    expect(screen.getByTestId("prestart-count")).toHaveTextContent("1 freelancer");
    expect(screen.queryByRole("button", { name: "Carregar mais" })).not.toBeInTheDocument();
  });

  it("a releitura sozinha não passa de um pedido por minuto, em média, com 3 páginas abertas", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      getChecks.mockImplementation(async ({ cursor }: { cursor?: string }) =>
        cursor === "c3" ? pageOf(["c"], null, null) : cursor === "c2" ? pageOf(["b"], "c3", null) : pageOf(["a"], "c2", 3),
      );
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "Carregar mais" }));
      await screen.findByText("Pessoa b");
      fireEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
      await screen.findByText("Pessoa c");
      getChecks.mockClear();

      await act(() => vi.advanceTimersByTimeAsync(65_000));
      expect(getChecks).not.toHaveBeenCalled();
      await act(() => vi.advanceTimersByTimeAsync(120_000));
      expect(getChecks).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("com uma página só, a releitura continua de minuto em minuto", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      getChecks.mockResolvedValue(pageOf(["a"], null, 1));
      renderPage();
      await screen.findByText("Pessoa a");
      getChecks.mockClear();
      await act(() => vi.advanceTimersByTimeAsync(65_000));
      expect(getChecks).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("trocar o filtro volta à primeira página", async () => {
    getChecks.mockResolvedValue(pageOf(["a"], null, 1));
    renderPage();
    await screen.findByText("Pessoa a");
    fireEvent.click(screen.getByRole("button", { name: "Todas" }));
    await waitFor(() => expect(getChecks.mock.lastCall?.[0]).toMatchObject({ filter: "all", cursor: undefined }));
  });
});
