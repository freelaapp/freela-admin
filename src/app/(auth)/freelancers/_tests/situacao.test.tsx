import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FreelancerRow } from "@/modules/admin/infrastructure/admin-lists-api";
import type { ProvidersStatusCounts } from "@/modules/admin/infrastructure/admin-api";

const { state, mutation, http } = vi.hoisted(() => ({
  http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  state: {
    rows: [] as unknown[],
    counts: undefined as unknown,
  },
  mutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

const base = {
  userId: "user-1",
  providerGlobalId: "pg-1",
  phone: null,
  email: null,
  jobTitle: "garcom",
  services: ["garcom"],
  bio: null,
  city: "Osasco",
  uf: "SP",
  isActive: true,
  createdAt: "2026-09-01T12:00:00.000Z",
  userCreatedAt: "2026-09-01T12:00:00.000Z",
  trabalhos: 0,
  avaliacao: null,
  score: 50,
  lowPriority: false,
  lowPrioritySince: null,
  orientationStatus: null,
};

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
vi.mock("@/modules/admin/application/use-providers-status-counts", () => ({
  useProvidersStatusCounts: () => ({ data: state.counts }),
}));
vi.mock("@/modules/admin/application/use-admin-update-provider", () => ({ useAdminUpdateProvider: mutation }));
vi.mock("@/modules/admin/application/use-cities-catalog", () => ({ useCitiesCatalog: () => ({ data: [] }) }));
vi.mock("@/modules/admin/application/use-admin-catalog", () => ({ useCatalogRoles: () => ({ data: [] }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../_components/completeness-card", () => ({ CompletenessCard: () => null }));
vi.mock("@/components/admin/orientation/orientation-provider-section", () => ({ OrientationProviderSection: () => null }));
vi.mock("@/components/admin/provider/pix-key-replace-section", () => ({ PixKeyReplaceSection: () => null }));
vi.mock("@/components/admin/excluir-usuario-dialog", () => ({ ExcluirUsuarioPanel: () => null }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import FreelancersPage from "../page";

const COUNTS: ProvidersStatusCounts = {
  active: 12345,
  banned: 21,
  deletionRequested: 40,
  profileInactive: 0,
  inactive: 61,
  suspended: 8,
  noOrientation: 9000,
  deleted: 905,
  total: 12406,
  computedAt: "2026-11-18T17:32:00.000Z",
};

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <FreelancersPage />
    </QueryClientProvider>,
  );
}

/** A linha da tabela. */
async function rowOf(name: string): Promise<HTMLElement> {
  return (await screen.findByText(name)).closest("tr")!;
}

const lastParams = () => http.get.mock.calls.at(-1)?.[1].params;

beforeEach(() => {
  // O executor roda os arquivos num processo só: tira da tela o que o anterior deixou.
  cleanup();
  window.history.replaceState(null, "", "/freelancers");
  state.rows = [];
  state.counts = undefined;
  http.get.mockReset();
  http.get.mockImplementation(async () => ({
    data: { data: state.rows, page: { limit: 50, nextCursor: null }, total: { value: state.rows.length, approx: false } },
  }));
});
afterEach(cleanup);

describe("Freelancers — situação da conta (D5, fatia B)", () => {
  it("coluna Situação; quem pediu exclusão sai como 'Exclusão pedida' (não Bloqueado) e não dá para banir", async () => {
    state.counts = COUNTS;
    state.rows = [
      { ...base, id: "p-ana", name: "Ana Souza", accountStatus: "ACTIVE", banned: false,
        suspension: { endsAt: "2026-11-21T03:00:00.000Z", requiresConversation: true } },
      { ...base, id: "p-bia", name: "Bia Lima", accountStatus: "DELETION_REQUESTED", banned: false, isActive: false, suspension: null },
      { ...base, id: "p-caio", name: "Caio Reis", accountStatus: "BANNED", banned: true, isActive: false, suspension: null },
    ] as unknown as FreelancerRow[];
    renderPage();
    const bia = await rowOf("Bia Lima");
    expect(within(bia).getByText("Exclusão pedida")).toBeInTheDocument();
    expect(within(bia).queryByText("Bloqueado")).not.toBeInTheDocument();
    const biaBan = within(bia).getByTitle("Pediu para excluir a conta: não dá para banir nem desbanir.");
    expect(biaBan).toBeDisabled();
    const ana = await rowOf("Ana Souza");
    expect(within(ana).getByText("Ativa")).toBeInTheDocument();
    expect(within(ana).getByText("Suspensa, volta em sáb 21/11 depois da conversa")).toBeInTheDocument();
    const caio = await rowOf("Caio Reis");
    expect(within(caio).getByText("Banida")).toBeInTheDocument();
    expect(within(caio).getByTitle("Desbanir")).toBeEnabled();
    // "Ver perfil" mostra a mesma situação (não "Inativo").
    fireEvent.click(within(bia).getByTitle("Ver perfil"));
    expect(screen.getByText("Conta: Exclusão pedida")).toBeInTheDocument();
  });

  it("faixa de contadores: legenda com a conta, cada número filtra, Excluídas é link", async () => {
    state.counts = COUNTS;
    renderPage();
    const strip = screen.getByRole("region", { name: "Freelancers por situação" });
    expect(within(strip).getByText(/Cada conta entra uma vez: Ativas \(12\.345\) \+ Banidas \(21\) \+ Exclusão pedida \(40\) = 12\.406/)).toBeInTheDocument();
    // Perfil desativado = 0: fora da faixa e da legenda.
    expect(within(strip).queryByRole("button", { name: /Perfil desativado/ })).not.toBeInTheDocument();
    fireEvent.click(within(strip).getByRole("button", { name: /Banidas/ }));
    await waitFor(() => expect(lastParams()).toMatchObject({ status: "banned" }));
    fireEvent.click(within(strip).getByRole("button", { name: /Suspensas agora/ }));
    await waitFor(() => expect(lastParams()).toMatchObject({ status: "suspended" }));
    fireEvent.click(within(strip).getByRole("button", { name: /Sem orientação/ }));
    await waitFor(() => expect(lastParams()).toMatchObject({ status: "active", orientation: "PENDING" }));
    expect(within(strip).getByRole("link", { name: /Usuários → Excluídos/ })).toHaveAttribute("href", "/usuarios");
    // O "?" diz a regra de "inativas" e de "excluídas" (D2 e D3 com o Denner).
    expect(within(strip).getByText(/não abre o app há 30 dias/)).toBeInTheDocument();
  });

  it("sem os contadores não há faixa; o filtro Situação tem as opções novas", async () => {
    state.rows = [
      { ...base, id: "p-bia", name: "Bia Lima", accountStatus: "BANNED", banned: true, isActive: false, suspension: null },
    ];
    renderPage();
    await rowOf("Bia Lima");
    expect(screen.queryByRole("region", { name: "Freelancers por situação" })).not.toBeInTheDocument();
    const options = within(screen.getByLabelText("Situação")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toContain("Banidas");
    expect(options).toContain("Inativas (qualquer motivo)");
  });
});
