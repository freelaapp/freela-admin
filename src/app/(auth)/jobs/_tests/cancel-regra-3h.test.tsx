import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { VacancyItem } from "@/modules/admin/infrastructure/admin-api";

// "Divulgação nos grupos" aparecia 2, 3… vezes no modal da vaga (03/11/2026). As três seções
// por vaga (divulgação, convite e reservas) tinham a MESMA chave (o id da vaga) na mesma
// lista: quando a lista do modal mudava de forma com ele aberto (freelancer escolhido, vaga
// fechou), o React perdia uma cópia de vista e ela ficava na tela, uma a mais a cada vez.

const state = vi.hoisted(() => ({
  vacancies: undefined as VacancyItem[] | undefined,
  permissions: ['JOBS', 'FINANCE'] as string[],
}));
const { mutation } = vi.hoisted(() => ({
  mutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({
    user: { name: "Suporte" },
    isSuperAdmin: false,
    hasPermission: (p: string) => state.permissions.includes(p),
  }),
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
  useAcceptCandidacy: mutation,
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
const cancelo = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  preview: { data: null as unknown, isLoading: false },
  retry: vi.fn(),
}));
vi.mock("@/modules/admin/application/use-cancellation", () => ({
  useCancellationPreview: () => cancelo.preview,
  useSettlementActions: () => ({
    retry: { mutateAsync: cancelo.retry },
    paidExternally: { mutateAsync: vi.fn() },
    adjust: { mutateAsync: vi.fn() },
  }),
}));
vi.mock("@/modules/admin/application/use-admin-cancel-vacancy", () => ({
  useAdminCancelVacancy: () => ({ mutateAsync: cancelo.mutateAsync, isPending: false }),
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


vi.mock("@/modules/admin/infrastructure/lots-api", () => ({
  getAdminLotByVacancy: vi.fn().mockRejectedValue(
    Object.assign(new Error("Not Found"), { isAxiosError: true, response: { status: 404, data: {} } }),
  ),
}));

import JobsPage from "../page";
import { abrirTabela } from "./abrir-tabela";

const EM_UMA_SEMANA = new Date(Date.now() + 7 * 24 * 3600_000).toISOString();
const vaga = (over: Partial<VacancyItem> = {}): VacancyItem =>
  ({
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
    status: "CLOSED",
    createdAt: "2026-10-10T12:00:00.000Z",
    contractorCompanyName: "Bar do Zé",
    providerId: "p-ana",
    providerName: "Ana Souza",
    providerPixKeys: [],
    candidacyCount: 1,
    paymentMethod: "PIX",
    ...over,
  }) as VacancyItem;

const preview = {
  tier: "SHORT_NOTICE",
  minNoticeHours: 3,
  startsAt: EM_UMA_SEMANA,
  freeUntil: EM_UMA_SEMANA,
  minutesToStart: 95,
  paid: true,
  method: "PIX",
  planCode: "FREE",
  freelancerReceivesInCents: 5000,
  refundToContractorInCents: 6485,
  appRetainsInCents: 1000,
  waivedInCents: null,
  chargedOnInvoiceInCents: null,
  breakdown: { paymentInCents: 12485, netInCents: 10000, feeInCents: 2000, paymentCostInCents: 185, insuranceInCents: 300 },
  ruleApplies: true,
  texts: { title: "Cancelamento em cima da hora", body: "x" },
};

let client: QueryClient;
function renderPage() {
  render(
    <QueryClientProvider client={client}>
      <JobsPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  client = new QueryClient();
  state.vacancies = [vaga()];
  state.permissions = ['JOBS', 'FINANCE'];
  cancelo.mutateAsync.mockReset();
  cancelo.mutateAsync.mockResolvedValue({ vacancyId: "vac-1", refundAmount: 6485, refundType: "PARTIAL_50", cancelledCandidacies: 1 });
  cancelo.preview = { data: null, isLoading: false };
});

function abrirCancelar() {
  renderPage();
  abrirTabela();
  fireEvent.click(screen.getAllByTitle("Ver")[0]);
  fireEvent.click(screen.getByRole("button", { name: "Cancelar Vaga" }));
}
const confirmar = () => screen.getByRole("button", { name: /Confirmar cancelamento/ });

describe("Cancelar vaga no Admin com a regra das 3 horas", () => {
  it("chave desligada (prévia 404 = null): o diálogo é o de hoje e o corpo não leva campo novo", async () => {
    abrirCancelar();
    expect(screen.getByText("Estorno ao contratante")).toBeInTheDocument();
    expect(screen.queryByTestId("cancellation-rule-picker")).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/Fraude detectada/), { target: { value: "vaga duplicada por erro" } });
    fireEvent.click(confirmar());
    await waitFor(() => expect(cancelo.mutateAsync).toHaveBeenCalledTimes(1));
    expect(cancelo.mutateAsync.mock.calls[0][0]).toEqual({
      vacancyId: "vac-1",
      reason: "vaga duplicada por erro",
      refundType: "FULL",
    });
  });

  it("chave ligada: a prévia aparece, vale a regra e manda RULE sem motivo extra", async () => {
    cancelo.preview = { data: preview, isLoading: false };
    abrirCancelar();
    expect(screen.getByTestId("cancellation-rule-picker")).toBeInTheDocument();
    expect(screen.queryByText("Estorno ao contratante")).not.toBeInTheDocument();
    expect(screen.getByTestId("rule-lines")).toHaveTextContent("O freelancer recebe R$ 50,00");
    fireEvent.change(screen.getByPlaceholderText(/Fraude detectada/), { target: { value: "a empresa pediu pelo telefone" } });
    fireEvent.click(confirmar());
    await waitFor(() => expect(cancelo.mutateAsync).toHaveBeenCalledTimes(1));
    expect(cancelo.mutateAsync.mock.calls[0][0]).toEqual({
      vacancyId: "vac-1",
      reason: "a empresa pediu pelo telefone",
      refundType: "RULE",
    });
  });

  it("chave ligada, outra opção: o motivo de não seguir a regra é obrigatório e vai como overrideReason", async () => {
    cancelo.preview = { data: preview, isLoading: false };
    abrirCancelar();
    fireEvent.change(screen.getByPlaceholderText(/Fraude detectada/), { target: { value: "a empresa pediu pelo telefone" } });
    fireEvent.click(screen.getByRole("button", { name: "Outra opção" }));
    fireEvent.click(screen.getByRole("button", { name: /^Nenhum/ }));
    expect(confirmar()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo de não seguir a regra"), { target: { value: "freelancer não compareceu" } });
    expect(confirmar()).toBeEnabled();
    fireEvent.click(confirmar());
    await waitFor(() => expect(cancelo.mutateAsync).toHaveBeenCalledTimes(1));
    expect(cancelo.mutateAsync.mock.calls[0][0]).toEqual({
      vacancyId: "vac-1",
      reason: "a empresa pediu pelo telefone",
      refundType: "NONE",
      overrideReason: "freelancer não compareceu",
    });
  });

  it("serviço já começado (ruleApplies=false): sem \"recomendado\", sem a regra, e qualquer valor pede motivo", async () => {
    cancelo.preview = {
      data: {
        ...preview,
        ruleApplies: false,
        texts: { title: "O serviço já começou", body: "A regra das 3 horas vale só antes do início. Escolha o valor e escreva o motivo." },
      },
      isLoading: false,
    };
    abrirCancelar();
    expect(screen.getByTestId("rule-not-applicable")).toHaveTextContent("O serviço já começou");
    expect(screen.queryByText(/recomendado/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("rule-lines")).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/Fraude detectada/), { target: { value: "serviço em andamento" } });
    expect(confirmar()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo de não seguir a regra"), { target: { value: "trabalhou 5 das 8 horas" } });
    fireEvent.click(confirmar());
    await waitFor(() => expect(cancelo.mutateAsync).toHaveBeenCalledTimes(1));
    expect(cancelo.mutateAsync.mock.calls[0][0]).toEqual({
      vacancyId: "vac-1",
      reason: "serviço em andamento",
      refundType: "PARTIAL_50",
      overrideReason: "trabalhou 5 das 8 horas",
    });
  });

  it("enquanto a prévia carrega, não deixa confirmar (não manda Integral por engano)", () => {
    cancelo.preview = { data: null, isLoading: true };
    abrirCancelar();
    expect(screen.getByTestId("cancel-preview-loading")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/Fraude detectada/), { target: { value: "vaga duplicada por erro" } });
    expect(confirmar()).toBeDisabled();
  });
});

describe("Painel do acerto no detalhe da vaga cancelada", () => {
  const acerto = {
    id: "orig1",
    tier: "SHORT_NOTICE",
    initiatorKind: "CONTRACTOR",
    cancelledAt: "2026-11-28T16:30:00.000Z",
    noticeMinutes: 90,
    minNoticeHoursApplied: 3,
    amounts: { paymentInCents: 12485, netInCents: 10000, feeInCents: 2000, paymentCostInCents: 185, insuranceInCents: 300, freelancerInCents: 5000, appRetainedInCents: 1000, refundInCents: 6485, costsRetainedInCents: 0, platformTopUpInCents: 0, refundReturnedInCents: 6485 },
    calc: "conta do dia",
    compensationIsRemuneration: true,
    refundState: "DONE",
    payoutState: "FAILED",
    payoutFailureReason: "saldo insuficiente",
    payoutAttempts: 2,
    adjustments: [],
    freelancerTotalInCents: 5000,
    actions: { retry: true, paidExternally: true, adjust: true },
  };

  it("vaga cancelada com acerto: mostra o painel e 'pagar de novo' chama a ação", async () => {
    state.vacancies = [vaga({ status: "CANCELLED_BY_CONTRACTOR", cancellationSettlement: acerto })];
    renderPage();
    abrirTabela();
    fireEvent.click(screen.getAllByTitle("Ver")[0]);
    expect(screen.getByTestId("settlement-panel")).toBeInTheDocument();
    expect(screen.getByTestId("payout-state")).toHaveTextContent("O Pix falhou");
    fireEvent.click(screen.getByRole("button", { name: "Pagar de novo" }));
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "saldo reposto na Woovi" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Pagar de novo" }).pop()!);
    await waitFor(() => expect(cancelo.retry).toHaveBeenCalledWith({ id: "orig1", reason: "saldo reposto na Woovi" }));
  });

  it("sem a área Financeiro: o painel aparece, sem os botões que mexem em dinheiro", () => {
    state.permissions = ["JOBS"];
    state.vacancies = [vaga({ status: "CANCELLED_BY_CONTRACTOR", cancellationSettlement: acerto })];
    renderPage();
    abrirTabela();
    fireEvent.click(screen.getAllByTitle("Ver")[0]);
    expect(screen.getByTestId("settlement-panel")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pagar de novo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pago por fora" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ajustar" })).not.toBeInTheDocument();
    expect(screen.getByTestId("settlement-needs-finance")).toHaveTextContent("área Financeiro");
  });

  it("sem o campo (chave desligada) ou malformado: nenhum painel", () => {
    state.vacancies = [vaga({ status: "CANCELLED_BY_CONTRACTOR" })];
    renderPage();
    abrirTabela();
    fireEvent.click(screen.getAllByTitle("Ver")[0]);
    expect(screen.queryByTestId("settlement-panel")).not.toBeInTheDocument();
  });
});
