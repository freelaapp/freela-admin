import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContractorItem } from "@/modules/admin/infrastructure/admin-api";
import EmpresasPage from "../page";

/** Risco trabalhista F4 (6.2, A8): o aceite dos termos na lista e no detalhe de Empresas. */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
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

const state = vi.hoisted(() => ({ contractors: [] as unknown[] }));
vi.mock("@/modules/admin/application/use-admin-contractors", () => ({
  useAdminContractors: () => ({ data: state.contractors, isLoading: false, isError: false }),
  useAdminUpdateContractor: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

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

function renderIt() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <EmpresasPage />
    </QueryClientProvider>,
  );
}

const rowOf = (company: string) => screen.getAllByText(company)[0].closest("tr") as HTMLElement;
const openDetails = (company: string) =>
  fireEvent.click(within(rowOf(company)).getByRole("button", { name: "Ver detalhes" }));

describe("Empresas — termos (A8)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

  it("aceito: 'Termos: versão 01/12/2026 aceita por Carla Mendes em 02/12 14h05 (site, IP 200.1.2.3)'", () => {
    renderIt();
    openDetails("Bar do Zé");
    expect(screen.getByTestId("terms-acceptance")).toHaveTextContent(
      "Termos: versão 01/12/2026 aceita por Carla Mendes em 02/12 14h05 (site, IP 200.1.2.3)",
    );
  });

  it("não aceito: 'Ainda não aceitou a versão 01/12/2026'", () => {
    renderIt();
    openDetails("Rede X");
    expect(screen.getByTestId("terms-acceptance")).toHaveTextContent("Ainda não aceitou a versão 01/12/2026");
  });

  it("o filtro 'Não aceitou os termos novos' deixa só quem não aceitou", () => {
    renderIt();
    expect(rowOf("Bar do Zé")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Não aceitou os termos novos"));
    expect(screen.queryByText("Bar do Zé")).not.toBeInTheDocument();
    expect(rowOf("Rede X")).toBeInTheDocument();
  });

  it("o resumo com a conta e a fonte", async () => {
    renderIt();
    const box = await screen.findByTestId("terms-summary");
    expect(box).toHaveTextContent(
      "132 de 240 empresas ativas aceitaram a versão 01/12/2026. Fonte: aceites gravados até 24/11 14h05.",
    );
    expect(box).toHaveTextContent("Lojas ativas = lojas (shared.stores) ativas com a empresa ativa.");
  });

  it("sem a chave (404 → sem resumo e sem termsAcceptance): nada aparece", async () => {
    state.contractors = [base];
    terms.getContractorTermsSummary.mockResolvedValue(null);
    renderIt();
    await waitFor(() => expect(terms.getContractorTermsSummary).toHaveBeenCalled());
    expect(screen.queryByTestId("terms-summary")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Não aceitou os termos novos")).not.toBeInTheDocument();
    openDetails("Bar do Zé");
    expect(screen.queryByTestId("terms-acceptance")).not.toBeInTheDocument();
  });
});
