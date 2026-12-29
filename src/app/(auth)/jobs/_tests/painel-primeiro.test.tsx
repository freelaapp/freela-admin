import "@testing-library/jest-dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { VacancyItem } from "@/modules/admin/infrastructure/admin-api";

/**
 * Reunião de 30/11 (A2): Vagas Empresa abre no PAINEL e a tabela fica num botão. O filtro de
 * consultor (só super-admin) é o mesmo estado nos dois modos — no painel ele tem de aparecer.
 */
const state = vi.hoisted(() => ({
  vacancies: undefined as VacancyItem[] | undefined,
  isSuperAdmin: false,
  chamadas: [] as { consultantId: string | undefined; intervalo: number | undefined }[],
}));
const { mutation } = vi.hoisted(() => ({
  mutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ user: { name: "Suporte" }, isSuperAdmin: state.isSuperAdmin }),
}));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/admin/application/use-admin-vacancies", () => ({
  useAdminVacancies: (consultantId?: string, intervalo?: number) => {
    state.chamadas.push({ consultantId, intervalo });
    return { data: state.vacancies, isLoading: false, isError: false, isFetching: false };
  },
}));
vi.mock("@/modules/admin/application/use-contractor-contacts", () => ({
  useContractorContacts: () => ({ contactOf: () => undefined }),
}));
vi.mock("@/modules/admin/application/use-admin-consultants", () => ({
  useAdminConsultants: () => ({
    data: [
      { id: "cons-1", name: "Carla", code: "C01" },
      { id: "cons-2", name: "Davi", code: "D02" },
    ],
  }),
}));
vi.mock("@/modules/admin/application/use-issue-reports", () => ({ useOpenIssueReports: () => ({ data: [] }) }));
vi.mock("@/modules/admin/application/use-vacancy-candidacies", () => ({
  useConfirmCandidacy: mutation,
  useReinstateCandidacy: mutation,
  useAcceptCandidacy: mutation,
  useRestoreCandidacy: mutation,
  useConfirmPrestartByPhone: mutation,
  useVacancyCandidacies: () => ({ data: [], isLoading: false }),
}));
vi.mock("@/modules/admin/application/use-vacancy-reserves", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useVacancyReserves: () => ({ data: undefined }),
}));
vi.mock("@/modules/admin/application/use-admin-catalog", () => ({ useCatalogRoles: () => ({ data: [] }) }));
vi.mock("@/modules/admin/application/use-vacancy-feedbacks", () => ({
  useVacancyFeedbacks: () => ({ data: [], isLoading: false }),
}));
vi.mock("@/modules/admin/application/use-admin-cancel-vacancy", () => ({
  useAdminCancelVacancy: mutation,
  useFinalizeVacancy: mutation,
  getAxiosErrorMessage: () => "erro",
}));
vi.mock("@/modules/admin/application/use-admin-remove-candidacy", () => ({ useAdminRemoveCandidacy: mutation }));
vi.mock("@/modules/admin/application/use-vacancy-outreach", () => ({
  useVacancyOutreach: () => ({ enviados: new Map(), registros: new Map() }),
  useSendVacancyStageMessage: mutation,
  useResendVacancyGroupMessage: mutation,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

vi.mock("@/components/admin/vacancy/vacancy-candidacy-list", () => ({ VacancyCandidacyList: () => null }));
vi.mock("@/components/admin/vacancy/compatible-invite-section", () => ({ CompatibleInviteSection: () => null }));
vi.mock("@/components/admin/vacancy/vacancy-selection-round-section", () => ({
  VacancySelectionRoundSection: () => null,
}));
vi.mock("@/components/admin/vacancy/vacancy-feedbacks-section", () => ({ VacancyFeedbacksSection: () => null }));
vi.mock("@/components/admin/vacancy/vacancy-price-history-section", () => ({ VacancyPriceHistorySection: () => null }));
vi.mock("@/components/admin/vacancy/issue-report-queue", () => ({ IssueReportQueue: () => null }));
vi.mock("@/components/admin/vacancy/issue-report-resolution", () => ({ IssueReportResolution: () => null }));
// O quadro de verdade tem teste próprio; aqui só importa SE ele aparece e com quantas vagas.
vi.mock("../_components/vacancy-board", () => ({
  VacancyBoard: ({ vacancies }: { vacancies: unknown[] }) => (
    <div data-testid="quadro">{vacancies.length} vaga(s) no quadro</div>
  ),
}));
vi.mock("../_components/support-auto-settings-dialog", () => ({ SupportAutoSettingsDialog: () => null }));
vi.mock("../_components/vacancy-dispatch-cell", () => ({ VacancyDispatchCell: () => null }));
vi.mock("../_components/vacancy-documents-cell", () => ({ VacancyDocumentsCell: () => null }));
vi.mock("../_components/vacancy-group-broadcasts-section", () => ({ VacancyGroupBroadcastsSection: () => null }));
vi.mock("../_components/group-dispatch-badge", () => ({ GroupDispatchBadge: () => null }));
vi.mock("../_components/vacancy-roadmap", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  VacancyRoadmap: () => null,
}));
vi.mock("@/modules/admin/infrastructure/lots-api", async () => {
  const { AxiosError } = await import("axios");
  return {
    getAdminLotByVacancy: vi.fn(async () => {
      const err = new AxiosError("Not Found");
      err.response = { status: 404, data: {} } as never;
      throw err;
    }),
  };
});

import JobsPage from "../page";

const vaga = (over: Partial<VacancyItem> = {}): VacancyItem => ({
  id: "vac-1",
  contractorId: "c1",
  title: "Garçom",
  description: null,
  serviceType: "Garçom",
  date: "2026-10-20T00:00:00.000Z",
  startTime: "2026-10-20T21:00:00.000Z",
  endTime: "2026-10-21T03:00:00.000Z",
  payment: 15000,
  address: "Juiz de Fora",
  cityId: null,
  status: "CLOSED",
  createdAt: "2026-10-10T12:00:00.000Z",
  contractorCompanyName: "Bar do Zé",
  providerId: "p-ana",
  providerName: "Ana Souza",
  providerPixKeys: [],
  candidacyCount: 2,
  ...over,
});

function renderPage() {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <JobsPage />
    </QueryClientProvider>,
  );
}

const ultimaChamada = () => state.chamadas.at(-1)!;

beforeEach(() => {
  state.vacancies = [vaga()];
  state.isSuperAdmin = false;
  state.chamadas = [];
});

describe("Vagas Empresa abre no painel (reunião de 30/11)", () => {
  it("abre no quadro, sem a tabela, com o botão \"Ver tabela\" e a atualização de 60 s", () => {
    renderPage();
    expect(screen.getByTestId("quadro")).toHaveTextContent("1 vaga(s) no quadro");
    expect(screen.queryByTestId("data-table-desktop")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ver tabela/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Modo painel/ })).not.toBeInTheDocument();
    // O quadro fica aberto na TV: atualiza sozinho a cada minuto.
    expect(ultimaChamada().intervalo).toBe(60_000);
  });

  it("\"Ver tabela\" mostra a tabela (sem atualização automática) e \"Ver painel\" volta ao quadro", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Ver tabela/ }));
    expect(screen.queryByTestId("quadro")).not.toBeInTheDocument();
    expect(within(screen.getByTestId("data-table-desktop")).getByText("Bar do Zé")).toBeInTheDocument();
    expect(ultimaChamada().intervalo).toBeUndefined();

    fireEvent.click(screen.getByRole("button", { name: /Ver painel/ }));
    expect(screen.getByTestId("quadro")).toBeInTheDocument();
    expect(screen.queryByTestId("data-table-desktop")).not.toBeInTheDocument();
  });

  it("os botões do topo quebram linha no celular (Automação agora aparece de cara)", () => {
    renderPage();
    const verTabela = screen.getByRole("button", { name: /Ver tabela/ });
    expect(screen.getByRole("button", { name: /Automação/ })).toBeInTheDocument();
    expect(verTabela.parentElement).toHaveClass("flex-wrap");
  });
});

describe("Vagas Empresa — o filtro de consultor também aparece no painel", () => {
  it("super-admin escolhe o consultor na tabela e, de volta ao painel, vê o aviso e pode tirar o filtro", () => {
    state.isSuperAdmin = true;
    renderPage();
    // Sem filtro: a faixa do painel tem só o seletor, sem aviso.
    const faixa = screen.getByTestId("painel-filtro-consultor");
    expect(faixa).not.toHaveTextContent(/O painel mostra só/);

    fireEvent.click(screen.getByRole("button", { name: /Ver tabela/ }));
    fireEvent.change(screen.getByLabelText("Consultor:"), { target: { value: "cons-1" } });
    expect(ultimaChamada().consultantId).toBe("cons-1");

    fireEvent.click(screen.getByRole("button", { name: /Ver painel/ }));
    expect(screen.getByTestId("painel-filtro-consultor")).toHaveTextContent(
      "O painel mostra só as vagas das empresas de Carla (C01).",
    );
    // O seletor do painel mostra o mesmo consultor.
    expect(screen.getByLabelText("Consultor:")).toHaveValue("cons-1");

    fireEvent.click(screen.getByRole("button", { name: "Mostrar todos os consultores" }));
    expect(screen.getByTestId("painel-filtro-consultor")).not.toHaveTextContent(/O painel mostra só/);
    expect(ultimaChamada().consultantId).toBeUndefined();
  });

  it("super-admin troca o consultor direto no painel", () => {
    state.isSuperAdmin = true;
    renderPage();
    fireEvent.change(screen.getByLabelText("Consultor:"), { target: { value: "cons-2" } });
    expect(ultimaChamada().consultantId).toBe("cons-2");
    expect(screen.getByTestId("painel-filtro-consultor")).toHaveTextContent("Davi (D02)");
  });

  it("quem não é super-admin não tem filtro de consultor (nem na tabela, nem no painel)", () => {
    renderPage();
    expect(screen.queryByTestId("painel-filtro-consultor")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Consultor:")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Ver tabela/ }));
    expect(screen.queryByLabelText("Consultor:")).not.toBeInTheDocument();
  });
});
