import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { AdminJobIssueReport } from "@/modules/admin/infrastructure/issue-reports-api";

const { mutation } = vi.hoisted(() => ({
  mutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/modules/admin/application/use-issue-reports", () => ({
  useDismissIssueReport: mutation,
  useEarlyFinalizePartial: mutation,
  usePreviewEarlyFinalizePartial: mutation,
}));
vi.mock("@/modules/admin/application/use-admin-cancel-vacancy", () => ({
  useFinalizeVacancy: mutation,
  getAxiosErrorMessage: () => "erro",
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

import { IssueReportResolution } from "./issue-report-resolution";

const relato = {
  id: "rel-1",
  vacancyId: "vac-1",
  status: "OPEN",
  category: "OTHER",
  description: "O freelancer não apareceu.",
  createdAt: "2026-12-20T12:00:00.000Z",
  contractorName: "Bar do Zé",
} as unknown as AdminJobIssueReport;

// Vaga decomposta: é a que oferece também o encerramento parcial.
const vaga = {
  id: "vac-1",
  payment: 150,
  repasseLiquidoInCents: 12000,
  taxaServicoInCents: 2500,
  inssInCents: 1320,
  startTime: "2026-12-20T21:00:00.000Z",
  endTime: "2026-12-21T03:00:00.000Z",
};

function abrir(faltaConfirmada?: boolean) {
  render(
    <IssueReportResolution
      vacancy={vaga}
      report={relato}
      onResolved={vi.fn()}
      onRequestCancel={vi.fn()}
      faltaConfirmada={faltaConfirmada}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Resolver problema" }));
}

describe("Resolver problema com a vaga: falta confirmada", () => {
  it("só sobra arquivar o relato, com o motivo", () => {
    abrir(true);
    expect(screen.queryByRole("button", { name: "Finalizar cheio" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancelar + estornar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Encerrar cedo + pagar parcial" })).toBeNull();
    expect(screen.queryByText(/use finalizar cheio/)).toBeNull();
    expect(screen.getByRole("button", { name: "Arquivar relato" })).toBeEnabled();
    expect(
      screen.getByText(
        "Falta confirmada: a vaga está encerrada. Se o dinheiro da empresa não voltou, veja o Financeiro. Aqui só dá para arquivar o relato.",
      ),
    ).toBeInTheDocument();
  });

  it.each([[undefined], [false]])("sem falta confirmada (%s): as ações de hoje continuam", (falta) => {
    abrir(falta);
    expect(screen.getByRole("button", { name: "Finalizar cheio" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar + estornar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Encerrar cedo + pagar parcial" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Arquivar relato" })).toBeInTheDocument();
    expect(screen.queryByText(/Falta confirmada/)).toBeNull();
  });
});

describe("Resolver problema com a vaga: Taxa Freela", () => {
  it("devolvida: mostra zero e a devolvida em linha própria", () => {
    render(
      <IssueReportResolution
        vacancy={{
          ...vaga,
          payment: 14305,
          fixedFeeInCents: 185,
          seguroInCents: 300,
          taxaServicoInCents: 1820,
          fee: { label: "Taxa Freela", amountInCents: 0, state: "RETURNED" },
        }}
        report={relato}
        onResolved={vi.fn()}
      />,
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Resolver problema" }).at(-1)!);
    expect(screen.getByText("Taxa Freela devolvida (ainda no valor da vaga)")).toBeInTheDocument();
    expect(screen.getByText(/18,20/)).toBeInTheDocument();
  });
});
