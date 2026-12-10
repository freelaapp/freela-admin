import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SupportCaseCard } from "../_components/support-case-card";
import { brt, supportCaseItem } from "@/modules/admin/application/support-queue.test-fixtures";
import type { SupportCaseItem } from "@/modules/admin/infrastructure/support-cases-api";

/**
 * Contestação de presença na Fila do suporte (lote da reunião de 30/11, R5/R6): motivo
 * `ATTENDANCE_DISPUTE`, selo de escalado (prazo do freelancer vencido) e o caminho para a
 * Verificação de serviços — onde se decide. A API recusa o "Fechar caso" à mão nesse motivo.
 */
function renderCard(over: Partial<SupportCaseItem>) {
  return render(
    <SupportCaseCard
      item={supportCaseItem(over)}
      now={brt("2026-11-07T14:00:00")}
      cutoffLabel="16h30"
      myAdminId="adm-1"
      assuming={false}
      onAssume={vi.fn()}
      onOpenDialog={vi.fn()}
    />,
  );
}

describe("cartão da Fila: contestação de presença", () => {
  it("mostra o motivo, a ação sugerida e o link para decidir no serviço da vaga", () => {
    renderCard({ reason: "ATTENDANCE_DISPUTE", jobId: "job-77", escalatedAt: null });
    expect(screen.getByText("Contestação de presença")).toBeInTheDocument();
    expect(
      screen.getByText(/Ligar para o freelancer e para a empresa; decidir em Verificação de serviços/),
    ).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Decidir em Verificação de serviços/ });
    expect(link).toHaveAttribute("href", "/verificacao-servicos?job=job-77");
  });

  it("não oferece 'Fechar caso' (fecha sozinho depois da decisão) e diz por quê", () => {
    renderCard({ reason: "ATTENDANCE_DISPUTE", jobId: "job-77" });
    expect(screen.queryByRole("button", { name: "Fechar caso" })).toBeNull();
    // As ferramentas de resgate ("estou procurando alguém") não servem para a contestação.
    expect(screen.queryByRole("button", { name: /Mensagens prontas/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Ações da vaga/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Registrar contato/ })).toBeInTheDocument();
    expect(
      screen.getByText("Decida a presença em Verificação de serviços. O caso fecha sozinho depois da decisão."),
    ).toBeInTheDocument();
  });

  it("selo de escalado quando o prazo do freelancer venceu", () => {
    renderCard({
      reason: "ATTENDANCE_DISPUTE",
      jobId: "job-77",
      escalatedAt: brt("2026-11-07T13:40:00").toISOString(),
    });
    expect(screen.getByTestId("caso-escalado")).toHaveTextContent(
      "Escalado às 13h40: o prazo do freelancer para responder venceu",
    );
  });

  it("sem o jobId (chave desligada) o link vai para a Verificação de serviços sem filtro", () => {
    renderCard({ reason: "ATTENDANCE_DISPUTE" });
    expect(screen.getByRole("link", { name: /Decidir em Verificação de serviços/ })).toHaveAttribute(
      "href",
      "/verificacao-servicos",
    );
    expect(screen.queryByTestId("caso-escalado")).toBeNull();
  });

  it("caso fechado pelo sistema: sem link de decidir e sem selo", () => {
    renderCard({
      reason: "ATTENDANCE_DISPUTE",
      status: "SAVED",
      closeReason: "SYSTEM_RESOLVED",
      closedBy: { kind: "SYSTEM", adminId: null, name: null },
      closeNote: "Presença decidida: compareceu",
      escalatedAt: brt("2026-11-07T13:40:00").toISOString(),
      jobId: "job-77",
    });
    expect(screen.queryByRole("link", { name: /Decidir em Verificação de serviços/ })).toBeNull();
    expect(screen.queryByTestId("caso-escalado")).toBeNull();
    expect(screen.getByText(/Presença decidida: compareceu/)).toBeInTheDocument();
  });

  it("outros motivos ficam como hoje: 'Fechar caso' e nenhum link novo", () => {
    renderCard({ reason: "ALL_FAILED" });
    expect(screen.getByRole("button", { name: "Fechar caso" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Mensagens prontas/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ações da vaga/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Decidir em Verificação de serviços/ })).toBeNull();
    expect(screen.queryByTestId("caso-escalado")).toBeNull();
  });
});

describe("cartão da Fila: serviço não iniciado (06/12)", () => {
  it("mostra o motivo, a ação e o link para decidir; sem 'Fechar caso'", () => {
    renderCard({ reason: "NOT_STARTED", jobId: "job-88", escalatedAt: null });
    expect(screen.getByText("Serviço não iniciado · empresa sem resposta")).toBeInTheDocument();
    expect(screen.getByText(/decidir em Verificação de serviços/)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Decidir em Verificação de serviços/ });
    expect(link).toHaveAttribute("href", "/verificacao-servicos?job=job-88");
    expect(screen.queryByRole("button", { name: /Fechar caso/ })).not.toBeInTheDocument();
  });
});

describe("cartão da Fila: iniciado sem a localização confirmar (D1, 10/12)", () => {
  it("mostra o motivo e a ação próprios e o link para decidir; sem 'Fechar caso'", () => {
    renderCard({ reason: "START_UNPROVEN", jobId: "job-77", escalatedAt: null });
    expect(
      screen.getByText("Iniciado sem a localização confirmar · empresa sem resposta"),
    ).toBeInTheDocument();
    expect(screen.queryByText("START_UNPROVEN")).toBeNull();
    expect(screen.getByText(/ele estava lá\?/)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Decidir em Verificação de serviços/ });
    expect(link).toHaveAttribute("href", "/verificacao-servicos?job=job-77");
    expect(screen.queryByRole("button", { name: /Fechar caso/ })).not.toBeInTheDocument();
  });
});
