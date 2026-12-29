import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { VacancyItem } from "@/modules/admin/infrastructure/admin-api";

// "Divulgação nos grupos" aparecia 2, 3… vezes no modal da vaga (03/11/2026). As três seções
// por vaga (divulgação, convite e reservas) tinham a MESMA chave (o id da vaga) na mesma
// lista: quando a lista do modal mudava de forma com ele aberto (freelancer escolhido, vaga
// fechou), o React perdia uma cópia de vista e ela ficava na tela, uma a mais a cada vez.

const state = vi.hoisted(() => ({ vacancies: undefined as VacancyItem[] | undefined }));
const aceite = vi.hoisted(() => ({ mutateAsync: vi.fn() }));
const { mutation } = vi.hoisted(() => ({
  mutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ user: { name: "Suporte" }, isSuperAdmin: false }),
}));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/admin/application/use-admin-vacancies", () => ({
  useAdminVacancies: () => ({ data: state.vacancies, isLoading: false, isError: false, isFetching: false }),
}));
vi.mock("@/modules/admin/application/use-contractor-contacts", () => ({
  useContractorContacts: () => ({ contactOf: () => undefined }),
}));
vi.mock("@/modules/admin/application/use-admin-consultants", () => ({ useAdminConsultants: () => ({ data: [] }) }));
vi.mock("@/modules/admin/application/use-issue-reports", () => ({ useOpenIssueReports: () => ({ data: [] }) }));
vi.mock("@/modules/admin/application/use-vacancy-candidacies", () => ({
  useConfirmCandidacy: mutation,
  useReinstateCandidacy: mutation,
  useAcceptCandidacy: () => ({ mutateAsync: aceite.mutateAsync, isPending: false }),
  useRestoreCandidacy: mutation,
  useConfirmPrestartByPhone: mutation,
  useVacancyCandidacies: () => ({ data: [], isLoading: false }),
}));
// O modo "Escolher titular e suplentes" lê os suplentes da vaga aberta no modal; aqui não vai à rede.
vi.mock("@/modules/admin/application/use-vacancy-reserves", () => ({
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

// As três seções por vaga viram marcadores: o que se conta é quantas vezes cada uma aparece.
vi.mock("../_components/vacancy-group-broadcasts-section", () => ({
  VacancyGroupBroadcastsSection: () => <section data-testid="secao-divulgacao" />,
}));
vi.mock("@/components/admin/vacancy/compatible-invite-section", () => ({
  CompatibleInviteSection: () => <section data-testid="secao-convite" />,
}));
vi.mock("@/components/admin/vacancy/vacancy-reserves-section", () => ({
  VacancyReservesSection: () => <section data-testid="secao-reservas" />,
}));
// Fluxo v2, fatia E: a rodada de seleção é a 4ª seção por vaga (chave `selecao-`).
vi.mock("@/components/admin/vacancy/vacancy-selection-round-section", () => ({
  VacancySelectionRoundSection: () => <section data-testid="secao-selecao" />,
}));

// O resto do modal, com dados próprios, fica fora deste teste.
const listaProps = vi.hoisted(() => ({ last: undefined as Record<string, unknown> | undefined }));
vi.mock("@/components/admin/vacancy/vacancy-candidacy-list", () => ({
  VacancyCandidacyList: (props: Record<string, unknown>) => {
    listaProps.last = props;
    return <section data-testid="lista-candidatos" />;
  },
}));
vi.mock("@/components/admin/vacancy/vacancy-feedbacks-section", () => ({ VacancyFeedbacksSection: () => null }));
vi.mock("@/components/admin/vacancy/vacancy-price-history-section", () => ({ VacancyPriceHistorySection: () => null }));
vi.mock("@/components/admin/vacancy/issue-report-queue", () => ({ IssueReportQueue: () => null }));
vi.mock("@/components/admin/vacancy/issue-report-resolution", () => ({ IssueReportResolution: () => null }));
vi.mock("../_components/vacancy-board", () => ({ VacancyBoard: () => null }));
vi.mock("../_components/support-auto-settings-dialog", () => ({ SupportAutoSettingsDialog: () => null }));
vi.mock("../_components/vacancy-dispatch-cell", () => ({ VacancyDispatchCell: () => null }));
vi.mock("../_components/vacancy-documents-cell", () => ({ VacancyDocumentsCell: () => null }));
vi.mock("../_components/group-dispatch-badge", () => ({ GroupDispatchBadge: () => null }));
vi.mock("../_components/vacancy-roadmap", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  VacancyRoadmap: () => null,
}));


// O diálogo de quem da empresa autorizou é testado à parte; aqui entra como um marcador que confirma.
const AUTORIZACAO = {
  authorizer: { kind: "OTHER", name: "Dona Maria" },
  channel: "PHONE",
  authorizedAt: "2026-11-29T12:00:00.000Z",
};
vi.mock("@/app/(auth)/fila-do-suporte/_components/support-authorization-dialog", () => ({
  SupportAuthorizationDialog: (p: {
    vacancyId: string;
    title: string;
    confirmLabel: string;
    done: string;
    onConfirm: (a: unknown) => Promise<void>;
    onClose: () => void;
  }) => (
    <div role="dialog" aria-label="Quem da empresa autorizou" data-vacancy={p.vacancyId}>
      <h2>{p.title}</h2>
      <button onClick={() => p.onConfirm(AUTORIZACAO).then(p.onClose)}>{p.confirmLabel}</button>
      <button onClick={p.onClose}>Voltar</button>
    </div>
  ),
}));
vi.mock("@/modules/admin/infrastructure/lots-api", () => ({
  getAdminLotByVacancy: vi.fn().mockRejectedValue(
    Object.assign(new Error("Not Found"), { isAxiosError: true, response: { status: 404, data: {} } }),
  ),
}));

import { AxiosError, AxiosHeaders } from "axios";
import { act } from "@testing-library/react";
import JobsPage from "../page";
import { abrirTabela } from "./abrir-tabela";

const EM_UMA_SEMANA = new Date(Date.now() + 7 * 24 * 3600_000).toISOString();
const vaga = {
  id: "vac-1",
  contractorId: "c1",
  title: "Garçom",
  description: null,
  serviceType: "Garçom",
  date: EM_UMA_SEMANA,
  startTime: EM_UMA_SEMANA,
  endTime: EM_UMA_SEMANA,
  payment: 15000,
  address: "Juiz de Fora",
  cityId: null,
  status: "OPEN",
  createdAt: "2026-10-10T12:00:00.000Z",
  contractorCompanyName: "Bar do Zé",
  providerId: null,
  providerName: null,
  providerPixKeys: [],
  candidacyCount: 2,
} as unknown as VacancyItem;

function erro422(code: string) {
  return new AxiosError("x", "ERR", undefined, undefined, {
    status: 422,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message: "A empresa precisa autorizar." } },
  });
}

let client: QueryClient;
beforeEach(() => {
  client = new QueryClient();
  state.vacancies = [vaga];
  aceite.mutateAsync.mockReset();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

async function abrirEColocar() {
  render(
    <QueryClientProvider client={client}>
      <JobsPage />
    </QueryClientProvider>,
  );
  abrirTabela();
  fireEvent.click(screen.getAllByTitle("Ver")[0]);
  await waitFor(() => expect(listaProps.last?.onAccept).toBeTruthy());
  await act(async () => {
    await (listaProps.last!.onAccept as (id: string, nome: string) => Promise<void>)("cand-1", "Ana Souza");
  });
}

describe("K9: Colocar na vaga pede quem da empresa autorizou", () => {
  it("chave da F2 desligada: aceita direto, sem diálogo e sem corpo novo", async () => {
    aceite.mutateAsync.mockResolvedValue({});
    await abrirEColocar();
    expect(aceite.mutateAsync).toHaveBeenCalledTimes(1);
    expect(aceite.mutateAsync).toHaveBeenCalledWith("cand-1");
    expect(screen.queryByRole("dialog", { name: "Quem da empresa autorizou" })).not.toBeInTheDocument();
  });

  it("422 SUPPORT_AUTHORIZATION_REQUIRED abre o diálogo e o reenvio leva a autorização", async () => {
    aceite.mutateAsync.mockRejectedValueOnce(erro422("SUPPORT_AUTHORIZATION_REQUIRED")).mockResolvedValueOnce({});
    await abrirEColocar();
    const dialogo = await screen.findByRole("dialog", { name: "Quem da empresa autorizou" });
    expect(dialogo).toHaveTextContent("Aprovar Ana Souza em nome da empresa?");
    expect(dialogo).toHaveAttribute("data-vacancy", "vac-1");
    expect(aceite.mutateAsync).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Colocar na vaga" }));
    await waitFor(() => expect(aceite.mutateAsync).toHaveBeenCalledTimes(2));
    expect(aceite.mutateAsync).toHaveBeenLastCalledWith({ candidacyId: "cand-1", authorization: AUTORIZACAO });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Quem da empresa autorizou" })).not.toBeInTheDocument(),
    );
  });

  it("outro 422 (ex.: vaga cheia) não abre o diálogo", async () => {
    aceite.mutateAsync.mockRejectedValueOnce(erro422("VACANCY_FULL"));
    await abrirEColocar();
    expect(screen.queryByRole("dialog", { name: "Quem da empresa autorizou" })).not.toBeInTheDocument();
  });

  it("Voltar no diálogo não aceita ninguém", async () => {
    aceite.mutateAsync.mockRejectedValueOnce(erro422("SUPPORT_AUTHORIZATION_REQUIRED"));
    await abrirEColocar();
    await screen.findByRole("dialog", { name: "Quem da empresa autorizou" });
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(aceite.mutateAsync).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "Quem da empresa autorizou" })).not.toBeInTheDocument();
  });
});
