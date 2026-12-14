import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ result: {} as Record<string, unknown>, pages: [] as number[] }));

vi.mock("@/modules/admin/application/use-admin-dashboard", () => ({
  useDashboardVacancies: (params: { page?: number }) => {
    state.pages.push(params.page ?? 1);
    return state.result;
  },
}));

import { VacancyListDialog } from "./vacancy-list-dialog";

const list = {
  period: { label: "10/11/2026" },
  total: 45,
  pageSize: 20,
  page: 1,
  paidCentsTotal: 40000,
  truncated: false,
  items: [
    {
      id: "v5",
      module: "BARS_RESTAURANTS",
      title: "Barman",
      serviceType: "barman",
      contractorName: "Empresa C",
      startTime: "2026-11-10T15:00:00.000Z",
      paidCents: null,
      outcome: "CANCELLED_BY_SUPPORT",
      cancellation: { by: "SUPPORT", at: "2026-11-09T18:00:00.000Z", reason: "Empresa fechou" },
    },
    {
      id: "v6",
      module: "BARS_RESTAURANTS",
      title: "Garçom",
      serviceType: "garcom",
      contractorName: "Empresa A",
      startTime: "2026-11-10T15:00:00.000Z",
      paidCents: 10000,
      outcome: "COMPLETED",
      cancellation: null,
    },
  ],
};

describe("VacancyListDialog", () => {
  it("mostra empresa, valor, situação e, na cancelada, quem, quando e o motivo", () => {
    state.result = { data: list, isLoading: false, isError: false, isFetching: false };
    render(<VacancyListDialog group="CANCELLED" title="Canceladas" params={{}} onClose={() => {}} />);
    expect(screen.getByText("Canceladas (45)")).toBeInTheDocument();
    expect(screen.getByText("Empresa C")).toBeInTheDocument();
    expect(screen.getByText("Não pago")).toBeInTheDocument();
    expect(screen.getByText(/Cancelada por o suporte/)).toHaveTextContent("Motivo: Empresa fechou");
    expect(screen.getByText(/R\$\s*100,00/)).toBeInTheDocument();
    expect(document.querySelector(".max-h-\\[55vh\\]")).not.toBeNull();
  });

  it("pagina: 45 vagas = 3 páginas de 20", () => {
    state.pages = [];
    state.result = { data: list, isLoading: false, isError: false, isFetching: false };
    render(<VacancyListDialog group="ALL" title="Vagas" params={{}} onClose={() => {}} />);
    expect(screen.getByText("Página 1 de 3")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Próxima"));
    expect(state.pages).toContain(2);
  });

  it("sem motivo registrado diz isso", () => {
    const noReason = {
      ...list,
      items: [{ ...list.items[0], cancellation: { by: "COMPANY", at: null, reason: null } }],
    };
    state.result = { data: noReason, isLoading: false, isError: false, isFetching: false };
    render(<VacancyListDialog group="CANCELLED" title="Canceladas" params={{}} onClose={() => {}} />);
    expect(screen.getByText(/nenhum motivo foi registrado/)).toBeInTheDocument();
  });

  it("mostra a frase que o card manda (só vagas cujo serviço já começou)", () => {
    state.result = { data: list, isLoading: false, isError: false, isFetching: false };
    render(
      <VacancyListDialog
        group="VALID"
        title="Concluídas sobre vagas válidas"
        params={{}}
        note="Só as vagas cujo serviço já começou; as que ainda vão acontecer ficam fora até a hora do serviço."
        onClose={() => {}}
      />,
    );
    expect(screen.getByText(/Só as vagas cujo serviço já começou/)).toBeInTheDocument();
  });

  it("concluída sem avaliação da empresa vem marcada; sem o campo (API antiga), nada muda", () => {
    const marked = {
      ...list,
      items: [
        { ...list.items[1], id: "v7", awaitingEvaluation: true },
        { ...list.items[1], id: "v8", contractorName: "Empresa B", awaitingEvaluation: false },
        { ...list.items[1], id: "v9", contractorName: "Empresa D" },
      ],
    };
    state.result = { data: marked, isLoading: false, isError: false, isFetching: false };
    render(<VacancyListDialog group="VALID" title="Concluídas" params={{}} onClose={() => {}} />);
    expect(screen.getAllByText("A empresa ainda não avaliou")).toHaveLength(1);
    expect(screen.getAllByText("Concluídas")).not.toHaveLength(0);
  });
});
