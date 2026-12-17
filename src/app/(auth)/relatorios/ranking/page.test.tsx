import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { get, save, build } = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn(), build: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({ createAuthedClient: () => ({ get }) }));
vi.mock("@/modules/admin/infrastructure/general-report-pdf", () => ({
  buildGeneralReportPdf: (...args: unknown[]) => {
    build(...args);
    return { save };
  },
}));

import ClientRankingPage from "./page";

const row = (name: string, open: number, completed: number) => ({
  id: name, name, city: "Campinas", uf: "SP", planCode: "FREE", planName: "Grátis", open, completed,
  efficiencyPct: Math.round((completed / open) * 1000) / 10, noShows: 1, noShowPct: 5, cancelledByClient: 2,
  freelancerCents: completed * 10000, feeCents: completed * 2000,
});
const RANKING = {
  generatedAt: "2026-12-17T12:00:00Z",
  period: { preset: "this_month", label: "Este mês", from: "2026-12-01", to: "2026-12-15" },
  minVacancies: 3,
  totals: { clients: 3, open: 22, completed: 19, efficiencyPct: 86.4, noShows: 3, cancelledByClient: 6, freelancerCents: 190000, feeCents: 38000 },
  rows: [row("Mais volume", 20, 15), row("Perfeito", 5, 5), row("Pouca vaga", 2, 2)],
};

let answer: () => unknown;
beforeEach(() => {
  save.mockReset();
  build.mockReset();
  answer = () => RANKING;
  get.mockReset().mockImplementation(async () => ({ data: { data: answer() } }));
});

function open() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ClientRankingPage />
    </QueryClientProvider>,
  );
}
const table = () => screen.getByRole("table");
const bodyNames = () => within(table()).getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[1].querySelector("span")?.textContent);

describe("Ranking de clientes", () => {
  it("carrega sozinho no período padrão e mostra totais, tabela e a conta de cada número", async () => {
    open();
    await screen.findByRole("table");
    expect(get).toHaveBeenCalledWith("/client-reports/ranking", { params: { period: "this_month" } });
    expect(bodyNames()).toEqual(["Perfeito", "Mais volume", "Pouca vaga"]);
    expect(screen.getByText(/1 cliente fica no fim, sem posição, por ter menos de 3 vagas abertas/)).toBeInTheDocument();
    expect(screen.getByText("R$ 1.900,00")).toBeInTheDocument();
    const how = screen.getByRole("region", { name: "Como contamos" });
    expect(how).toHaveTextContent("Concluídas ÷ abertas × 100");
    expect(how).toHaveTextContent("Só vale para o Freela Empresa");
    expect(how).toHaveTextContent("inclui os clientes Premium");
  });

  it("muda a ordem sem pedir de novo, e muda o período pedindo de novo", async () => {
    open();
    await screen.findByRole("table");
    fireEvent.change(screen.getByLabelText("Ordem"), { target: { value: "open" } });
    expect(bodyNames()).toEqual(["Mais volume", "Perfeito", "Pouca vaga"]);
    expect(screen.queryByText(/fica no fim, sem posição, por ter/)).not.toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Mês passado" }));
    await waitFor(() => expect(get).toHaveBeenLastCalledWith("/client-reports/ranking", { params: { period: "last_month" } }));
  });

  it("personalizado espera as duas datas antes de pedir", async () => {
    open();
    await screen.findByRole("table");
    get.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Personalizado" }));
    expect(screen.getByText("Preencha a data inicial e a final para ver o ranking.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Data inicial"), { target: { value: "2026-11-25" } });
    expect(get).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Data final"), { target: { value: "2026-12-04" } });
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith("/client-reports/ranking", { params: { period: "custom", from: "2026-11-25", to: "2026-12-04" } }),
    );
  });

  it("exporta o PDF com a ordem escolhida", async () => {
    open();
    await screen.findByRole("table");
    fireEvent.change(screen.getByLabelText("Ordem"), { target: { value: "paid" } });
    fireEvent.click(screen.getByRole("button", { name: "Exportar PDF" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("Ranking-de-clientes-2026-12-01-a-2026-12-15.pdf"));
    expect(build.mock.calls[0][0]).toBe("Ranking de clientes");
    expect(build.mock.calls[0][1].heading).toContain("ordem: Pago aos freelancers");
  });

  it("API antiga (404) não vira 'Cliente não encontrado'", async () => {
    get.mockRejectedValue(
      new AxiosError("x", undefined, undefined, undefined, {
        status: 404,
        data: { error: { code: "REPORT_CLIENT_NOT_FOUND", message: "Cliente não encontrado." } },
      } as AxiosResponse),
    );
    open();
    expect(await screen.findByRole("alert")).toHaveTextContent("O ranking ainda não está disponível no servidor.");
    expect(screen.queryByText(/Cliente não encontrado/)).not.toBeInTheDocument();
  });

  it("sem vaga no período: diz isso", async () => {
    answer = () => ({ ...RANKING, rows: [], totals: { ...RANKING.totals, clients: 0, open: 0, completed: 0, efficiencyPct: null } });
    open();
    expect(await screen.findByText("Nenhum cliente teve vaga neste período.")).toBeInTheDocument();
  });
});
