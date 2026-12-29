import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ metrics: vi.fn(), report: vi.fn(), contractors: vi.fn() }));

vi.mock("@/modules/admin/application/use-admin-metrics", () => ({ useAdminMetrics: h.metrics }));
vi.mock("@/modules/admin/application/use-freelancers-report", () => ({ useFreelancersReport: h.report }));
vi.mock("@/modules/admin/application/use-admin-contractors", () => ({ useAdminContractors: h.contractors }));
vi.mock("@/modules/admin/application/use-admin-catalog", () => ({
  useCatalogRoles: () => ({ data: [{ slug: "garcom", name: "Garçom", aliases: [] }] }),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

import RelatoriosPage from "../page";

const idle = { data: undefined, isError: false };

const open = (title: string) => {
  render(<RelatoriosPage />);
  fireEvent.click(screen.getByRole("button", { name: new RegExp(title) }));
};

describe("Relatórios gerais sob demanda", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.metrics.mockReturnValue(idle);
    h.report.mockReturnValue(idle);
    h.contractors.mockReturnValue(idle);
    sessionStorage.setItem("relatorios-alert-dismissed", "true");
  });
  afterEach(cleanup);

  it("na entrada não busca nada", () => {
    render(<RelatoriosPage />);
    expect(h.report).toHaveBeenLastCalledWith(null);
    expect(h.contractors).toHaveBeenLastCalledWith(false);
    expect(h.metrics).toHaveBeenLastCalledWith(undefined, { enabled: false, refetchInterval: false });
  });

  it("cargos: busca só o relatório escolhido e mostra o nome do catálogo", () => {
    h.report.mockReturnValue({
      data: { by: "service", total: 2, computedAt: "2026-12-29T17:32:00.000Z", rows: [{ service: "garcom", count: 2 }] },
      isError: false,
    });
    open("Cargos com mais freelancers");
    expect(h.report).toHaveBeenLastCalledWith("service");
    expect(h.contractors).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("cell", { name: "Garçom" })).toBeInTheDocument();
    expect(screen.getByText(/contado às 14h32/)).toBeInTheDocument();
  });

  it("cidades: relatório por cidade e a lista de empresas", () => {
    open("Cidades com maior demanda");
    expect(h.report).toHaveBeenLastCalledWith("city");
    expect(h.contractors).toHaveBeenLastCalledWith(true);
  });

  it("o erro de uma consulta que o relatório aberto não usa não aparece", () => {
    h.contractors.mockReturnValue({ data: undefined, isError: true });
    open("Freelancers mais ativos");
    expect(screen.getByRole("status")).toHaveTextContent("Carregando os dados…");
  });
});
