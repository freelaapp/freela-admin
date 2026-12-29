import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  mutation: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  list: vi.fn(),
  total: 2,
}));

vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/admin/application/use-admin-providers", () => ({
  useAdminProviders: (params: unknown) => {
    h.list(params);
    // A API é quem filtra: a tela mostra o que vier, sem esconder linha.
    const row = { id: "p1", userId: "u1", name: "Ana Souza", trabalhos: 0, isActive: true, services: [] };
    return {
      data: { data: [{ ...row, lowPriority: true }, { ...row, id: "p2", name: "Bia Lima" }], total: h.total },
      isLoading: false,
      isError: false,
      isFetching: false,
    };
  },
  useAdminBanFreelancer: h.mutation,
  useProvidersFilterOptions: () => ({ data: { ufs: [], cities: [], services: [] } }),
  useClearLowPriority: h.mutation,
}));
vi.mock("@/modules/admin/application/use-admin-update-provider", () => ({ useAdminUpdateProvider: h.mutation }));
vi.mock("@/modules/admin/application/use-providers-status-counts", () => ({
  useProvidersStatusCounts: () => ({ data: undefined }),
}));
vi.mock("@/modules/admin/application/use-cities-catalog", () => ({ useCitiesCatalog: () => ({ data: [] }) }));
vi.mock("@/modules/admin/application/use-admin-catalog", () => ({ useCatalogRoles: () => ({ data: [] }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
vi.mock("../_components/completeness-card", () => ({ CompletenessCard: () => null }));

import FreelancersPage from "../page";

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FreelancersPage />
    </QueryClientProvider>,
  );

describe("Freelancers: prioridade e planilha", () => {
  afterEach(() => {
    cleanup();
    h.total = 2;
  });

  it("o filtro Prioridade vai para a API e as linhas dela ficam todas na tela", () => {
    renderPage();
    fireEvent.change(screen.getByDisplayValue("Prioridade"), { target: { value: "normal" } });
    expect(h.list).toHaveBeenLastCalledWith(expect.objectContaining({ priority: "normal", page: 1 }));
    expect(screen.getAllByText("Ana Souza").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Bia Lima").length).toBeGreaterThan(0);
  });

  it("a planilha diz os filtros e os dados pessoais; acima de 100 mil avisa antes", () => {
    h.total = 232_394;
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Baixar planilha" }));
    expect(screen.getByText("O arquivo leva dados pessoais: nome, telefone, e-mail e cidade.")).toBeInTheDocument();
    expect(screen.getByText("Vão sair 232.394 freelancers.")).toBeInTheDocument();
    expect(
      screen.getByText("A planilha para em 100.000 linhas: saem 100.000 de 232.394. Use os filtros para baixar menos."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Fica registrado/)).not.toBeInTheDocument();
  });
});
