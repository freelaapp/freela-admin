import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { VacancyItem } from "@/modules/admin/infrastructure/admin-api";
import { opsCom, presencaCom } from "@/modules/admin/application/vacancy-ops.test-fixtures";
import { abrirTabela } from "./abrir-tabela";

/**
 * Lote da reunião de 30/11 (R7; telas.md b.3): o sub-estado da presença aparece na coluna Status da
 * tabela, só quando a API manda o bloco operacional (`ops`). Sem ele, a coluna é a de hoje.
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


beforeEach(() => {
  state.vacancies = undefined;
  state.isSuperAdmin = false;
  state.chamadas = [];
});

describe("sub-estado da presença na tabela", () => {
  it("chave desligada (sem ops): a coluna Status fica como hoje", () => {
    state.vacancies = [vaga()];
    renderPage();
    abrirTabela();
    expect(screen.queryByTestId("presence-stage")).toBeNull();
  });

  it("com ops: o selo da API aparece na linha, com ícone", () => {
    state.vacancies = [
      vaga({
        ops: opsCom({
          presence: presencaCom("SHIFT_ENDED_AWAITING_CONTRACTOR", "Turno acabou · falta a empresa confirmar"),
        }),
      }),
    ];
    renderPage();
    abrirTabela();
    // A tabela desenha a linha e o cartão do celular: o selo vem nos dois.
    const selos = screen.getAllByTestId("presence-stage");
    expect(selos.length).toBeGreaterThan(0);
    for (const selo of selos) {
      expect(selo).toHaveTextContent("Turno acabou · falta a empresa confirmar");
      expect(selo).toHaveTextContent("⚠");
    }
  });

  it("falta confirmada aparece com o texto da API", () => {
    state.vacancies = [vaga({ ops: opsCom({ presence: presencaCom("NO_SHOW_CONFIRMED", "Falta confirmada") }) })];
    renderPage();
    abrirTabela();
    expect(screen.getAllByTestId("presence-stage")[0]).toHaveTextContent("Falta confirmada");
  });
});

// Lote de 01/12, item 1: a aba "Em andamento (N)" deixa de contar o turno acabado.
describe("aba 'Turno acabou · falta confirmar'", () => {
  const FIM = "2026-10-21T03:00:00.000Z";
  const emAndamento = (id: string, presence: VacancyItem["ops"] | undefined) =>
    vaga({ id, job: { id: `job-${id}`, status: "IN_PROGRESS" } as VacancyItem["job"], ...(presence ? { ops: presence } : {}) });

  it("chave desligada (sem ops): sem a aba nova, e 'Em andamento' conta como hoje", () => {
    state.vacancies = [emAndamento("vac-1", undefined), emAndamento("vac-2", undefined)];
    renderPage();
    abrirTabela();
    expect(screen.getByRole("button", { name: "Em andamento (2)" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Turno acabou · falta confirmar/ })).toBeNull();
  });

  it("com ops: o turno acabado sai de 'Em andamento' e vai para a aba nova, que filtra", () => {
    state.vacancies = [
      emAndamento(
        "vac-1",
        opsCom({
          presence: presencaCom("SHIFT_ENDED_AWAITING_CONTRACTOR", "Turno acabou · falta a empresa confirmar", {
            shiftEndedAt: FIM,
          }),
        }),
      ),
      emAndamento(
        "vac-2",
        opsCom({ presence: presencaCom("STARTED", "Iniciado pelo freelancer, 18h02", { startedBy: "PROVIDER" }) }),
      ),
    ];
    renderPage();
    abrirTabela();
    expect(screen.getByRole("button", { name: "Em andamento (1)" })).toBeInTheDocument();
    const aba = screen.getByRole("button", { name: "Turno acabou · falta confirmar (1)" });
    fireEvent.click(aba);
    // Só a vaga do turno acabado fica (linha + cartão do celular), com o selo da presença.
    const selos = screen.getAllByTestId("presence-stage");
    expect(selos.length).toBeGreaterThan(0);
    for (const selo of selos) expect(selo).toHaveTextContent("Turno acabou · falta a empresa confirmar");
    expect(screen.queryByText(/Iniciado pelo freelancer, 18h02/)).toBeNull();
  });
});

