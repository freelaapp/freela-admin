import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { VacancyItem } from "@/modules/admin/infrastructure/admin-api";

/** Filtro pela data do serviço: Ontem, Hoje, Amanhã e um dia qualquer, no painel e na tabela. */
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
  VacancyBoard: ({ vacancies, diaEscolhido }: { vacancies: { id: string }[]; diaEscolhido: string | null }) => (
    <div data-testid="quadro">
      {vacancies.map((v) => v.id).join(",")} | {diaEscolhido ?? "sem dia"}
    </div>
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
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T15:00:00.000Z") });
  const doDia = (id: string, dia: string) =>
    vaga({ id, date: `${dia}T00:00:00.000Z`, startTime: `${dia}T21:00:00.000Z`, endTime: `${dia}T23:00:00.000Z` });
  state.vacancies = [doDia("v22", "2026-12-22"), doDia("v23", "2026-12-23"), doDia("v24", "2026-12-24")];
  state.isSuperAdmin = false;
  state.chamadas = [];
});
afterEach(() => vi.useRealTimers());

const quadro = () => screen.getByTestId("quadro").textContent;
const clicar = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("Vagas Empresa: filtro pela data do serviço", () => {
  it("abre sem filtro e os três atalhos recortam o painel", () => {
    renderPage();
    expect(quadro()).toBe("v22,v23,v24 | sem dia");
    expect(screen.getByRole("button", { name: "De hoje em diante" })).toHaveAttribute("aria-pressed", "true");
    clicar("Ontem");
    expect(quadro()).toBe("v22 | 2026-12-22");
    clicar("Hoje");
    expect(quadro()).toBe("v23 | 2026-12-23");
    clicar("Amanhã");
    expect(quadro()).toBe("v24 | 2026-12-24");
    expect(screen.getByLabelText("Data do serviço:")).toHaveValue("2026-12-24");
    expect(screen.getByText("1 vaga em 24/12/2026")).toBeInTheDocument();
    clicar("De hoje em diante");
    expect(quadro()).toBe("v22,v23,v24 | sem dia");
  });

  it("o dia escolhido no campo vale também na tabela", () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Data do serviço:"), { target: { value: "2026-12-22" } });
    expect(quadro()).toBe("v22 | 2026-12-22");
    fireEvent.click(screen.getByRole("button", { name: /Ver tabela/ }));
    expect(screen.getByRole("button", { name: "Todas (1)" })).toBeInTheDocument();
    clicar("Todo o período");
    expect(screen.getByRole("button", { name: "Todas (3)" })).toBeInTheDocument();
  });
});
