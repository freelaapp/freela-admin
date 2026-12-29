import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => import("@/modules/shared/application/fake-next-navigation"));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/admin/infrastructure/contractor-report-pdf", () => ({ generateContractorReportPdf: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/contractor-terms-api", () => ({
  getContractorTermsSummary: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/components/admin/records/subject-records-actions", () => ({ SubjectRecordsActions: () => null }));
vi.mock("@/modules/admin/application/use-admin-contractor-settings", () => ({
  useAdminContractorSettings: () => ({ data: undefined, isLoading: false, isError: false }),
}));
vi.mock("@/lib/download-blob", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/download-blob")>()),
  downloadBlob: vi.fn(),
}));
vi.mock("@/modules/admin/infrastructure/cities-catalog-api", () => ({ getCitiesCatalog: vi.fn() }));
vi.mock("@/components/admin/vacancy/abrir-vaga-dialog", () => ({
  AbrirVagaDialog: ({
    contractorCity,
    cityOptions,
    citiesNotice,
  }: {
    contractorCity: string | null;
    cityOptions: string[];
    citiesNotice?: React.ReactNode;
  }) => (
    <div>
      <div data-testid="vaga-probe">{`${contractorCity} | ${cityOptions.join(",")}`}</div>
      <div data-testid="vaga-aviso">{citiesNotice}</div>
    </div>
  ),
}));
// Sonda: exclui "de verdade" (a mesma invalidação do hook) sem o formulário.
vi.mock("@/components/admin/excluir-usuario-dialog", async () => {
  const { useQueryClient } = await import("@tanstack/react-query");
  return {
    ExcluirUsuarioPanel: ({ onDeleted }: { onDeleted: () => void }) => {
      const client = useQueryClient();
      return (
        <button
          type="button"
          onClick={() => {
            void client.invalidateQueries({ queryKey: ["admin"] });
            onDeleted();
          }}
        >
          Confirmar exclusão
        </button>
      );
    },
  };
});
vi.mock("@/modules/admin/infrastructure/admin-lists-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/admin-lists-api")>()),
  getContractorsPage: vi.fn(),
  getContractorCounters: vi.fn(),
  getAdminContractor: vi.fn(),
  exportContractors: vi.fn(),
}));

import { downloadBlob } from "@/lib/download-blob";
import type { ContractorItem } from "@/modules/admin/infrastructure/admin-api";
import {
  getAdminContractor,
  getContractorCounters,
  exportContractors,
  getContractorsPage,
} from "@/modules/admin/infrastructure/admin-lists-api";
import { getCitiesCatalog } from "@/modules/admin/infrastructure/cities-catalog-api";
import EmpresasPage from "../page";
import { rowOfItem } from "./fixtures";

const ITEM: ContractorItem = {
  id: "c1",
  userId: "u1",
  companyName: "Bar Exemplo",
  contactName: "Ana Modelo",
  contactEmail: "contato@exemplo.com",
  registrationEmail: "login@exemplo.com",
  contactPhone: "+5511999990000",
  city: "Jundiaí",
  uf: "SP",
  segment: "Bar",
  cnpj: "12.345.678/0001-90",
  cpf: null,
  isActive: true,
  createdAt: "2026-12-01T12:00:00.000Z",
  jobs: 3,
  ticketMedio: 15000,
  avaliacao: 4.5,
};

const pageOf = (items: ContractorItem[], nextCursor: string | null = null, total = items.length) => ({
  data: items.map(rowOfItem),
  page: { limit: 50, nextCursor },
  total: { value: total, approx: false },
});

const COUNTERS = {
  total: 493,
  termsPending: 108,
  byUf: [
    { uf: "RJ", count: 93 },
    { uf: "SP", count: 400 },
  ],
};

const httpError = (status: number, code?: string) =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: code ? { error: { code, message: "x" } } : {},
  });

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <EmpresasPage />
    </QueryClientProvider>,
  );
}

const loaded = () => screen.findByText("Bar Exemplo");
const click = (name: string) => fireEvent.click(screen.getAllByRole("button", { name })[0]);
const estado = () => screen.getByLabelText("Estado");

beforeEach(() => {
  window.history.replaceState(null, "", "/empresas");
  vi.mocked(getContractorsPage).mockReset().mockResolvedValue(pageOf([ITEM], "c2", 493));
  vi.mocked(getContractorCounters).mockReset().mockResolvedValue(COUNTERS);
  vi.mocked(getAdminContractor).mockReset().mockResolvedValue(ITEM);
  vi.mocked(exportContractors)
    .mockReset()
    .mockResolvedValue({ blob: new Blob(["Empresa\r\n"]), filename: "empresas-2026-12-29.csv" });
  vi.mocked(getCitiesCatalog).mockReset().mockResolvedValue([
    { name: "Campinas", uf: "SP" },
    { name: "Jundiaí", uf: "SP" },
    { name: "Ubatuba", uf: "SP" },
    { name: "Niterói", uf: "RJ" },
  ]);
  vi.mocked(downloadBlob).mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.innerWidth = 1024;
});

describe("/empresas: lista em páginas (L06)", () => {
  it("mostra a linha, o total do banco, e não baixa a lista inteira nem o detalhe", async () => {
    renderPage();
    await loaded();
    expect(screen.getByText(/Mostrando 1 de 493 empresas/)).toBeInTheDocument();
    expect(screen.getByText(/3 vagas/)).toHaveTextContent("R$");
    expect(getContractorsPage).toHaveBeenCalledWith({ limit: 50, sort: "-createdAt" }, expect.anything());
    expect(exportContractors).not.toHaveBeenCalled();
    expect(getAdminContractor).not.toHaveBeenCalled();
    expect(getCitiesCatalog).not.toHaveBeenCalled();
  });

  it("estado com a contagem da base; a contagem some com busca", async () => {
    renderPage();
    await loaded();
    expect(await screen.findByRole("option", { name: "SP (400)" })).toBeInTheDocument();
    expect(screen.getByText("Números contados na base inteira.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Não aceitou os termos novos (108)" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: "bar" } });
    fireEvent.keyDown(screen.getByLabelText("Buscar"), { key: "Enter" });
    expect(await screen.findByRole("option", { name: "SP" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Não aceitou os termos novos" })).toBeInTheDocument();
    await waitFor(() =>
      expect(getContractorsPage).toHaveBeenLastCalledWith(expect.objectContaining({ q: "bar" }), expect.anything()),
    );
  });

  it("filtrar por estado pede ao banco, grava no endereço e esconde a contagem dos termos", async () => {
    renderPage();
    await loaded();
    await screen.findByRole("option", { name: "SP (400)" });
    fireEvent.change(estado(), { target: { value: "SP" } });
    await waitFor(() =>
      expect(getContractorsPage).toHaveBeenLastCalledWith(expect.objectContaining({ uf: "SP" }), expect.anything()),
    );
    expect(window.location.search).toBe("?uf=SP");
    expect(screen.getByRole("checkbox", { name: "Não aceitou os termos novos" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "SP (400)" })).toBeInTheDocument();
  });

  it("link com estado que não está nos contadores mantém o filtro visível", async () => {
    window.history.replaceState(null, "", "/empresas?uf=AC");
    renderPage();
    await loaded();
    expect(estado()).toHaveValue("AC");
  });

  it("chave dos termos desligada: sem o filtro, e o link antigo perde o parâmetro", async () => {
    window.history.replaceState(null, "", "/empresas?termsPending=true");
    vi.mocked(getContractorCounters).mockResolvedValue({ ...COUNTERS, termsPending: null });
    renderPage();
    await loaded();
    await waitFor(() => expect(window.location.search).toBe(""));
    expect(screen.queryByRole("checkbox", { name: /Não aceitou/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Limpar filtros" })).not.toBeInTheDocument();
  });

  it("contadores que falham avisam e não viram zero", async () => {
    vi.mocked(getContractorCounters).mockRejectedValue(httpError(500));
    renderPage();
    await loaded();
    expect(await screen.findByText(/Não conseguimos carregar as contagens\./)).toBeInTheDocument();
    expect(screen.queryByText(/\(0\)/)).not.toBeInTheDocument();
  });

  it("ordena por nome no banco", async () => {
    renderPage();
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: "Empresa" }));
    await waitFor(() =>
      expect(getContractorsPage).toHaveBeenLastCalledWith(expect.objectContaining({ sort: "name" }), expect.anything()),
    );
  });

  it("sem nome de fantasia mostra o responsável", async () => {
    vi.mocked(getContractorsPage).mockResolvedValue(pageOf([{ ...ITEM, companyName: "  " }]));
    renderPage();
    expect((await screen.findAllByText("Ana Modelo")).length).toBe(2);
  });
});

describe("/empresas: detalhe lido ao abrir", () => {
  it.each(["Ver detalhes", "Editar", "Documentos e cobrança"])("%s lê só aquela empresa", async (action) => {
    renderPage();
    await loaded();
    vi.mocked(getAdminContractor).mockReturnValue(new Promise(() => {}));
    click(action);
    expect(screen.getByLabelText("Carregando a empresa")).toBeInTheDocument();
    expect(getAdminContractor).toHaveBeenCalledWith("c1");
  });

  it("Editar não mostra o formulário antes do detalhe, e Salvar fica desligado", async () => {
    renderPage();
    await loaded();
    vi.mocked(getAdminContractor).mockReturnValue(new Promise(() => {}));
    click("Editar");
    expect(screen.queryByLabelText("Nome da empresa")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar alterações" })).toBeDisabled();
  });

  it("Ver detalhes mostra documento e e-mail vindos do detalhe", async () => {
    renderPage();
    await loaded();
    click("Ver detalhes");
    expect(await screen.findByText("12.345.678/0001-90")).toBeInTheDocument();
    expect(screen.getByText("contato@exemplo.com")).toBeInTheDocument();
    expect(screen.getByText("E-mail (login): login@exemplo.com")).toBeInTheDocument();
  });

  it("erro tem 'Tentar de novo' e traz os dados", async () => {
    renderPage();
    await loaded();
    vi.mocked(getAdminContractor).mockRejectedValueOnce(httpError(500));
    click("Editar");
    expect(await screen.findByText("Não conseguimos carregar os dados da empresa.")).toBeInTheDocument();
    click("Tentar de novo");
    expect(await screen.findByLabelText("Nome da empresa")).toHaveValue("Bar Exemplo");
  });

  it("empresa que não existe mais diz isso, sem 'Tentar de novo'", async () => {
    renderPage();
    await loaded();
    vi.mocked(getAdminContractor).mockRejectedValue(httpError(404, "CONTRACTOR_NOT_FOUND"));
    click("Ver detalhes");
    expect(await screen.findByText("Esta empresa não existe mais.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
  });
});

describe("/empresas: abrir vaga, excluir e planilha", () => {
  it("as cidades vêm do catálogo inteiro, de todos os estados, e não das linhas da página", async () => {
    renderPage();
    await loaded();
    click("Abrir vaga em nome da empresa");
    await waitFor(() =>
      expect(screen.getByTestId("vaga-probe").textContent).toBe("Jundiaí | Campinas,Jundiaí,Ubatuba,Niterói"),
    );
  });

  it("catálogo fora do ar: avisa, e a cidade do cadastro continua", async () => {
    vi.mocked(getCitiesCatalog).mockRejectedValue(httpError(500));
    renderPage();
    await loaded();
    click("Abrir vaga em nome da empresa");
    expect(await screen.findByText(/Não conseguimos carregar a lista de cidades/)).toBeInTheDocument();
    expect(screen.getByTestId("vaga-aviso")).toHaveTextContent("Não conseguimos carregar a lista de cidades");
    expect(screen.getByTestId("vaga-probe")).toHaveTextContent("Jundiaí |");
  });

  it("enquanto o catálogo carrega, o diálogo diz que está carregando", async () => {
    vi.mocked(getCitiesCatalog).mockReturnValue(new Promise(() => {}));
    renderPage();
    await loaded();
    click("Abrir vaga em nome da empresa");
    expect(screen.getByTestId("vaga-aviso")).toHaveTextContent("Carregando a lista de cidades…");
  });

  it("excluir uma empresa relê a lista e os contadores", async () => {
    renderPage();
    await loaded();
    click("Excluir conta");
    vi.mocked(getContractorsPage).mockResolvedValue(pageOf([], null, 0));
    const counted = vi.mocked(getContractorCounters).mock.calls.length;
    click("Confirmar exclusão");
    expect(await screen.findByText("Nenhuma empresa ainda.")).toBeInTheDocument();
    expect(vi.mocked(getContractorCounters).mock.calls.length).toBeGreaterThan(counted);
  });

  it("planilha: diz os filtros da tela, avisa do registro e só então baixa o arquivo da API", async () => {
    window.history.replaceState(null, "", "/empresas?uf=SP");
    vi.mocked(getContractorsPage).mockResolvedValue(pageOf([ITEM], null, 1));
    renderPage();
    await loaded();
    await screen.findByRole("option", { name: "SP (400)" });
    click("Baixar planilha");
    const dialog = screen.getByRole("dialog", { name: "Baixar planilha" });
    // O total é o da lista filtrada, e não o da base inteira.
    expect(within(dialog).getByText("Vai sair 1 empresa.")).toBeInTheDocument();
    expect(within(dialog).getByText("Filtros: Estado SP")).toBeInTheDocument();
    expect(within(dialog).getByText("Fica registrado quem baixou, quando e com quais filtros.")).toBeInTheDocument();
    expect(within(dialog).queryByText(/sem os filtros da tela/)).not.toBeInTheDocument();
    expect(exportContractors).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Baixar" }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
    expect(exportContractors).toHaveBeenCalledWith({ uf: "SP", sort: "-createdAt" }, expect.anything());
    expect(vi.mocked(downloadBlob).mock.calls[0][1]).toBe("empresas-2026-12-29.csv");
  });

  it("no celular, as oito ações aparecem com texto", async () => {
    window.innerWidth = 360;
    vi.stubGlobal("matchMedia", () => ({ addEventListener: () => {}, removeEventListener: () => {} }));
    renderPage();
    await loaded();
    const actions = screen.getByTestId("data-table-card-actions");
    expect(within(actions).getAllByRole("button")).toHaveLength(8);
    expect(within(actions).getByText("Gerenciar funcionário")).toBeInTheDocument();
  });
});
