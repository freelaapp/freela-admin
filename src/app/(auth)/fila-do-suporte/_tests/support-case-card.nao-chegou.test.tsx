import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/admin/infrastructure/vacancy-ops-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/vacancy-ops-api")>()),
  getVacancyOperations: vi.fn(),
}));
vi.mock("@/modules/admin/infrastructure/support-cases-api", () => ({
  decideNotArrivedReview: vi.fn(),
  listSupportCases: vi.fn(),
  getSupportCase: vi.fn(),
  assumeSupportCase: vi.fn(),
  recordSupportContact: vi.fn(),
  closeSupportCase: vi.fn(),
}));

import { getVacancyOperations } from "@/modules/admin/infrastructure/vacancy-ops-api";
import { decideNotArrivedReview } from "@/modules/admin/infrastructure/support-cases-api";
import { SupportCaseCard, type SupportCaseDialog } from "../_components/support-case-card";
import {
  brt,
  notArrivedCaseItem,
  notArrivedReview,
} from "@/modules/admin/application/support-queue.test-fixtures";
import type { SupportCaseItem } from "@/modules/admin/infrastructure/support-cases-api";
import type { VacancyOperations } from "@/modules/admin/infrastructure/vacancy-ops-api";

/**
 * Lote de 01/12, item 4: o cartão "Não chegou · conferir a falta" na Fila do suporte — o que o
 * suporte precisa para decidir, os dois botões (que só abrem a confirmação; nada é enviado no
 * cartão), o "Ligar" para o freelancer e o motivo do caso fechado sozinho.
 */

function renderCard(item: SupportCaseItem, onOpenDialog = vi.fn<(d: SupportCaseDialog) => void>()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <SupportCaseCard
        item={item}
        now={brt("2026-11-07T19:00:00")}
        cutoffLabel="16h30"
        myAdminId="adm-1"
        assuming={false}
        onAssume={vi.fn()}
        onOpenDialog={onOpenDialog}
      />
    </QueryClientProvider>,
  );
  return { onOpenDialog };
}

function disabled404() {
  return new AxiosError("x", "ERR_BAD_REQUEST", undefined, undefined, {
    status: 404,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code: "FEATURE_DISABLED", message: "x" } },
  });
}

const operations = {
  arrivalCheck: {
    askedAt: null,
    answer: "NOT_ARRIVED",
    answeredAt: brt("2026-11-07T18:20:00").toISOString(),
    outcome: "NO_RESERVE",
    autoStartedAt: null,
    autoStartUndoneAt: null,
  },
  principal: { candidacyId: "cand-1", name: "Ana Souza" },
  arrivalSignal: { text: "Chegou às 18h31, a 40 m (app)", status: "INSIDE" },
} as unknown as VacancyOperations;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("cartão da Fila: Não chegou · conferir a falta", () => {
  it("a conferir: vaga, empresa, freelancer, quando, suplente, sinal, serviço, prazo e os dois botões", async () => {
    vi.mocked(getVacancyOperations).mockResolvedValue(operations);
    renderCard(notArrivedCaseItem());
    expect(screen.getByText("Não chegou · conferir a falta")).toBeInTheDocument();
    expect(screen.getByText(/Garçom · Bar do Zé · Pinheiros/)).toBeInTheDocument();
    expect(
      screen.getByText(/Ligar para o freelancer e para a empresa; decidir: falta confirmada ou não foi falta/),
    ).toBeInTheDocument();
    expect(screen.getByText("Freelancer: Ana Souza (ainda é a pessoa escolhida na vaga).")).toBeInTheDocument();
    expect(screen.getByText("A empresa disse “Não chegou” hoje às 18h20 pelo WhatsApp.")).toBeInTheDocument();
    expect(await screen.findByText("Suplente: não havia suplente para chamar.")).toBeInTheDocument();
    expect(
      screen.getByText("Sinal de chegada do app de Ana: Chegou às 18h31, a 40 m (app)"),
    ).toBeInTheDocument();
    expect(screen.getByText("Serviço: ninguém tocou “Iniciar”.")).toBeInTheDocument();
    expect(screen.getByText(/Sobe na fila amanhã às 18h20 se ninguém decidir: 24 h/)).toBeInTheDocument();
    expect(getVacancyOperations).toHaveBeenCalledWith("vac-na", expect.anything());
    expect(screen.getByRole("button", { name: /Falta confirmada/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Não foi falta/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ligar para Ana/ })).toHaveAttribute("href", "tel:5511977776666");
    // Sem notícia à empresa (ela não é avisada neste motivo).
    expect(screen.queryByText(/Dar notícia à empresa/)).toBeNull();
  });

  it("sem 'Fechar caso' e sem as ferramentas de resgate; diz por quê", () => {
    vi.mocked(getVacancyOperations).mockResolvedValue(null);
    renderCard(notArrivedCaseItem());
    expect(screen.queryByRole("button", { name: "Fechar caso" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Mensagens prontas/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Ações da vaga/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Registrar contato/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Abrir a vaga/ })).toHaveAttribute("href", "/jobs?vaga=vac-na");
    expect(
      screen.getByText(/Decida a falta neste caso: “Falta confirmada” ou “Não foi falta”/),
    ).toBeInTheDocument();
  });

  it("os botões só abrem a confirmação: nada é enviado pelo cartão", () => {
    vi.mocked(getVacancyOperations).mockResolvedValue(null);
    const { onOpenDialog } = renderCard(notArrivedCaseItem());
    fireEvent.click(screen.getByRole("button", { name: /Falta confirmada/ }));
    fireEvent.click(screen.getByRole("button", { name: /Não foi falta/ }));
    expect(onOpenDialog).toHaveBeenNthCalledWith(1, "not-arrived-confirm");
    expect(onOpenDialog).toHaveBeenNthCalledWith(2, "not-arrived-dismiss");
    expect(decideNotArrivedReview).not.toHaveBeenCalled();
  });

  it("chave do detalhe da vaga desligada (404): sem suplente e sem sinal, o resto igual", async () => {
    vi.mocked(getVacancyOperations).mockRejectedValue(disabled404());
    renderCard(notArrivedCaseItem());
    expect(screen.getByText("Serviço: ninguém tocou “Iniciar”.")).toBeInTheDocument();
    await waitFor(() => expect(getVacancyOperations).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Suplente:/)).toBeNull();
    expect(screen.queryByText(/Sinal de chegada/)).toBeNull();
  });

  it("subiu na fila: selo vermelho com o prazo do suporte", () => {
    vi.mocked(getVacancyOperations).mockResolvedValue(null);
    const escalatedAt = brt("2026-11-07T18:50:00").toISOString();
    renderCard(
      notArrivedCaseItem({
        escalatedAt,
        notArrivedReview: notArrivedReview({ escalatedAt, escalationDueAt: null }),
      }),
    );
    expect(screen.getByTestId("caso-escalado")).toHaveTextContent(
      "Subiu na fila hoje às 18h50: ninguém decidiu em 24 h",
    );
    expect(screen.getByTestId("caso-escalado")).not.toHaveTextContent("freelancer para responder");
    expect(screen.queryByText(/Sobe na fila/)).toBeNull();
  });

  it("bloco não achado pela API: avisa, sem os botões de decidir e sem 'Fechar caso'", () => {
    vi.mocked(getVacancyOperations).mockResolvedValue(null);
    renderCard(notArrivedCaseItem({ notArrivedReview: null }));
    expect(screen.getByTestId("nao-chegou-sem-bloco")).toHaveTextContent(
      "Não achamos o “Não chegou” desta vaga. Toque em Atualizar; se continuar, abra a vaga.",
    );
    expect(screen.queryByRole("button", { name: /Falta confirmada/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Não foi falta/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Fechar caso" })).toBeNull();
    expect(getVacancyOperations).not.toHaveBeenCalled();
  });

  it.each([
    ["STARTED", "Não foi falta: a pessoa iniciou o serviço depois do aviso da empresa. Fechado sozinho hoje às 18h40."],
    ["KEPT", "Não foi falta: a empresa manteve a pessoa na vaga. Fechado sozinho hoje às 18h40."],
    ["ATTENDED_AT_END", "Não foi falta: a empresa respondeu que a pessoa compareceu. Fechado sozinho hoje às 18h40."],
  ] as const)("fechado sozinho (%s): o motivo, sem botões e sem o detalhe da vaga", (closedBy, text) => {
    renderCard(
      notArrivedCaseItem({
        status: "SAVED",
        closeReason: "SYSTEM_RESOLVED",
        closedBy: { kind: "SYSTEM", adminId: null, name: null },
        closeNote: "Não foi falta: …",
        notArrivedReview: notArrivedReview({
          state: "DISMISSED",
          canDecide: false,
          closedBy,
          decidedAt: brt("2026-11-07T18:40:00").toISOString(),
          escalationDueAt: null,
        }),
      }),
    );
    expect(screen.getByText("Não foi falta")).toBeInTheDocument();
    expect(screen.getByTestId("nao-chegou-desfecho")).toHaveTextContent(text);
    expect(screen.queryByRole("button", { name: /Falta confirmada/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Ligar para Ana/ })).toBeNull();
    expect(screen.queryByText("Fechado pelo sistema.", { exact: false })).toBeNull();
    expect(getVacancyOperations).not.toHaveBeenCalled();
  });

  it("decidido pelo suporte: 'Falta confirmada', quem, quando, o que saiu e a nota", () => {
    renderCard(
      notArrivedCaseItem({
        status: "SAVED",
        closeReason: "SYSTEM_RESOLVED",
        closedBy: { kind: "ADMIN", adminId: "adm-2", name: "Júlia Lima" },
        notArrivedReview: notArrivedReview({
          state: "CONFIRMED",
          canDecide: false,
          closedBy: "SUPPORT",
          decidedAt: brt("2026-11-07T18:55:00").toISOString(),
          decidedBy: { adminId: "adm-2", name: "Júlia Lima" },
          note: "Liguei para os dois.",
          noShowAppliedAt: brt("2026-11-07T18:55:01").toISOString(),
          escalationDueAt: null,
          infraction: {
            id: "fi-1",
            type: "NO_SHOW",
            status: "PENDING",
            createdBy: "contractor_not_arrived",
            pointsLost: 5,
            fromThisReport: true,
          },
        }),
      }),
    );
    expect(screen.getByText("Falta confirmada")).toBeInTheDocument();
    expect(screen.getByTestId("nao-chegou-desfecho")).toHaveTextContent(
      "Falta confirmada por Júlia Lima hoje às 18h55. A falta de Ana tirou 5 do score de reputação (em vigor). Nota: Liguei para os dois.",
    );
  });

  it("decidido e ainda aberto (o fechamento ficou para depois): o desfecho, sem botões", () => {
    vi.mocked(getVacancyOperations).mockResolvedValue(null);
    renderCard(
      notArrivedCaseItem({
        notArrivedReview: notArrivedReview({
          state: "DISMISSED",
          canDecide: false,
          closedBy: "SUPPORT",
          decidedAt: brt("2026-11-07T18:55:00").toISOString(),
          decidedBy: { adminId: "adm-2", name: "Júlia Lima" },
          note: "Ela estava no local.",
          escalationDueAt: null,
        }),
      }),
    );
    expect(screen.getByTestId("nao-chegou-desfecho")).toHaveTextContent(
      "Não foi falta, decidido por Júlia Lima hoje às 18h55. Nada foi registrado contra Ana. Nota: Ela estava no local. O caso fecha sozinho em instantes.",
    );
    expect(screen.queryByRole("button", { name: /Falta confirmada/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Não foi falta/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Fechar caso" })).toBeNull();
  });
});
