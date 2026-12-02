import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import { VacancyBoard, type BoardVacancy } from "./vacancy-board";
import { opsCom, presencaCom } from "@/modules/admin/application/vacancy-ops.test-fixtures";

/**
 * Sub-estado da presença no cartão do painel (lote da reunião de 30/11, R7; telas.md b.3): só com o
 * bloco operacional da API (`ops`). Sem ele, o cartão é o de antes.
 */
vi.mock("@/modules/admin/infrastructure/support-checklist-api", () => ({
  getSupportChecklist: vi.fn(async () => []),
  tickSupportAction: vi.fn(),
  untickSupportAction: vi.fn(),
  tickSupportActions: vi.fn(),
  sendSupportAction: vi.fn(),
}));

function amanhaAs(hora: number): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(hora, 0, 0, 0);
  return d.toISOString();
}

function vaga(raw: Partial<BoardVacancy["raw"]> = {}): BoardVacancy {
  const startTime = amanhaAs(20);
  return {
    id: "vaga-0001-aaaa",
    bucket: "confirmed",
    empresa: "Coco Bambu",
    cargo: "Garçom",
    cidade: "Campinas",
    candidatos: 1,
    valor: "R$ 180,00",
    valorCents: 18_000,
    residuoCents: 3_600,
    data: "29/11",
    turno: "18:00 - 23:00",
    freelancer: "Ana Souza",
    raw: {
      id: "vaga-0001-aaaa",
      status: "CLOSED",
      date: startTime.slice(0, 10),
      startTime,
      endTime: amanhaAs(23),
      createdAt: new Date().toISOString(),
      ...raw,
    } as BoardVacancy["raw"],
  };
}

function renderBoard(vagas: BoardVacancy[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <VacancyBoard vacancies={vagas} isFetching={false} onSelect={() => {}} />
    </QueryClientProvider>,
  );
}

describe("sub-estado da presença no cartão do painel", () => {
  it("sem o bloco operacional (chave desligada), o cartão não ganha selo", () => {
    renderBoard([vaga()]);
    expect(screen.queryByTestId("presence-stage")).toBeNull();
  });

  it("sem serviço (ops sem presença), também não", () => {
    renderBoard([vaga({ ops: opsCom() })]);
    expect(screen.queryByTestId("presence-stage")).toBeNull();
  });

  it("com ops nulo (mais de 30 dias) e a chave ligada, a vaga nem aparece (decisão de 02/12)", () => {
    renderBoard([
      { ...vaga({ ops: null }), id: "vaga-antiga", freelancer: "Bruno Antigo" },
      { ...vaga({ ops: opsCom() }), id: "vaga-2" },
    ]);
    expect(screen.queryByText(/Bruno Antigo/)).toBeNull();
    expect(screen.getAllByText(/Ana Souza/).length).toBeGreaterThan(0);
    expect(screen.queryByTestId("presence-stage")).toBeNull();
  });

  it("mostra o texto da API com ícone (início pelo freelancer)", () => {
    renderBoard([
      vaga({ ops: opsCom({ presence: presencaCom("STARTED", "Iniciado pelo freelancer, 18h02") }) }),
    ]);
    const selo = screen.getByTestId("presence-stage");
    expect(selo).toHaveTextContent("Iniciado pelo freelancer, 18h02");
    expect(selo).toHaveTextContent("▶");
    expect(selo).toHaveAttribute("data-stage", "STARTED");
  });

  it("disputa: Em verificação pelo suporte", () => {
    renderBoard([
      vaga({ ops: opsCom({ presence: presencaCom("IN_SUPPORT_REVIEW", "Em verificação pelo suporte") }) }),
    ]);
    expect(screen.getByTestId("presence-stage")).toHaveTextContent("Em verificação pelo suporte");
  });
});
