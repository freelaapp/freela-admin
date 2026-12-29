import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  mutation: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  total: 2,
}));

vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({ createAuthedClient: () => h.http }));
vi.mock("next/navigation", () => import("@/modules/shared/application/fake-next-navigation"));
vi.mock("@/modules/admin/application/use-admin-providers", async (importOriginal) => ({
  ...(await importOriginal<object>()),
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

const row = {
  id: "p1", userId: "u1", providerGlobalId: null, name: "Ana Souza", phone: null, email: null,
  jobTitle: null, services: [], bio: null, city: null, uf: null, isActive: true, banned: false,
  accountStatus: "ACTIVE", suspension: null, createdAt: "2026-09-01T12:00:00.000Z",
  userCreatedAt: "2026-09-01T12:00:00.000Z", trabalhos: 0, avaliacao: null, score: 50,
  lowPriority: true, lowPrioritySince: null, orientationStatus: null,
};

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FreelancersPage />
    </QueryClientProvider>,
  );

describe("Freelancers: prioridade e planilha", () => {
  beforeEach(() => {
    // O executor roda os arquivos num processo só: tira da tela o que o anterior deixou.
    cleanup();
    window.history.replaceState(null, "", "/freelancers");
    h.http.get.mockReset();
    // A API é quem filtra: a tela mostra o que vier, sem esconder linha.
    h.http.get.mockImplementation(async () => ({
      data: {
        data: [row, { ...row, id: "p2", name: "Bia Lima", lowPriority: false }],
        page: { limit: 50, nextCursor: null },
        total: { value: h.total, approx: false },
      },
    }));
  });
  afterEach(() => {
    cleanup();
    h.total = 2;
  });

  it("o filtro Prioridade vai para a API e as linhas dela ficam todas na tela", async () => {
    renderPage();
    await screen.findByText("Ana Souza");
    fireEvent.change(screen.getByLabelText("Prioridade"), { target: { value: "normal" } });
    await waitFor(() => expect(h.http.get.mock.calls.at(-1)?.[1].params).toMatchObject({ priority: "normal" }));
    expect(h.http.get.mock.calls.at(-1)?.[1].params).not.toHaveProperty("cursor");
    expect(screen.getByText("Ana Souza")).toBeInTheDocument();
    expect(screen.getByText("Bia Lima")).toBeInTheDocument();
  });

  it("a planilha diz os filtros e os dados pessoais; acima de 100 mil avisa antes", async () => {
    h.total = 232_394;
    renderPage();
    await screen.findByText("Ana Souza");
    fireEvent.click(screen.getByRole("button", { name: "Baixar planilha" }));
    expect(screen.getByText("O arquivo leva dados pessoais: nome, telefone, e-mail e cidade.")).toBeInTheDocument();
    expect(screen.getByText("Vão sair 232.394 freelancers.")).toBeInTheDocument();
    expect(
      screen.getByText("A planilha para em 100.000 linhas: saem 100.000 de 232.394. Use os filtros para baixar menos."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Fica registrado/)).not.toBeInTheDocument();
  });
});
