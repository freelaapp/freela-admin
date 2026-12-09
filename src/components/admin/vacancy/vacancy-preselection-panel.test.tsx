import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { VacancyPreSelectionTabs, type AbaDaVaga } from "./vacancy-preselection-panel";

const api = vi.hoisted(() => ({ getVacancySelectionRound: vi.fn(), getVacancyReserves: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/modules/admin/infrastructure/selection-round-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getVacancySelectionRound: api.getVacancySelectionRound,
}));
vi.mock("@/modules/admin/infrastructure/admin-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getVacancyReserves: api.getVacancyReserves,
}));

const erro = (status: number) => {
  const headers = new AxiosHeaders();
  return new AxiosError("x", "ERR", { headers }, null, {
    status,
    statusText: "x",
    data: {},
    headers,
    config: { headers },
  });
};

const reservas = (over: Record<string, unknown> = {}) => ({
  enabled: true,
  max: 2,
  holdUntil: "2026-12-09T19:00:00.000Z",
  principal: { candidacyId: "c1", name: "Ana Souza" },
  chosen: [
    { reserveId: "r2", candidacyId: "c2", name: "Bia Lima", position: 1, status: "HELD", designatedBy: "CONTRACTOR" },
  ],
  candidates: [],
  reserves: [],
  eligible: [],
  openCall: null,
  history: {
    calls: [],
    principalChanges: [],
    reserveChanges: [
      {
        reserveId: "r9",
        candidacyId: "c9",
        name: "Caio Rocha",
        position: 1,
        status: "RELEASED",
        callId: null,
        designatedBy: "CONTRACTOR",
        designatedByLabel: null,
        designatedAt: "2026-12-09T13:00:00.000Z",
        releaseReason: "REPLACED_BY_CONTRACTOR",
        releasedBy: "CONTRACTOR",
        releasedByLabel: null,
        releasedAt: "2026-12-09T14:00:00.000Z",
      },
    ],
  },
  ...over,
});

const pessoa = (id: string, position: number, over: Record<string, unknown> = {}) => ({
  candidacyId: id,
  position,
  batch: 1,
  name: `Pessoa ${id}`,
  rankReason: "SCORE",
  workedHereCount: 0,
  situation: "AVAILABLE",
  reservePosition: null,
  waitlistPosition: null,
  answer: "AVAILABLE",
  askedAt: "2026-12-09T13:00:00.000Z",
  answerDeadlineAt: "2026-12-09T14:00:00.000Z",
  answeredAt: null,
  answeredVia: null,
  ...over,
});

function Wrapper({ children }: { children?: never }) {
  void children;
  const [aba, setAba] = useState<AbaDaVaga>("preselecao");
  return (
    <VacancyPreSelectionTabs
      vacancyId="v1"
      aba={aba}
      onAbaChange={setAba}
      historico={<p>Linha do tempo da vaga</p>}
    />
  );
}

function renderTabs() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <Wrapper />
    </QueryClientProvider>,
  );
}

describe("Abas da vaga: Pré-seleção e Histórico", () => {
  beforeEach(() => {
    api.getVacancySelectionRound.mockReset();
    api.getVacancyReserves.mockReset();
  });

  it("abre em 'Pré-seleção' e lista a rodada: uma linha por pessoa, na ordem, com a situação", async () => {
    api.getVacancyReserves.mockResolvedValue(reservas());
    api.getVacancySelectionRound.mockResolvedValue({
      round: { id: "r1", stage: "em_selecao", phase: "ASKING", band: "x", preselectionSize: 10, windowClosedAt: "2026-12-09T12:00:00.000Z", availabilityDeadlineAt: "2026-12-09T14:00:00.000Z", optionsSentAt: null, contractorDeadlineAt: null, otherNamesUsed: 0, otherNamesMax: 2, closedAt: null, closedReason: null, closedByKind: null, waitlistBuiltAt: null, waitlistEndedAt: null },
      people: [
        pessoa("c3", 3, { situation: "NOT_AVAILABLE", answer: "NOT_AVAILABLE" }),
        pessoa("c1", 1),
        pessoa("c2", 2),
      ],
    });
    renderTabs();
    expect(screen.getByRole("tab", { name: "Pré-seleção" })).toHaveAttribute("aria-selected", "true");
    await screen.findByText("Pré-seleção desta vaga (rodada de seleção)");
    const linhas = screen.getAllByTestId("linha-pre-selecao");
    expect(linhas).toHaveLength(3);
    expect(linhas[0]).toHaveTextContent("posição 1 de 3");
    expect(within(linhas[0]).getByTestId("situacao-pre-selecao")).toHaveTextContent("Titular (vai trabalhar)");
    expect(within(linhas[1]).getByTestId("situacao-pre-selecao")).toHaveTextContent("Suplente 1 · próximo a ser chamado");
    expect(within(linhas[2]).getByTestId("situacao-pre-selecao")).toHaveTextContent("Disse não");
    expect(screen.getByTestId("fim-da-lista")).toHaveTextContent("alerta de lista curta");
  });

  it("vaga sem rodada (404): 'Fila de candidatos (sem rodada de seleção nesta vaga)'", async () => {
    api.getVacancySelectionRound.mockRejectedValue(erro(404));
    api.getVacancyReserves.mockResolvedValue(
      reservas({ candidates: [{ candidacyId: "x", name: "Xuxa Lima" }, { candidacyId: "y", name: "Yara Dias" }] }),
    );
    renderTabs();
    await screen.findByText("Fila de candidatos (sem rodada de seleção nesta vaga)");
    const linhas = screen.getAllByTestId("linha-pre-selecao");
    expect(linhas[0]).toHaveTextContent("posição 1 de 2");
    expect(linhas[0]).toHaveTextContent("Primeiro da fila");
    expect(linhas[1]).toHaveTextContent("Na fila");
  });

  it("sem rodada e o /reserves falhou: diz que a fila não carregou (não 'não há candidatos')", async () => {
    api.getVacancySelectionRound.mockRejectedValue(erro(404));
    api.getVacancyReserves.mockRejectedValue(erro(500));
    renderTabs();
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar a fila de candidatos.");
    expect(screen.queryByText("Não há candidatos na fila agora.")).toBeNull();
  });

  it("carregando: esqueleto (a fila não pisca antes de saber se existe rodada)", () => {
    api.getVacancySelectionRound.mockReturnValue(new Promise(() => {}));
    api.getVacancyReserves.mockReturnValue(new Promise(() => {}));
    renderTabs();
    expect(screen.getByTestId("pre-selecao-carregando")).toBeInTheDocument();
    expect(screen.queryByText(/Fila de candidatos/)).toBeNull();
  });

  it("erro 5xx na rodada: mensagem com 'Tentar de novo'", async () => {
    api.getVacancySelectionRound.mockRejectedValue(erro(502));
    api.getVacancyReserves.mockResolvedValue(reservas());
    renderTabs();
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Não foi possível carregar a pré-seleção.");
    api.getVacancySelectionRound.mockResolvedValue({ round: null, people: [] });
    fireEvent.click(within(alerta).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("aba 'Histórico': o histórico dos suplentes e a linha do tempo, sem os botões de ação", async () => {
    api.getVacancySelectionRound.mockRejectedValue(erro(404));
    api.getVacancyReserves.mockResolvedValue(reservas());
    renderTabs();
    await screen.findByText(/Fila de candidatos/);
    fireEvent.click(screen.getByRole("tab", { name: "Histórico" }));
    expect(screen.getByRole("tab", { name: "Histórico" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toBeInTheDocument();
    await screen.findByText(/Caio Rocha saiu da lista de suplentes|tirou Caio Rocha/);
    expect(screen.getByText("Linha do tempo da vaga")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Chamar suplente|Mudar suplentes/ })).toBeNull();
    // Volta para a pré-seleção.
    fireEvent.click(screen.getByRole("tab", { name: "Pré-seleção" }));
    await screen.findByText(/Fila de candidatos/);
  });
});
