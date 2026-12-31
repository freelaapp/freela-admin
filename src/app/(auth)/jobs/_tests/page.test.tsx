import "@testing-library/jest-dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { VacancyItem } from "@/modules/admin/infrastructure/admin-api";
import { formatCents } from "@/lib/money";
import { opsCom, presencaCom } from "@/modules/admin/application/vacancy-ops.test-fixtures";

const state = vi.hoisted(() => ({
  /** O que a busca avulsa acha (a vaga que não está na lista carregada). */
  avulsa: null as VacancyItem | null,
  vacancies: undefined as VacancyItem[] | undefined,
  isSuperAdmin: false,
  roles: [] as { slug: string; name: string; aliases?: string[] }[],
  contactIds: [] as (string | undefined)[],
  contact: undefined as { contactPhone: string; contactEmail: string | null; contactName: string | null } | undefined,
  contactError: false,
  contactLoading: false,
  retryContacts: vi.fn(),
  outreachFalhou: false,
  retryOutreach: vi.fn(),
  boardRows: [] as { cargo?: string; contratanteTelefone?: string | null; contratanteTelefoneEstado?: string | null }[],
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
  useAdminVacancies: () => ({ data: state.vacancies, isLoading: false, isError: false, isFetching: false }),
}));
vi.mock("@/modules/admin/application/use-admin-vacancy-by-id", () => ({
  useAdminVacancyById: (id: string | null) => ({ data: id ? state.avulsa : undefined, isFetched: !!id, isError: false }),
  useFindAdminVacancy: () => async () => state.avulsa,
}));
vi.mock("@/modules/admin/application/use-contractor-contacts", () => ({
  useContractorContacts: (ids: (string | undefined)[]) => {
    state.contactIds = ids;
    return {
      contactOf: (id: string) => (id === "c1" ? state.contact : undefined),
      isError: state.contactError,
      isLoading: state.contactLoading,
      retry: state.retryContacts,
    };
  },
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
vi.mock("@/modules/admin/application/use-vacancy-reserves", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useVacancyReserves: () => ({ data: undefined }),
}));
vi.mock("@/modules/admin/application/use-admin-catalog", () => ({ useCatalogRoles: () => ({ data: state.roles }) }));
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
  useVacancyOutreach: () => ({
    enviados: new Map(),
    registros: new Map(),
    falhou: state.outreachFalhou,
    refetch: state.retryOutreach,
  }),
  useSendVacancyStageMessage: mutation,
  useResendVacancyGroupMessage: mutation,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

// Partes da tela com dados próprios: fora do escopo deste teste.
vi.mock("@/components/admin/vacancy/vacancy-candidacy-list", () => ({ VacancyCandidacyList: () => null }));
vi.mock("@/components/admin/vacancy/compatible-invite-section", () => ({ CompatibleInviteSection: () => null }));
// Fluxo v2, fatia E: a rodada de seleção tem teste próprio (vacancy-selection-round-section.test).
vi.mock("@/components/admin/vacancy/vacancy-selection-round-section", () => ({
  VacancySelectionRoundSection: () => null,
}));
vi.mock("@/components/admin/vacancy/vacancy-feedbacks-section", () => ({ VacancyFeedbacksSection: () => null }));
vi.mock("@/components/admin/vacancy/vacancy-price-history-section", () => ({ VacancyPriceHistorySection: () => null }));
vi.mock("@/components/admin/vacancy/issue-report-queue", () => ({ IssueReportQueue: () => null }));
vi.mock("@/components/admin/vacancy/issue-report-resolution", () => ({ IssueReportResolution: () => null }));
vi.mock("../_components/vacancy-board", () => ({
  VacancyBoard: ({ vacancies }: { vacancies: typeof state.boardRows }) => {
    state.boardRows = vacancies;
    return null;
  },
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

// Vagas em lote, fatia 1 (A1): a API de antes não tem a rota (404), e o modal fica como era.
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
import { abrirTabela } from "./abrir-tabela";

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
  providerPixKeys: [{ keyType: "CPF", keyValue: "111.111.111-11", isDefault: true }],
  candidacyCount: 2,
  ...over,
});

let client: QueryClient;
function ui() {
  return (
    <QueryClientProvider client={client}>
      <JobsPage />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  client = new QueryClient();
  state.vacancies = [vaga()];
  state.avulsa = null;
  state.isSuperAdmin = false;
  state.contact = undefined;
  state.contactError = false;
  state.contactLoading = false;
  state.retryContacts.mockReset();
  state.outreachFalhou = false;
  state.retryOutreach.mockReset();
});

describe("Vagas Empresa — leitura dos avisos que falhou", () => {
  it("diz que não conseguiu ler e deixa tentar de novo", () => {
    state.outreachFalhou = true;
    render(ui());
    expect(screen.getByText(/Não conseguimos ler os avisos destas vagas/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(state.retryOutreach).toHaveBeenCalled();
  });

  it("sem falha, não há aviso", () => {
    render(ui());
    expect(screen.queryByText(/Não conseguimos ler os avisos/)).not.toBeInTheDocument();
  });
});

describe("Vagas Empresa — modal 'Detalhes da vaga'", () => {
  it("acompanha a lista: desvincular A e colocar B passa a mostrar B e a chave Pix de B", () => {
    const { rerender } = render(ui());
    abrirTabela();
    fireEvent.click(screen.getAllByTitle("Ver")[0]);

    expect(screen.getByText("Detalhes da Vaga")).toBeInTheDocument();
    expect(within(screen.getByTestId("resumo-vaga")).getByText("Ana Souza")).toBeInTheDocument();
    expect(screen.getByText("111.111.111-11")).toBeInTheDocument();

    // A lista recarrega depois da troca (as mutations invalidam ["admin","vacancies"]).
    state.vacancies = [
      vaga({
        providerId: "p-bruno",
        providerName: "Bruno Lima",
        providerPixKeys: [{ keyType: "EMAIL", keyValue: "bruno@pix.com", isDefault: true }],
      }),
    ];
    rerender(ui());

    expect(screen.getByText("Detalhes da Vaga")).toBeInTheDocument();
    expect(within(screen.getByTestId("resumo-vaga")).getByText("Bruno Lima")).toBeInTheDocument();
    expect(screen.getByText("bruno@pix.com")).toBeInTheDocument();
    expect(screen.queryByText("Ana Souza")).not.toBeInTheDocument();
    expect(screen.queryByText("111.111.111-11")).not.toBeInTheDocument();
  });

  it("o contato vem só das empresas das vagas da tela e aparece nos detalhes", () => {
    state.contact = { contactPhone: "11987654321", contactEmail: "bar@exemplo.com", contactName: "Zé" };
    render(ui());
    abrirTabela();
    fireEvent.click(screen.getAllByTitle("Ver")[0]);
    expect(state.contactIds.filter(Boolean)).toContain("c1");
    expect(screen.getAllByRole("link", { name: /bar@exemplo.com/ })[0]).toHaveAttribute("href", "mailto:bar@exemplo.com");
  });

  it("a função aparece pelo nome do catálogo, no painel e nos detalhes, e não pelo código", () => {
    state.roles = [{ slug: "garcom", name: "Garçom/Garçonete" }];
    state.vacancies = [vaga({ serviceType: "garcom" })];
    render(ui());
    expect(state.boardRows[0]).toMatchObject({ cargo: "Garçom/Garçonete" });
    abrirTabela();
    fireEvent.click(screen.getAllByTitle("Ver")[0]);
    const resumo = screen.getByTestId("resumo-vaga");
    expect(resumo).toHaveTextContent("Garçom/Garçonete");
    expect(resumo).not.toHaveTextContent("garcom");
    state.roles = [];
  });

  it("o contato falhou: não passa por 'sem telefone', e dá para tentar de novo", () => {
    state.contactError = true;
    render(ui());
    // Painel de vagas: a linha leva o motivo, e o telefone continua vazio (não vira link).
    expect(state.boardRows[0]).toMatchObject({ contratanteTelefone: null, contratanteTelefoneEstado: "indisponivel" });
    expect(screen.getByRole("status")).toHaveTextContent("Não conseguimos buscar o telefone de algumas empresas.");
    fireEvent.click(within(screen.getByRole("status")).getByRole("button", { name: "Tentar de novo" }));
    expect(state.retryContacts).toHaveBeenCalledTimes(1);

    abrirTabela();
    fireEvent.click(screen.getAllByTitle("Ver")[0]);
    const aviso = screen.getByTestId("telefone-do-contratante");
    expect(aviso).toHaveTextContent("Não conseguimos buscar o telefone desta empresa.");
    fireEvent.click(within(aviso).getByRole("button", { name: "Tentar de novo" }));
    expect(state.retryContacts).toHaveBeenCalledTimes(2);
  });

  it("o contato ainda está vindo: diz que está buscando", () => {
    state.contactLoading = true;
    render(ui());
    expect(state.boardRows[0].contratanteTelefoneEstado).toBe("buscando");
    abrirTabela();
    fireEvent.click(screen.getAllByTitle("Ver")[0]);
    expect(screen.getByTestId("telefone-do-contratante")).toHaveTextContent("Buscando o telefone da empresa…");
  });

  it("o contato desta empresa veio (outra parte falhou): nenhum aviso nos detalhes", () => {
    state.contactError = true;
    state.contact = { contactPhone: "11987654321", contactEmail: null, contactName: "Zé" };
    render(ui());
    expect(state.boardRows[0].contratanteTelefoneEstado).toBeNull();
    abrirTabela();
    fireEvent.click(screen.getAllByTitle("Ver")[0]);
    expect(screen.queryByTestId("telefone-do-contratante")).not.toBeInTheDocument();
  });

  it("não tem mais o botão \"Reiniciar\" (a API responde 422 VACANCY_RESTART_DISABLED desde 05/11)", () => {
    render(ui());
    abrirTabela();
    fireEvent.click(screen.getAllByTitle("Ver")[0]);
    expect(screen.getByText("Detalhes da Vaga")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cancelar Vaga/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reiniciar/ })).not.toBeInTheDocument();
  });

  it("a vaga saiu do período da lista, mas existe: o modal segue aberto, com a situação de agora", () => {
    const { rerender } = render(ui());
    abrirTabela();
    fireEvent.click(screen.getAllByTitle("Ver")[0]);

    state.vacancies = [vaga({ id: "outra", contractorCompanyName: "Outro Bar" })];
    state.avulsa = vaga({ providerId: "p-bruno", providerName: "Bruno Lima" });
    rerender(ui());
    expect(screen.getByText("Detalhes da Vaga")).toBeInTheDocument();
    expect(within(screen.getByTestId("resumo-vaga")).getByText("Bruno Lima")).toBeInTheDocument();
  });

  it("fecha quando a vaga não existe mais, e não reabre sozinho quando ela volta", () => {
    const { rerender } = render(ui());
    abrirTabela();
    fireEvent.click(screen.getAllByTitle("Ver")[0]);
    expect(screen.getByText("Detalhes da Vaga")).toBeInTheDocument();

    state.vacancies = [vaga({ id: "outra", contractorCompanyName: "Outro Bar" })];
    rerender(ui());
    expect(screen.queryByText("Detalhes da Vaga")).not.toBeInTheDocument();

    state.vacancies = [vaga()];
    rerender(ui());
    expect(screen.queryByText("Detalhes da Vaga")).not.toBeInTheDocument();
  });
});

describe("Vagas Empresa — detalhes: 'pagou' × 'vai pagar' e vaga extra (AD-0b)", () => {
  // Coco Bambu Osasco (22/10): vaga Aberta, sem pagamento, R$ 100,00 ao freelancer,
  // aparecia como "Contratante pagou à plataforma R$ 141,06", com a vaga extra de
  // R$ 10,00 escondida na "Taxa de serviço" (36,21 = 26,21 + 10,00).
  const cocoBambu = (over: Partial<VacancyItem> = {}) =>
    vaga({
      status: "OPEN",
      providerId: null,
      providerName: null,
      providerPixKeys: [],
      payment: 14106,
      fixedFeeInCents: 185,
      repasseLiquidoInCents: 10000,
      providerTakeInCents: 10000,
      taxaServicoInCents: 3621,
      platformMarginInCents: 3621,
      seguroInCents: 300,
      inssInCents: 1100,
      subscriptionDiscountInCents: 0,
      extraJobFeeInCents: 1000,
      paymentStatus: "NONE",
      paymentMethod: null,
      ...over,
    });

  function abrirDetalhes() {
    render(ui());
    abrirTabela();
    fireEvent.click(screen.getAllByTitle("Ver")[0]);
    return screen.getByRole("dialog");
  }

  function linha(dialog: HTMLElement, rotulo: string) {
    return within(dialog).getByText(rotulo).closest("div") as HTMLElement;
  }

  it('vaga aberta sem pagamento diz "vai pagar"', () => {
    state.vacancies = [cocoBambu()];
    const dialog = abrirDetalhes();

    expect(within(dialog).getByText("Contratante vai pagar (quando escolher o freelancer)")).toBeInTheDocument();
    expect(within(dialog).queryByText("Contratante pagou à plataforma")).not.toBeInTheDocument();
  });

  it('Pix gerado e não pago (PENDING) também diz "vai pagar"', () => {
    state.vacancies = [cocoBambu({ paymentStatus: "PENDING", paymentMethod: "PIX" })];
    const dialog = abrirDetalhes();

    expect(within(dialog).getByText("Contratante vai pagar (quando escolher o freelancer)")).toBeInTheDocument();
    expect(within(dialog).queryByText("Contratante pagou à plataforma")).not.toBeInTheDocument();
  });

  it('só diz "pagou" com o pagamento concluído', () => {
    state.vacancies = [cocoBambu({ status: "CLOSED", paymentStatus: "PAID", paymentMethod: "PIX" })];
    const dialog = abrirDetalhes();

    expect(within(dialog).getByText("Contratante pagou à plataforma")).toBeInTheDocument();
  });

  // A API manda PAID tanto na falta estornada quanto na falta sem estorno (o repasse já era devido):
  // o texto tem de ser verdadeiro nas duas.
  describe("falta confirmada", () => {
    const PAGOU_COM_FALTA = "Contratante pagou à plataforma (estorno, se houve, no Financeiro)";
    const paga = (ops?: VacancyItem["ops"]) =>
      cocoBambu({
        status: "CLOSED",
        paymentStatus: "PAID",
        paymentMethod: "PIX",
        job: { id: "job-1", status: "COMPLETED" },
        ...(ops === undefined ? {} : { ops }),
      });
    const falta = presencaCom("NO_SHOW_CONFIRMED", "Falta confirmada");

    it.each([
      ["sem pagamento ao freelancer", opsCom({ presence: falta })],
      ["com o pagamento ao freelancer já devido", opsCom({ presence: falta, payout: { status: "COMPLETED" } })],
    ])("%s: manda ver o estorno no Financeiro, no resumo e nos detalhes", (_nome, ops) => {
      state.vacancies = [paga(ops)];
      const dialog = abrirDetalhes();

      expect(within(dialog).getByTestId("resumo-vaga")).toHaveTextContent(
        `${PAGOU_COM_FALTA}: ${formatCents(14106)}`.replace(/\s/g, " "),
      );
      expect(within(dialog).getByText(PAGOU_COM_FALTA)).toBeInTheDocument();
      expect(within(dialog).queryByText("Contratante pagou à plataforma")).not.toBeInTheDocument();
    });

    it.each([
      ["sem o bloco", undefined],
      ["bloco nulo", null],
      ["presença nula", opsCom()],
      ["compareceu", opsCom({ presence: presencaCom("ATTENDED", "Concluída · compareceu") })],
    ])("%s: o texto de sempre", (_nome, ops) => {
      state.vacancies = [paga(ops)];
      const dialog = abrirDetalhes();

      expect(within(dialog).getByText("Contratante pagou à plataforma")).toBeInTheDocument();
      expect(within(dialog).queryByText(PAGOU_COM_FALTA)).not.toBeInTheDocument();
    });
  });

  // Cartão ddc518f7: com `paymentRefunded` a API diz que o pagamento voltou.
  describe("pagamento estornado e falta confirmada", () => {
    const falta = () => opsCom({ presence: presencaCom("NO_SHOW_CONFIRMED", "Falta confirmada") });
    const semServico = (over: Partial<VacancyItem>) =>
      cocoBambu({
        status: "CLOSED",
        paymentStatus: "PAID",
        job: { id: "job-1", status: "COMPLETED" },
        ...over,
      });

    it('faturada estornada: "Saiu da fatura", nunca "Entra na fatura" nem "devolvido"', () => {
      state.vacancies = [semServico({ paymentMethod: "INVOICE", paymentRefunded: true, ops: falta() })];
      const dialog = abrirDetalhes();

      expect(within(dialog).getByText("Saiu da fatura da empresa")).toBeInTheDocument();
      expect(dialog).not.toHaveTextContent("Entra na fatura");
      expect(dialog).not.toHaveTextContent(/devolvid/i);
      expect(dialog).toHaveTextContent("Falta confirmada: a vaga está encerrada e saiu da fatura da empresa.");
    });

    it.each(["PIX", "WALLET"])("%s estornada: o valor voltou", (paymentMethod) => {
      state.vacancies = [semServico({ paymentMethod, paymentRefunded: true, ops: falta() })];
      const dialog = abrirDetalhes();

      expect(within(dialog).getByText("Contratante pagou à plataforma e o valor voltou")).toBeInTheDocument();
      expect(dialog).toHaveTextContent("Falta confirmada: a vaga está encerrada e o valor voltou à empresa.");
    });

    it("faturada com falta e API sem o campo: um texto que serve aos dois casos", () => {
      state.vacancies = [semServico({ paymentMethod: "INVOICE", ops: falta() })];
      const dialog = abrirDetalhes();

      expect(within(dialog).getByText("Fatura da empresa (se houve estorno, saiu dela)")).toBeInTheDocument();
      expect(dialog).not.toHaveTextContent("Entra na fatura");
    });

    it("faturada com falta e sem estorno (a API diz): segue entrando na fatura", () => {
      state.vacancies = [semServico({ paymentMethod: "INVOICE", paymentRefunded: false, ops: falta() })];
      expect(within(abrirDetalhes()).getByText("Entra na fatura da empresa")).toBeInTheDocument();
    });

    // O cancelamento com metade devolvida também vem `paymentRefunded`: não dá para dizer que voltou tudo.
    it("cancelada com estorno (pode ser metade): não afirma que o valor voltou", () => {
      state.vacancies = [semServico({ status: "CANCELLED", paymentMethod: "PIX", paymentRefunded: true })];
      const dialog = abrirDetalhes();

      expect(
        within(dialog).getAllByText("Contratante pagou à plataforma (houve estorno, veja o Financeiro)").length,
      ).toBeGreaterThan(0);
      expect(dialog).not.toHaveTextContent("o valor voltou");
    });

    it.each([
      ["vaga cancelada", { status: "CANCELLED" }],
      ["serviço cancelado", { job: { id: "job-1", status: "CANCELLED" } }],
    ])("faturada, %s com estorno (pode ser metade): não afirma que saiu da fatura", (_nome, over) => {
      state.vacancies = [semServico({ paymentMethod: "INVOICE", paymentRefunded: true, ...over })];
      const dialog = abrirDetalhes();

      expect(
        within(dialog).getAllByText("Fatura da empresa (houve estorno, veja o Financeiro)").length,
      ).toBeGreaterThan(0);
      expect(dialog).not.toHaveTextContent("Saiu da fatura");
    });

    it('a etiqueta "Preenchido" vira "Falta confirmada", na tabela e no detalhe', () => {
      state.vacancies = [semServico({ paymentMethod: "PIX", ops: falta() })];
      const dialog = abrirDetalhes();

      expect(dialog).not.toHaveTextContent("Preenchido");
      expect(screen.queryByText("Preenchido")).not.toBeInTheDocument();
      expect(within(dialog).getAllByText("Falta confirmada").length).toBeGreaterThan(0);
      expect(within(screen.getByTestId("data-table-desktop")).getAllByText("Falta confirmada").length).toBeGreaterThan(0);
    });
  });

  it('faturado: "Entra na fatura da empresa"', () => {
    state.vacancies = [cocoBambu({ status: "CLOSED", paymentStatus: "PAID", paymentMethod: "INVOICE" })];
    const dialog = abrirDetalhes();

    expect(within(dialog).getByText("Entra na fatura da empresa")).toBeInTheDocument();
    expect(within(dialog).queryByText("Contratante pagou à plataforma")).not.toBeInTheDocument();
  });

  it("API sem a situação do pagamento: não afirma que pagou nem que vai pagar", () => {
    state.vacancies = [cocoBambu({ paymentStatus: undefined })];
    const dialog = abrirDetalhes();

    expect(within(dialog).getByText("Contratante paga à plataforma")).toBeInTheDocument();
    expect(within(dialog).queryByText("Contratante pagou à plataforma")).not.toBeInTheDocument();
    expect(
      within(dialog).queryByText("Contratante vai pagar (quando escolher o freelancer)"),
    ).not.toBeInTheDocument();
  });

  it("mostra Vaga extra 10,00 em linha própria", () => {
    state.vacancies = [cocoBambu()];
    const dialog = abrirDetalhes();

    expect(linha(dialog, "Vaga extra do mês")).toHaveTextContent(formatCents(1000));
    // A "Taxa de serviço" passa a ser só a intermediação (36,21 − 10,00).
    expect(linha(dialog, "Taxa de serviço")).toHaveTextContent(formatCents(2621));
    expect(linha(dialog, "Taxa de serviço")).not.toHaveTextContent(formatCents(3621));
    // O total não muda, e o resíduo diz que leva a vaga extra.
    expect(within(dialog).getAllByText(formatCents(14106)).length).toBeGreaterThan(0);
    expect(linha(dialog, "Nosso resíduo (taxa + vaga extra + Pix)")).toHaveTextContent(
      formatCents(2621 + 1000 + 185),
    );
  });

  it("sem vaga extra: nenhuma linha de vaga extra", () => {
    state.vacancies = [cocoBambu({ extraJobFeeInCents: 0, payment: 13106, taxaServicoInCents: 2621 })];
    const dialog = abrirDetalhes();

    expect(within(dialog).queryByText("Vaga extra do mês")).not.toBeInTheDocument();
    expect(linha(dialog, "Taxa de serviço")).toHaveTextContent(formatCents(2621));
    expect(within(dialog).getByText("Nosso resíduo (taxa + Pix)")).toBeInTheDocument();
  });
});

describe("Vagas Empresa — detalhes: fórmula v2 (AD-V2)", () => {
  // Vaga NET: o freelancer recebe 100,00, Grátis a 10% → 100,00 + 10,00 + 1,85 + 3,00 = 114,85.
  const netVaga = (over: Partial<VacancyItem> = {}) =>
    vaga({
      status: "CLOSED",
      payment: 11485,
      fixedFeeInCents: 185,
      repasseLiquidoInCents: 10000,
      providerTakeInCents: 10000,
      taxaServicoInCents: 1000,
      platformMarginInCents: 1000,
      seguroInCents: 300,
      inssInCents: 1100,
      subscriptionDiscountInCents: 0,
      extraJobFeeInCents: 0,
      paymentStatus: "PAID",
      paymentMethod: "PIX",
      feeBasis: "NET",
      lockedPlanFeePercent: 10,
      ...over,
    });

  function abrirDetalhes() {
    render(ui());
    abrirTabela();
    fireEvent.click(screen.getAllByTitle("Ver")[0]);
    return screen.getByRole("dialog");
  }

  it('vaga NET: "Taxa de serviço (10% do valor do freelancer)" 10,00, sem "(plano: −…)"', () => {
    state.vacancies = [netVaga({ subscriptionDiscountInCents: 500 })];
    const dialog = abrirDetalhes();

    const fee = within(dialog).getByText("Taxa de serviço (10% do valor do freelancer)").closest("div") as HTMLElement;
    expect(fee).toHaveTextContent(formatCents(1000));
    expect(within(dialog).queryByText(/plano: −/)).not.toBeInTheDocument();
    expect(within(dialog).getAllByText(formatCents(11485)).length).toBeGreaterThan(0);
  });

  it('vaga GROSS com plano: o rótulo de hoje e o "(plano: −…)"', () => {
    state.vacancies = [netVaga({ feeBasis: "GROSS", lockedPlanFeePercent: 10, subscriptionDiscountInCents: 500 })];
    const dialog = abrirDetalhes();

    expect(within(dialog).queryByText("Taxa de serviço (10% do valor do freelancer)")).not.toBeInTheDocument();
    expect(within(dialog).getByText(/plano: −/)).toBeInTheDocument();
  });
});

describe("Vagas Empresa — 'Cancelar Vaga' no celular", () => {
  it("o diálogo rola por dentro (motivo, estorno e botões não somem)", () => {
    render(ui());
    abrirTabela();
    fireEvent.click(screen.getAllByTitle("Ver")[0]);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar Vaga" }));

    const titulo = screen.getByRole("heading", { name: "Cancelar Vaga" });
    expect(titulo.closest(".overflow-y-auto")).toHaveClass("max-h-[88vh]");
  });

  // 02/12: o suporte cancelou a vaga inteira querendo só tirar o freelancer. O caminho do
  // "Desvincular" só aparece com titular aceito (modo-operacional.test cobre esse caso).
  it("o diálogo avisa que cancela a VAGA INTEIRA; sem titular aceito, não aponta o 'Desvincular'", () => {
    render(ui());
    abrirTabela();
    fireEvent.click(screen.getAllByTitle("Ver")[0]);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar Vaga" }));

    const aviso = screen.getByTestId("cancelar-vaga-inteira-aviso");
    expect(aviso).toHaveTextContent("Isto cancela a VAGA INTEIRA.");
    // Os candidatos desta tela vêm vazios: não há "Desvincular da vaga" para apontar.
    expect(aviso).not.toHaveTextContent("Desvincular");
    // O estorno fica no texto de cima e nas opções ("Nenhum", 50%, fatura): o aviso não promete estorno.
    expect(aviso).not.toHaveTextContent("estorno");
  });
});

describe("Vagas Empresa — ordenação inicial", () => {
  const vagas = () => [
    vaga({ id: "v-out", contractorCompanyName: "Bar Outubro", date: "2026-10-20T00:00:00.000Z", candidacyCount: 1 }),
    vaga({ id: "v-nov", contractorCompanyName: "Bar Novembro", date: "2026-11-05T00:00:00.000Z", candidacyCount: 0 }),
    vaga({ id: "v-set", contractorCompanyName: "Bar Setembro", date: "2026-09-02T00:00:00.000Z", candidacyCount: 9 }),
  ];

  function empresasNaOrdem() {
    const tabela = screen.getByTestId("data-table-desktop");
    return within(tabela)
      .getAllByRole("row")
      .slice(1)
      .map((tr) => within(tr).getAllByRole("cell")[0].textContent);
  }

  it.each([
    ["admin", false],
    ["super-admin (com a coluna Consultor)", true],
  ])("%s: abre pela 'Data do serviço', mais recente primeiro", (_quem, superAdmin) => {
    state.isSuperAdmin = superAdmin;
    state.vacancies = vagas();
    render(ui());
    abrirTabela();

    expect(screen.getByRole("columnheader", { name: /Data do serviço/ })).toHaveAttribute("aria-sort", "descending");
    expect(screen.getByRole("columnheader", { name: /Candidatos/ })).not.toHaveAttribute("aria-sort");
    expect(empresasNaOrdem()).toEqual(["Bar Novembro", "Bar Outubro", "Bar Setembro"]);
  });
});

describe("Vagas Empresa — tabela: candidaturas que não estão mais pendentes", () => {
  it("vaga aberta sem pendente: 0 candidatos e quantos saíram", () => {
    state.vacancies = [vaga({ status: "OPEN", candidacyCount: 2, pendingCandidacyCount: 0, providerName: null })];
    render(ui());
    abrirTabela();

    const tabela = within(screen.getByTestId("data-table-desktop"));
    expect(tabela.getByText("2 desistiram ou foram recusados")).toBeInTheDocument();
    expect(tabela.queryByText("2")).not.toBeInTheDocument();
  });
});

describe("Vagas Empresa — lista: abrir a vaga pela linha", () => {
  it("clicar no nome da empresa (qualquer ponto da linha) abre os Detalhes da Vaga", () => {
    render(ui());
    abrirTabela();
    const desktop = within(screen.getByTestId("data-table-desktop"));
    fireEvent.click(desktop.getByText("Bar do Zé"));
    expect(screen.getByText("Detalhes da Vaga")).toBeInTheDocument();
  });

  it("o endereço vem curto: bairro · cidade/UF e a rua embaixo; o completo fica no title", () => {
    state.vacancies = [vaga({ address: "Rua Prates, 480, Bom Retiro, São Paulo/SP, 01121000" })];
    render(ui());
    abrirTabela();
    const desktop = within(screen.getByTestId("data-table-desktop"));
    expect(desktop.getByText("Bom Retiro · São Paulo/SP")).toBeInTheDocument();
    expect(desktop.getByText("Rua Prates, 480")).toBeInTheDocument();
    expect(desktop.getByTitle("Rua Prates, 480, Bom Retiro, São Paulo/SP, 01121000")).toBeInTheDocument();
  });
});
