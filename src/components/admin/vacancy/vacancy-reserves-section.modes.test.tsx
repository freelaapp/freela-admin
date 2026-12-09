import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { VacancyReservesSection } from "./vacancy-reserves-section";

const api = vi.hoisted(() => ({ getVacancyReserves: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/admin-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getVacancyReserves: api.getVacancyReserves,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

// Detalhes da vaga reorganizados (09/12): a seção Suplentes se divide em `controls` (à esquerda,
// logo abaixo dos lugares dos suplentes) e `history` (aba "Histórico"). O padrão `all` não muda.
const VIEW = {
  enabled: true,
  max: 2,
  holdUntil: "2026-12-09T19:00:00.000Z", // 16:00 em Brasília
  principal: { candidacyId: "c-ana", name: "Ana Souza" },
  chosen: [
    { reserveId: "r-bia", candidacyId: "c-bia", name: "Bia Lima", position: 1, status: "HELD", designatedBy: "CONTRACTOR" },
  ],
  candidates: [{ candidacyId: "c-dea", name: "Dea Alves" }],
  canChoose: true,
  canCall: true,
  reserves: [],
  eligible: [],
  openCall: null,
  history: {
    calls: [
      {
        id: "call-1",
        status: "EXHAUSTED",
        reason: "PRESTART_NO_RESPONSE",
        note: null,
        closeReason: "NO_RESERVE_LEFT",
        requestedByKind: "ADMIN",
        replacedCandidacyId: null,
        filledByCandidacyId: null,
        createdAt: "2026-12-09T13:00:00.000Z",
        closedAt: null,
        offers: [],
      },
    ],
    principalChanges: [],
    reserveChanges: [],
  },
};

function renderSecao(mode?: "all" | "controls" | "withList" | "history") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <VacancyReservesSection vacancyId="v1" mode={mode} />
    </QueryClientProvider>,
  );
}

describe("VacancyReservesSection: partes da seção", () => {
  beforeEach(() => api.getVacancyReserves.mockReset().mockResolvedValue(VIEW));

  it("controls: regras e botões, sem a lista de pessoas e sem o histórico", async () => {
    renderSecao("controls");
    expect(await screen.findByRole("button", { name: "Mudar suplentes no lugar da empresa" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chamar suplente" })).toBeInTheDocument();
    expect(screen.getByText(/Os suplentes não sabem que estão na lista/)).toHaveTextContent(/Valem até 16/);
    expect(screen.queryByText("Bia Lima")).toBeNull();
    expect(screen.queryByText("Histórico")).toBeNull();
  });

  it("withList: lista + botões, sem o histórico (tela sem os cartões de Quem vai trabalhar)", async () => {
    renderSecao("withList");
    expect(await screen.findByText("Bia Lima")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chamar suplente" })).toBeInTheDocument();
    expect(screen.queryByText("Histórico")).toBeNull();
  });

  it("history: só o histórico, sem botões", async () => {
    renderSecao("history");
    expect(await screen.findByText(/chamou o suplente/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Chamar suplente|Mudar suplentes/ })).toBeNull();
    expect(screen.queryByText(/Os suplentes não sabem/)).toBeNull();
  });

  it("history sem nada: diz que ainda não há chamadas nem trocas", async () => {
    api.getVacancyReserves.mockResolvedValue({ ...VIEW, history: { calls: [], principalChanges: [], reserveChanges: [] } });
    renderSecao("history");
    expect(await screen.findByText("Ainda não há chamadas nem trocas de suplentes nesta vaga.")).toBeInTheDocument();
  });

  it("all (padrão): lista, botões e histórico juntos, como antes", async () => {
    renderSecao();
    expect(await screen.findByText("Bia Lima")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chamar suplente" })).toBeInTheDocument();
    expect(screen.getByText("Histórico")).toBeInTheDocument();
  });
});
