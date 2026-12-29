import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getAdminContractor,
  getContractorCounters,
  getContractorsPage,
} from "@/modules/admin/infrastructure/admin-lists-api";
import type { ContractorItem } from "@/modules/admin/infrastructure/admin-api";
import EmpresasPage from "../page";
import { rowOfItem } from "./fixtures";

/** Risco trabalhista F4 (6.2, A8): o aceite dos termos na lista e no detalhe de Empresas. */

vi.mock("next/navigation", () => import("@/modules/shared/application/fake-next-navigation"));
vi.mock("@/modules/admin/infrastructure/admin-lists-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/admin-lists-api")>()),
  getContractorsPage: vi.fn(),
  getContractorCounters: vi.fn(),
  getAdminContractor: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/admin/infrastructure/contractor-report-pdf", () => ({ generateContractorReportPdf: vi.fn() }));
vi.mock("@/components/admin/vacancy/abrir-vaga-dialog", () => ({ AbrirVagaDialog: () => null }));
vi.mock("@/components/admin/excluir-usuario-dialog", () => ({ ExcluirUsuarioPanel: () => null }));
vi.mock("../_components/preferences-dialog", () => ({ PreferencesDialog: () => null }));
vi.mock("@/components/admin/records/subject-records-actions", () => ({ SubjectRecordsActions: () => null }));
vi.mock("@/modules/admin/application/use-admin-contractor-settings", () => ({
  useAdminContractorSettings: () => ({
    data: { signedContractEnabled: true, rpaEnabled: true, inssRemindersEnabled: true },
    isLoading: false,
    isError: false,
  }),
}));

const terms = vi.hoisted(() => ({ getContractorTermsSummary: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/contractor-terms-api", () => terms);

const state = { contractors: [] as ContractorItem[] };

const base: ContractorItem = {
  id: "contractor-1",
  userId: "owner-user-1",
  companyName: "Bar do Zé",
  contactName: "Zé",
  contactEmail: null,
  registrationEmail: "ze@bardoze.com.br",
  contactPhone: "+5511999990000",
  city: "Campinas",
  uf: "SP",
  segment: "Bar",
  cnpj: "12.345.678/0001-90",
  cpf: null,
  isActive: true,
  createdAt: "2026-09-01T12:00:00.000Z",
  jobs: 3,
  ticketMedio: null,
  avaliacao: null,
};

const aceitou: ContractorItem = {
  ...base,
  termsAcceptance: {
    versionCode: "2026-12-01",
    accepted: true,
    byName: "Carla Mendes",
    at: "2026-12-02T17:05:00.000Z",
    channel: "SITE",
    ip: "200.1.2.3",
    scope: "ORGANIZATION",
  },
};
const naoAceitou: ContractorItem = {
  ...base,
  id: "contractor-2",
  userId: "owner-user-2",
  companyName: "Rede X",
  termsAcceptance: { versionCode: "2026-12-01", accepted: false },
};

/** A API de mentira: o filtro dos termos é dela, como no banco. */
function mockApi() {
  const pending = () => state.contractors.filter((c) => c.termsAcceptance?.accepted === false);
  vi.mocked(getContractorsPage).mockImplementation(async (params) => {
    const data = (params.termsPending ? pending() : state.contractors).map(rowOfItem);
    return { data, page: { limit: 50, nextCursor: null }, total: { value: data.length, approx: false } };
  });
  vi.mocked(getContractorCounters).mockImplementation(async () => ({
    total: state.contractors.length,
    termsPending: state.contractors.some((c) => c.termsAcceptance) ? pending().length : null,
    byUf: [{ uf: "SP", count: state.contractors.length }],
  }));
  vi.mocked(getAdminContractor).mockImplementation(async (id) => state.contractors.find((c) => c.id === id)!);
}

async function renderIt() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={qc}>
      <EmpresasPage />
    </QueryClientProvider>,
  );
  await screen.findByText("Bar do Zé");
  return view;
}

const rowOf = (company: string) => screen.getAllByText(company)[0].closest("tr") as HTMLElement;
const openDetails = async (company: string) => {
  fireEvent.click(within(rowOf(company)).getByRole("button", { name: "Ver detalhes" }));
  await screen.findByText("Cadastro completo");
};

describe("Empresas — termos (A8)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, "", "/empresas");
    mockApi();
    state.contractors = [aceitou, naoAceitou];
    terms.getContractorTermsSummary.mockResolvedValue({
      version: { code: "2026-12-01", publishedAt: "2026-12-01T03:00:00.000Z", legalReviewPending: false },
      activeStores: 240,
      accepted: 132,
      notAccepted: 108,
      source: "aceites gravados",
      calc: "Lojas ativas = lojas (shared.stores) ativas com a empresa ativa.",
      at: "2026-11-24T17:05:00.000Z",
    });
  });
  afterEach(cleanup);

  it("aceito: 'Termos: versão 01/12/2026 aceita por Carla Mendes em 02/12 14h05 (site, IP 200.1.2.3)'", async () => {
    await renderIt();
    await openDetails("Bar do Zé");
    expect(screen.getByTestId("terms-acceptance")).toHaveTextContent(
      "Termos: versão 01/12/2026 aceita por Carla Mendes em 02/12 14h05 (site, IP 200.1.2.3)",
    );
  });

  it("não aceito: 'Ainda não aceitou a versão 01/12/2026'", async () => {
    await renderIt();
    await openDetails("Rede X");
    expect(screen.getByTestId("terms-acceptance")).toHaveTextContent("Ainda não aceitou a versão 01/12/2026");
  });

  it("o filtro 'Não aceitou os termos novos' deixa só quem não aceitou", async () => {
    await renderIt();
    expect(rowOf("Bar do Zé")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("checkbox", { name: /Não aceitou os termos novos/ }));
    await waitFor(() => expect(screen.queryByText("Bar do Zé")).not.toBeInTheDocument());
    expect(getContractorsPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ termsPending: "true" }),
      expect.anything(),
    );
    expect(rowOf("Rede X")).toBeInTheDocument();
  });

  it("o resumo com a conta e a fonte", async () => {
    await renderIt();
    const box = await screen.findByTestId("terms-summary");
    expect(box).toHaveTextContent(
      "132 de 240 empresas ativas aceitaram a versão 01/12/2026. Fonte: aceites gravados até 24/11 14h05.",
    );
    expect(box).toHaveTextContent("Lojas ativas = lojas (shared.stores) ativas com a empresa ativa.");
  });

  it("sem a chave (404 → sem resumo e sem termsAcceptance): nada aparece", async () => {
    state.contractors = [base];
    terms.getContractorTermsSummary.mockResolvedValue(null);
    await renderIt();
    await waitFor(() => expect(terms.getContractorTermsSummary).toHaveBeenCalled());
    expect(screen.queryByTestId("terms-summary")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /Não aceitou os termos novos/ })).not.toBeInTheDocument();
    await openDetails("Bar do Zé");
    expect(screen.queryByTestId("terms-acceptance")).not.toBeInTheDocument();
  });
});
