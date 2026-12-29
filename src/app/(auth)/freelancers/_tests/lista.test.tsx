import "@testing-library/jest-dom";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A lista de Freelancers lida da rota nova. Aqui só o cliente HTTP é de mentira: a linha passa
 * pelo schema, pelo gancho e pela tabela de verdade.
 */
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
const h = vi.hoisted(() => ({
  mutation: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  restore: vi.fn(),
  counts: undefined as unknown,
  exported: vi.fn(),
}));

vi.mock("@/modules/shared/infrastructure/authed-client", () => ({ createAuthedClient: () => http }));
vi.mock("next/navigation", () => import("@/modules/shared/application/fake-next-navigation"));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/admin/application/use-admin-providers", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAdminBanFreelancer: h.mutation,
  useProvidersFilterOptions: () => ({ data: { ufs: ["SP"], cities: ["Osasco"], services: ["garcom"] } }),
  useClearLowPriority: () => ({ mutate: h.restore, isPending: false }),
}));
vi.mock("@/modules/admin/application/use-export-providers", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useExportProviders: () => ({ download: h.exported }),
}));
vi.mock("@/modules/admin/application/use-admin-update-provider", () => ({ useAdminUpdateProvider: h.mutation }));
vi.mock("@/modules/admin/application/use-providers-status-counts", () => ({
  useProvidersStatusCounts: () => ({ data: h.counts }),
}));
vi.mock("@/modules/admin/application/use-cities-catalog", () => ({ useCitiesCatalog: () => ({ data: [] }) }));
vi.mock("@/modules/admin/application/use-admin-catalog", () => ({ useCatalogRoles: () => ({ data: [] }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
vi.mock("../_components/completeness-card", () => ({ CompletenessCard: () => null }));
vi.mock("@/components/admin/orientation/orientation-provider-section", () => ({ OrientationProviderSection: () => null }));
vi.mock("@/components/admin/provider/pix-key-replace-section", () => ({ PixKeyReplaceSection: () => null }));
vi.mock("@/components/admin/excluir-usuario-dialog", () => ({ ExcluirUsuarioPanel: () => null }));

import FreelancersPage from "../page";

const LIST = "/bars-restaurants/admin/lists/freelancers";

const ana = {
  id: "prov-1",
  userId: "user-1",
  providerGlobalId: null,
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
  // Perfil criado meses depois da conta: a coluna e o perfil mostram a data da CONTA.
  createdAt: "2026-09-01T12:00:00.000Z",
  userCreatedAt: "2026-03-10T12:00:00.000Z",
  trabalhos: 4,
  avaliacao: 4.8,
  score: 90,
  lowPriority: true,
  lowPrioritySince: null,
  signupOrigin: null,
  orientationStatus: "APPROVED",
};

const answer = (data: unknown[], total = data.length, approx = false) => ({
  data: { data, page: { limit: 50, nextCursor: null }, total: { value: total, approx } },
});

const listCalls = () => http.get.mock.calls.filter(([url]) => url === LIST).map(([, config]) => config.params);
const lastParams = () => listCalls().at(-1);

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <FreelancersPage />
    </QueryClientProvider>,
  );
}

async function rowOf(name: string) {
  return (await screen.findByText(name)).closest("tr")!;
}

beforeEach(() => {
  // O executor roda os arquivos num processo só: tira da tela o que o anterior deixou.
  cleanup();
  window.history.replaceState(null, "", "/freelancers");
  http.get.mockReset();
  http.get.mockImplementation(async (url: string) => {
    if (url === LIST) return answer([ana]);
    throw new Error(`pedido inesperado: ${url}`);
  });
  h.restore.mockReset();
  h.exported.mockReset();
  h.counts = undefined;
});
afterEach(cleanup);

describe("Freelancers: lista do banco", () => {
  it("Ver perfil mostra a apresentação", async () => {
    renderPage();
    const row = await rowOf("Ana Souza");
    fireEvent.click(within(row).getByTitle("Ver perfil"));
    const bio = screen.getByText("Trabalho com eventos há 5 anos.");
    expect(bio.closest(".overflow-y-auto")).toHaveClass("max-h-[88vh]");
    // Mesma data de cadastro da coluna (a da conta).
    expect(screen.getAllByText(/10\/03\/2026/)).toHaveLength(2);
    expect(screen.queryByText(/01\/09\/2026/)).not.toBeInTheDocument();
  });

  it("9 colunas; só Cadastro ordena, e a ordem vai para a API", async () => {
    renderPage();
    await rowOf("Ana Souza");
    const headers = screen.getAllByRole("columnheader").map((th) => th.textContent?.trim());
    expect(headers).toEqual(["Nome", "Cidade/UF", "Cargos", "Nota e vagas", "Pontuação", "Origem", "Cadastro", "Situação", "Ações"]);
    // Só um cabeçalho tem o botão de ordenar.
    const sortable = screen.getAllByRole("columnheader").filter((th) => within(th).queryByRole("button"));
    expect(sortable.map((th) => th.textContent?.trim())).toEqual(["Cadastro"]);
    expect(screen.getByRole("columnheader", { name: "Pontuação" })).toHaveAttribute(
      "title",
      "50 pontos, mais 2 por vaga concluída (no máximo 30 pontos), mais 4 vezes a nota média. No máximo 100.",
    );
    expect(lastParams()).toMatchObject({ limit: 50, sort: "-createdAt" });
    const header = screen.getByRole("columnheader", { name: /Cadastro/ });
    expect(header).toHaveAttribute("title", "Data em que a conta foi criada. A ordem segue a criação do perfil, que pode ser outra.");
    fireEvent.click(within(header).getByRole("button"));
    await waitFor(() => expect(lastParams()).toMatchObject({ sort: "createdAt" }));
    expect(screen.queryByRole("button", { name: "Próxima página" })).not.toBeInTheDocument();
  });

  it("a linha junta nota e vagas, situação, orientação e prioridade baixa", async () => {
    renderPage();
    const row = await rowOf("Ana Souza");
    expect(within(row).getByText("(32) 99999-0000")).toBeInTheDocument();
    expect(within(row).getByText("Juiz de Fora/MG")).toBeInTheDocument();
    expect(within(row).getByText("4,8 · 4 vagas")).toBeInTheDocument();
    expect(within(row).getByText("Ativa")).toBeInTheDocument();
    expect(within(row).getByText("Liberado")).toBeInTheDocument();
    expect(within(row).getByText("Prioridade baixa")).toBeInTheDocument();
  });

  it("filtros com rótulo vão à API; Limpar filtros zera", async () => {
    renderPage();
    await rowOf("Ana Souza");
    for (const [label, key, value] of [
      ["Estado", "uf", "SP"],
      ["Cidade", "city", "Osasco"],
      ["Cargo", "service", "garcom"],
      ["Situação", "status", "banned"],
      ["Orientação", "orientation", "APPROVED"],
      ["Prioridade", "priority", "normal"],
    ]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
      await waitFor(() => expect(lastParams()).toMatchObject({ [key]: value }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    await waitFor(() => expect(window.location.search).toBe(""));
    expect(screen.getByLabelText("Estado")).toHaveValue("");
  });

  it("a faixa de contagens muda situação e orientação num pedido só", async () => {
    h.counts = {
      active: 10, banned: 1, deletionRequested: 0, profileInactive: 0, inactive: 1,
      suspended: 0, noOrientation: 3, deleted: 2, total: 11, computedAt: "2026-12-29T12:00:00.000Z",
    };
    renderPage();
    await rowOf("Ana Souza");
    const before = listCalls().length;
    fireEvent.click(screen.getByRole("button", { name: /Sem orientação/ }));
    await waitFor(() => expect(listCalls()).toHaveLength(before + 1));
    await act(async () => {});
    expect(listCalls()).toHaveLength(before + 1);
    expect(lastParams()).toMatchObject({ status: "active", orientation: "PENDING" });
  });

  it("Restaurar prioridade pergunta no diálogo da casa", async () => {
    renderPage();
    const row = await rowOf("Ana Souza");
    fireEvent.click(within(row).getByTitle("Restaurar prioridade"));
    expect(
      screen.getByText("Restaurar a prioridade de Ana Souza? Ele volta a aparecer na ordem normal para as empresas."),
    ).toBeInTheDocument();
    expect(h.restore).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: "Restaurar prioridade" }).at(-1)!);
    expect(h.restore).toHaveBeenCalledWith({ userId: "user-1" }, expect.anything());
  });

  it("sem filtro o total é 'cerca de'; a planilha sai da API com os filtros da tela e fica registrada", async () => {
    http.get.mockImplementation(async () => answer([ana], 232_394, true));
    h.exported.mockResolvedValue({ blob: new Blob(["ok"]), filename: "f.csv" });
    window.history.replaceState(null, "", "/freelancers?uf=SP&q=maria");
    renderPage();
    await rowOf("Ana Souza");
    fireEvent.click(screen.getByRole("button", { name: "Baixar planilha" }));
    expect(screen.getByText("Vão sair cerca de 232.394 freelancers.")).toBeInTheDocument();
    expect(screen.getByText("Filtros: Busca maria · Estado SP")).toBeInTheDocument();
    expect(screen.getByText("O arquivo leva dados pessoais: nome, telefone, e-mail e cidade.")).toBeInTheDocument();
    expect(screen.getByText("Fica registrado quem baixou, quando e com quais filtros.")).toBeInTheDocument();
    // Sem o teto de 100 mil da planilha do navegador.
    expect(screen.queryByText(/A planilha para em/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Baixar" }));
    await waitFor(() => expect(h.exported).toHaveBeenCalled());
    expect(h.exported.mock.calls[0][0]).toEqual({ uf: "SP", q: "maria", sort: "-createdAt" });
  });

  it("busca por número: a API do arquivo é a mesma da lista, então o total vale", async () => {
    h.exported.mockResolvedValue({ blob: new Blob(["ok"]), filename: "f.csv" });
    window.history.replaceState(null, "", "/freelancers?q=" + encodeURIComponent("(32) 9999"));
    renderPage();
    await rowOf("Ana Souza");
    fireEvent.click(screen.getByRole("button", { name: "Baixar planilha" }));
    expect(screen.getByText("Vai sair 1 freelancer.")).toBeInTheDocument();
    expect(screen.queryByText(/não procura por CPF/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Baixar" }));
    await waitFor(() => expect(h.exported).toHaveBeenCalled());
    expect(h.exported.mock.calls[0][0]).toEqual({ q: "(32) 9999", sort: "-createdAt" });
  });

  it("API antiga (sem a rota): diz que a lista ainda não está disponível", async () => {
    http.get.mockRejectedValue({ isAxiosError: true, response: { status: 404, data: {} } });
    renderPage();
    expect(await screen.findByText("Esta lista ainda não está disponível neste ambiente.")).toBeInTheDocument();
    expect(screen.queryByText("Nenhum freelancer ainda.")).not.toBeInTheDocument();
  });
});
