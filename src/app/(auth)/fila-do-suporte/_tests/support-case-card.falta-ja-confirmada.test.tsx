import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/admin/infrastructure/vacancy-ops-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/vacancy-ops-api")>()),
  getVacancyOperations: vi.fn(async () => null),
}));
vi.mock("@/modules/admin/infrastructure/support-cases-api", () => ({
  decideNotArrivedReview: vi.fn(),
  listSupportCases: vi.fn(),
  getSupportCase: vi.fn(),
  assumeSupportCase: vi.fn(),
  recordSupportContact: vi.fn(),
  closeSupportCase: vi.fn(),
}));

import { SupportCaseCard } from "../_components/support-case-card";
import { notArrivedDecisionError } from "@/modules/admin/application/not-arrived-review-presentation";
import {
  brt,
  notArrivedCaseItem,
  notArrivedReview,
} from "@/modules/admin/application/support-queue.test-fixtures";
import type { SupportCaseItem } from "@/modules/admin/infrastructure/support-cases-api";

/**
 * Cartão ddc518f7, item 1: o "Não chegou" de vaga com a falta já confirmada. Chave da API ligada:
 * o robô fecha o caso (a conferência segue PENDING e sem botões). Desligada: o caso continua aberto
 * e precisa de alguém para sair da fila.
 */

const BOTH_SIDES = "Falta confirmada: a empresa e o freelancer disseram que ele não foi";

const falta = (over = {}) => ({
  id: "fi-1",
  type: "NO_SHOW",
  status: "PENDING",
  createdBy: "attendance_v2",
  pointsLost: 5,
  fromThisReport: false,
  ...over,
});

function renderCard(item: SupportCaseItem) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <SupportCaseCard
        item={item}
        now={brt("2026-11-07T23:30:00")}
        cutoffLabel="16h30"
        myAdminId="adm-1"
        assuming={false}
        onAssume={vi.fn()}
        onOpenDialog={vi.fn()}
      />
    </QueryClientProvider>,
  );
}

const fechadoPeloRobo = () =>
  notArrivedCaseItem({
    status: "SAVED",
    closeReason: "SYSTEM_RESOLVED",
    closeNote: BOTH_SIDES,
    closedBy: { kind: "SYSTEM", name: null },
    notArrivedReview: notArrivedReview({ canDecide: false, escalationDueAt: null, infraction: falta() }),
  } as Partial<SupportCaseItem>);

describe("Fila: Não chegou com a falta já confirmada", () => {
  it("chave ligada (caso fechado pelo sistema): diz 'Falta já confirmada' e não pede decisão", () => {
    renderCard(fechadoPeloRobo());
    expect(screen.getByText("Falta já confirmada")).toBeInTheDocument();
    expect(screen.getByTestId("nao-chegou-desfecho")).toHaveTextContent(
      "A empresa e o freelancer disseram que Ana não foi. Não há o que decidir. A falta aparece em Ocorrências.",
    );
    expect(screen.queryByRole("button", { name: "Falta confirmada" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Não foi falta" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Ação sugerida/)).not.toBeInTheDocument();
  });

  it("chave desligada (caso aberto): avisa que já está confirmada e deixa os botões para sair da fila", () => {
    renderCard(notArrivedCaseItem({ notArrivedReview: notArrivedReview({ infraction: falta() }) }));
    expect(screen.getByTestId("nao-chegou-ja-confirmada")).toHaveTextContent(
      "Falta já confirmada pela resposta do fim do turno. Para tirar o caso da fila, toque em “Falta confirmada”: não soma outra falta.",
    );
    expect(screen.getByRole("button", { name: "Falta confirmada" })).toBeInTheDocument();
    expect(screen.queryByText(/Ligar para o freelancer e para a empresa; decidir/)).not.toBeInTheDocument();
    expect(screen.queryByText(/se ninguém decidir/)).not.toBeInTheDocument();
  });

  it.each([
    ["sem falta", null],
    ["falta anulada", falta({ status: "ANNULLED" })],
    ["falta do próprio Não chegou", falta({ createdBy: "contractor_not_arrived", fromThisReport: true })],
  ])("%s: o cartão de sempre", (_nome, infraction) => {
    renderCard(notArrivedCaseItem({ notArrivedReview: notArrivedReview({ infraction }) }));
    expect(screen.queryByText(/Falta já confirmada/)).not.toBeInTheDocument();
    expect(screen.getByText(/Ação sugerida/)).toBeInTheDocument();
    expect(screen.getByText(/se ninguém decidir/)).toBeInTheDocument();
  });

  it("tela antiga: o 409 do caso fechado assim não diz 'Não foi falta'", () => {
    const err = new AxiosError("x", "ERR_BAD_REQUEST", undefined, undefined, {
      status: 409,
      statusText: "",
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: { error: { code: "NOT_ARRIVED_REVIEW_CLOSED", message: `${BOTH_SIDES}. O caso já foi fechado.` } },
    });
    expect(notArrivedDecisionError(err)).toEqual({
      text: "Falta já confirmada: a empresa e o freelancer disseram que a pessoa não foi. O caso já foi fechado; nada a fazer.",
      stop: true,
      field: null,
    });
  });
});
