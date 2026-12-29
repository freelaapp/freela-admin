import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FreelancerRow } from "@/modules/admin/infrastructure/admin-lists-api";

const { mutation, http } = vi.hoisted(() => ({
  mutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
  http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const ana = {
  id: "prov-1",
  userId: "user-1",
  providerGlobalId: "pg-1",
  name: "Ana Souza",
  phone: "+5532999990000",
  email: "ana@exemplo.com",
  jobTitle: "garcom",
  services: ["garcom"],
  bio: "Trabalho com eventos há 5 anos.",
  city: "Juiz de Fora",
  uf: "MG",
  isActive: true,
  banned: false,
  accountStatus: "ACTIVE",
  suspension: null,
  createdAt: "2026-09-01T12:00:00.000Z",
  userCreatedAt: "2026-09-01T12:00:00.000Z",
  trabalhos: 4,
  avaliacao: 4.8,
  score: 90,
  lowPriority: false,
  lowPrioritySince: null,
  orientationStatus: "APPROVED",
} as unknown as FreelancerRow;

vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({ createAuthedClient: () => http }));
vi.mock("next/navigation", () => import("@/modules/shared/application/fake-next-navigation"));
vi.mock("@/modules/admin/application/use-admin-providers", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAdminBanFreelancer: mutation,
  useProvidersFilterOptions: () => ({ data: { ufs: [], cities: [], services: [] } }),
  useClearLowPriority: mutation,
}));
vi.mock("@/modules/admin/application/use-admin-update-provider", () => ({ useAdminUpdateProvider: mutation }));
// D5, fatia B: sem a rota de contadores (API antiga) neste teste.
vi.mock("@/modules/admin/application/use-providers-status-counts", () => ({
  useProvidersStatusCounts: () => ({ data: undefined }),
}));
vi.mock("@/modules/admin/application/use-cities-catalog", () => ({ useCitiesCatalog: () => ({ data: [] }) }));
vi.mock("@/modules/admin/application/use-admin-catalog", () => ({ useCatalogRoles: () => ({ data: [] }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
// Peças com dados próprios: fora do escopo deste teste.
vi.mock("../_components/completeness-card", () => ({ CompletenessCard: () => null }));
vi.mock("@/components/admin/orientation/orientation-provider-section", () => ({ OrientationProviderSection: () => null }));
vi.mock("@/components/admin/provider/pix-key-replace-section", () => ({ PixKeyReplaceSection: () => null }));
vi.mock("@/components/admin/excluir-usuario-dialog", () => ({ ExcluirUsuarioPanel: () => null }));

import FreelancersPage from "../page";

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FreelancersPage />
    </QueryClientProvider>,
  );

const lastParams = () => http.get.mock.calls.at(-1)?.[1].params;

beforeEach(() => {
  // O executor roda os arquivos num processo só: tira da tela o que o anterior deixou.
  cleanup();
  window.history.replaceState(null, "", "/freelancers");
  http.get.mockReset();
  http.get.mockResolvedValue({
    data: {
      data: [ana, { ...ana, id: "prov-2", name: "Bia Lima", orientationStatus: "REJECTED" }],
      page: { limit: 50, nextCursor: null },
      total: { value: 2, approx: false },
    },
  });
});
afterEach(cleanup);

describe("Freelancers — modal no celular", () => {
  it("'Ver perfil' rola por dentro (o X e o 'Fechar' não somem)", async () => {
    renderPage();
    fireEvent.click((await screen.findAllByTitle("Ver perfil"))[0]);

    const bio = screen.getByText("Trabalho com eventos há 5 anos.");
    expect(bio.closest(".overflow-y-auto")).toHaveClass("max-h-[88vh]");
    expect(screen.getAllByRole("button", { name: "Fechar" }).length).toBeGreaterThan(0);
  });

  it("a orientação aparece na coluna Situação", async () => {
    renderPage();
    const rowOf = async (name: string) => (await screen.findByText(name)).closest("tr")!;
    expect(within(await rowOf("Ana Souza")).getByText("Liberado")).toBeInTheDocument();
    expect(within(await rowOf("Bia Lima")).getByText("Não liberado")).toBeInTheDocument();
  });

  it("filtro Orientação vai ao servidor e 'Limpar filtros' zera", async () => {
    renderPage();
    await screen.findByText("Ana Souza");
    const select = screen.getByLabelText("Orientação");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Todas",
      "Pendente",
      "Liberado",
      "Não liberado",
    ]);
    fireEvent.change(select, { target: { value: "APPROVED" } });
    await waitFor(() => expect(lastParams()).toMatchObject({ orientation: "APPROVED" }));
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    await waitFor(() => expect(screen.getByLabelText("Orientação")).toHaveValue(""));
    expect(window.location.search).toBe("");
  });
});
