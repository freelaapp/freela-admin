import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ ticks: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/support-checklist-api", async (orig) => ({
  ...(await orig<object>()),
  getSupportChecklist: h.ticks,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { VacancyBoard } from "../_components/vacancy-board";

const vaga = {
  id: "v1", bucket: "open" as never, empresa: "Bar", cargo: "Garçom", cidade: "Jundiaí", candidatos: 0,
  valor: "R$ 0", valorCents: 0, residuoCents: 0, data: "01/12", turno: "18h", freelancer: null,
  raw: { id: "v1", date: "2026-12-01T00:00:00.000Z", startTime: "2026-12-01T21:00:00.000Z", endTime: "2026-12-02T03:00:00.000Z", createdAt: "2026-11-30T12:00:00.000Z", status: "OPEN" },
};

describe("painel: leitura do checklist que falhou", () => {
  afterEach(cleanup);

  it("diz que o 'falta' pode não ser verdade e deixa tentar de novo", async () => {
    h.ticks.mockRejectedValue(new Error("rede"));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <VacancyBoard vacancies={[vaga as never]} areaDeTrabalho isFetching={false} onSelect={vi.fn()} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/Não conseguimos ler o que a equipe já marcou/)).toBeInTheDocument();
    h.ticks.mockResolvedValue([]);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.queryByText(/Não conseguimos ler o que a equipe/)).not.toBeInTheDocument());
  });
});
