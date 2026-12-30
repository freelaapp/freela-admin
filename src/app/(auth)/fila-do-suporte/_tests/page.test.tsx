import "@testing-library/jest-dom";
import {
  focusManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ user: { id: "adm-1", name: "Bruna Lima" } }),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/modules/admin/infrastructure/support-cases-api", () => ({
  listSupportCases: vi.fn(),
  getSupportCase: vi.fn(),
  assumeSupportCase: vi.fn(),
  recordSupportContact: vi.fn(),
  closeSupportCase: vi.fn(),
  decideNotArrivedReview: vi.fn(),
}));
// Cartão 410d1ab9: o cabeçalho lê quantas solicitações esperam resposta (a tela delas tem teste
// próprio). Por padrão, a chave das solicitações está desligada (ver o `beforeEach`).
vi.mock("@/modules/admin/infrastructure/support-requests-api", () => ({
  listSupportRequests: vi.fn(),
}));
// Item 4 (01/12): o cartão do "Não chegou" lê o detalhe da vaga; aqui, a chave dele desligada.
vi.mock("@/modules/admin/infrastructure/vacancy-ops-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/vacancy-ops-api")>()),
  getVacancyOperations: vi.fn().mockResolvedValue(null),
}));
// Os painéis do modal da vaga têm testes próprios; aqui só importa que aparecem.
vi.mock("@/components/admin/vacancy/compatible-invite-section", () => ({
  CompatibleInviteSection: ({ vacancyId }: { vacancyId: string }) => (
    <div data-testid="compatible-invite">{vacancyId}</div>
  ),
}));
vi.mock("@/components/admin/vacancy/vacancy-reserves-section", () => ({
  VacancyReservesSection: ({ vacancyId }: { vacancyId: string }) => (
    <div data-testid="vacancy-reserves">{vacancyId}</div>
  ),
}));

import { toast } from "sonner";
import {
  assumeSupportCase,
  closeSupportCase,
  decideNotArrivedReview,
  getSupportCase,
  listSupportCases,
  recordSupportContact,
} from "@/modules/admin/infrastructure/support-cases-api";
import { listSupportRequests } from "@/modules/admin/infrastructure/support-requests-api";
import {
  brt,
  notArrivedCaseItem,
  notArrivedReview,
  supportCaseDetail,
  supportCaseItem,
  supportCaseList,
} from "@/modules/admin/application/support-queue.test-fixtures";
import FilaDoSuportePage from "../page";

vi.mock("../_components/approve-on-behalf-dialog", () => ({
  ApproveOnBehalfDialog: ({
    vacancyId,
    requestId,
  }: {
    vacancyId: string;
    requestId?: string | null;
  }) => <div role="dialog" aria-label="Aprovar em nome da empresa">{`${vacancyId}/${requestId}`}</div>,
}));

function apiError(status: number, code: string, message = "x") {
  return new AxiosError(message, "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message } },
  });
}

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <FilaDoSuportePage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listSupportRequests).mockRejectedValue(apiError(404, "FEATURE_DISABLED"));
  // Os casos de exemplo são de sáb 07/11; a fila mostra por padrão só os de hoje (C3). Só o
  // relógio de datas é falso: os timers seguem reais (TanStack e findBy).
  vi.useFakeTimers({ toFake: ["Date"], now: brt("2026-11-07T10:00:00") });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Fila do suporte (admin)", () => {
  it("carregando: 3 cartões-esqueleto", () => {
    vi.mocked(listSupportCases).mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(screen.getAllByTestId("support-case-skeleton")).toHaveLength(3);
  });

  it("chave da API desligada (404 FEATURE_DISABLED): avisa que não está ligada, sem erro e sem insistir", async () => {
    vi.mocked(listSupportCases).mockRejectedValue(
      apiError(404, "FEATURE_DISABLED"),
    );
    renderPage();
    expect(
      await screen.findByText("A fila do suporte ainda não está ligada."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(listSupportCases).toHaveBeenCalledTimes(1);
  });

  it("erro: mensagem e Tentar de novo", async () => {
    vi.mocked(listSupportCases).mockRejectedValue(new Error("Network Error"));
    renderPage();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Não foi possível carregar a fila. Confira a conexão e toque em Tentar de novo.",
    );
    vi.mocked(listSupportCases).mockResolvedValue(
      supportCaseList({ items: [] }),
    );
    fireEvent.click(
      within(alert).getByRole("button", { name: "Tentar de novo" }),
    );
    expect(
      await screen.findByText(
        "Nenhum caso aberto. O sistema está dando conta sozinho.",
      ),
    ).toBeInTheDocument();
  });

  it("vazio por aba: abertos, comigo e fechados hoje", async () => {
    vi.mocked(listSupportCases).mockResolvedValue(
      supportCaseList({
        items: [],
        counts: { open: 0, mine: 0, closedToday: 0 },
      }),
    );
    renderPage();
    expect(
      await screen.findByText(
        "Nenhum caso aberto. O sistema está dando conta sozinho.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Fechados hoje 0" }));
    expect(
      await screen.findByText("Nenhum caso fechado hoje."),
    ).toBeInTheDocument();
    expect(listSupportCases).toHaveBeenLastCalledWith("closed_today");
  });

  it("um caso: motivo, relógio, contatos, abrir a vaga, ligar e a faixa fora do horário", async () => {
    vi.useRealTimers(); // o relógio só de datas do beforeEach sai; este teste usa o seu
    vi.useFakeTimers({
      shouldAdvanceTime: true,
      now: new Date("2026-11-07T17:18:00Z"),
    });
    vi.mocked(listSupportCases).mockResolvedValue(
      supportCaseList({
        supportHours: {
          open: false,
          label: "seg a sáb, 8h às 18h",
          nextOpeningAt: "2026-11-09T11:00:00Z",
          nextOpeningLabel: "seg 09/11 às 8h",
        },
      }),
    );
    renderPage();
    const card = await screen.findByRole("article", {
      name: "Garçom · Ninguém aceitou o chamado",
    });
    expect(card).toHaveTextContent("hoje 18h · em 3h42");
    expect(card).toHaveTextContent(
      "Dar notícia à empresa até 14h30 · faltam 12 min",
    );
    expect(card).toHaveTextContent("Contatos: nenhum");
    expect(card).toHaveTextContent("Ação sugerida: Resgate de vaga");
    expect(
      within(card).getByRole("link", { name: "Abrir a vaga" }),
    ).toHaveAttribute("href", "/jobs?vaga=vac-1");
    expect(
      within(card).getByRole("link", { name: "Ligar para a empresa" }),
    ).toHaveAttribute("href", "tel:5511988887777");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Fora do horário do suporte (seg a sáb, 8h às 18h). Os casos novos esperam a abertura: seg 09/11 às 8h.",
    );
    expect(screen.getByRole("tab", { name: "Abertos 1" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it('assumir caso que outra pessoa pegou: "Fulana já assumiu este caso às 14h05."', async () => {
    vi.mocked(listSupportCases).mockResolvedValue(supportCaseList());
    vi.mocked(assumeSupportCase).mockRejectedValue(
      apiError(
        409,
        "SUPPORT_CASE_ALREADY_ASSUMED",
        "Fulana já assumiu este caso às 14h05.",
      ),
    );
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Assumir" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Fulana já assumiu este caso às 14h05.",
      ),
    );
    expect(assumeSupportCase).toHaveBeenCalledWith("case-1");
  });

  it("mensagens prontas: A a E com o caso, e copiar avisa", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    vi.mocked(listSupportCases).mockResolvedValue(supportCaseList());
    vi.mocked(getSupportCase).mockResolvedValue(supportCaseDetail());
    renderPage();
    fireEvent.click(
      await screen.findByRole("button", { name: "Mensagens prontas" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Mensagens prontas",
    });
    expect(
      await within(dialog).findByText(
        "Olá, Carla! Aqui é Bruna, do suporte do Freela. Já estou cuidando da sua vaga de Garçom para sáb 07/11 às 18h. Te dou notícia até 14h30.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Copiar E" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Mensagem copiada"),
    );
    expect(writeText.mock.calls[0][0]).toMatch(
      /^VAGA URGENTE – Garçom em Pinheiros/,
    );
  });

  it("registrar contato com alguém da lista", async () => {
    vi.mocked(listSupportCases).mockResolvedValue(supportCaseList());
    vi.mocked(getSupportCase).mockResolvedValue(
      supportCaseDetail({
        people: [
          {
            candidacyId: "c-ana",
            name: "Ana Souza",
            phone: "5511900000000",
            role: "PRINCIPAL",
            position: null,
            confirmed: true,
          },
        ],
      }),
    );
    vi.mocked(recordSupportContact).mockResolvedValue(supportCaseDetail());
    renderPage();
    fireEvent.click(
      await screen.findByRole("button", { name: "Registrar contato" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Registrar contato",
    });
    fireEvent.click(
      await within(dialog).findByRole("radio", {
        name: "Ana Souza (escolhido)",
      }),
    );
    // Como foi e o que deu não vêm marcados: um toque a mais gravava "Não atendeu".
    const submit = within(dialog).getByRole("button", { name: "Registrar contato" });
    expect(submit).toBeDisabled();
    expect(submit).toHaveClass("bg-[#1d1d1b]", "min-h-11");
    fireEvent.click(within(dialog).getByRole("radio", { name: "Ligação" }));
    fireEvent.click(within(dialog).getByRole("radio", { name: "Vai" }));
    fireEvent.click(submit);
    await waitFor(() =>
      expect(recordSupportContact).toHaveBeenCalledWith("case-1", {
        kind: "PROVIDER",
        candidacyId: "c-ana",
        channel: "CALL",
        result: "WILL_GO",
      }),
    );
  });

  it('fechar como "Não conseguimos" exige o motivo', async () => {
    vi.mocked(listSupportCases).mockResolvedValue(supportCaseList());
    vi.mocked(closeSupportCase).mockResolvedValue(supportCaseDetail());
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Fechar caso" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Fechar o caso?",
    });
    fireEvent.click(
      within(dialog).getByRole("radio", { name: "Não conseguimos" }),
    );
    const submit = within(dialog).getByRole("button", { name: "Fechar caso" });
    expect(submit).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Motivo (obrigatório)"), {
      target: { value: "Ninguém da lista atendeu." },
    });
    fireEvent.click(submit);
    await waitFor(() =>
      expect(closeSupportCase).toHaveBeenCalledWith("case-1", {
        outcome: "NOT_SAVED",
        note: "Ninguém da lista atendeu.",
      }),
    );
  });

  it("ações da vaga: ligar para a lista e os painéis que já existem no modal", async () => {
    vi.mocked(listSupportCases).mockResolvedValue(supportCaseList());
    vi.mocked(getSupportCase).mockResolvedValue(
      supportCaseDetail({
        people: [
          {
            candidacyId: "c-joao",
            name: "João",
            phone: "5511922223333",
            role: "RESERVE",
            position: 1,
            confirmed: false,
          },
        ],
      }),
    );
    renderPage();
    fireEvent.click(
      await screen.findByRole("button", { name: "Ações da vaga" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Ações da vaga" });
    expect(
      await within(dialog).findByRole("link", { name: /João \(suplente 1\)/ }),
    ).toHaveAttribute("href", "tel:5511922223333");
    expect(within(dialog).getByTestId("compatible-invite")).toHaveTextContent(
      "vac-1",
    );
    expect(within(dialog).getByTestId("vacancy-reserves")).toHaveTextContent(
      "vac-1",
    );
  });

  it("ações da vaga: a mesma candidatura como escolhido e como suplente não repete a chave do React", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    vi.mocked(listSupportCases).mockResolvedValue(supportCaseList());
    vi.mocked(getSupportCase).mockResolvedValue(
      supportCaseDetail({
        people: [
          {
            candidacyId: "c-ana",
            name: "Ana",
            phone: "5511911112222",
            role: "PRINCIPAL",
            position: null,
            confirmed: true,
          },
          {
            candidacyId: "c-ana",
            name: "Ana",
            phone: "5511911112222",
            role: "RESERVE",
            position: 1,
            confirmed: false,
          },
        ],
      }),
    );
    renderPage();
    fireEvent.click(
      await screen.findByRole("button", { name: "Ações da vaga" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Ações da vaga" });
    expect(
      await within(dialog).findByRole("link", { name: /Ana \(escolhido\)/ }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("link", { name: /Ana \(suplente 1\)/ }),
    ).toBeInTheDocument();
    const repetida = consoleError.mock.calls.some((args) =>
      args.some((a) => typeof a === "string" && a.includes("same key")),
    );
    consoleError.mockRestore();
    expect(repetida).toBe(false);
  });

  it("a página usa os minutos da notícia que vêm da API, sem 30 fixo", async () => {
    vi.mocked(listSupportCases).mockResolvedValue({
      ...supportCaseList(),
      firstNewsMinutes: 45,
    });
    renderPage();
    expect(
      await screen.findByText(/nunca fica mais de 45 min sem notícia/),
    ).toBeInTheDocument();
  });

  it("caso fechado: como terminou, sem as ações", async () => {
    vi.mocked(listSupportCases).mockResolvedValue(
      supportCaseList({
        items: [
          supportCaseItem({
            status: "NOT_SAVED",
            closeReason: "NO_ONE_FOUND",
            closeNote: "Ninguém atendeu.",
            closedBy: { kind: "ADMIN", adminId: "adm-2", name: "Fulana" },
            closedAt: "2026-11-07T19:00:00Z",
          }),
        ],
      }),
    );
    renderPage();
    const card = await screen.findByRole("article");
    expect(card).toHaveTextContent("Não conseguimos");
    expect(card).toHaveTextContent(
      "Fechado por Fulana. Motivo: Ninguém atendeu.",
    );
    expect(
      within(card).queryByRole("button", { name: "Assumir" }),
    ).not.toBeInTheDocument();
    expect(
      within(card).queryByRole("button", { name: "Fechar caso" }),
    ).not.toBeInTheDocument();
  });
});

describe("Fila do suporte: casos do mesmo lote (fatia 6)", () => {
  const lot = { id: "lot-9", casesInLot: 2, leadCaseId: "c1", caseIds: ["c1", "c2"] };

  it("agrupa os casos do corte do mesmo lote, com 'Lote: 2 casos' e o link para o lote", async () => {
    vi.mocked(listSupportCases).mockResolvedValue(
      supportCaseList({
        items: [
          supportCaseItem({ id: "c1", reason: "DAILY_CUTOFF", lot }),
          supportCaseItem({ id: "c2", vacancyId: "vac-2", reason: "DAILY_CUTOFF", lot }),
        ],
      }),
    );
    renderPage();
    const group = await screen.findByTestId("support-lot-group");
    expect(group).toHaveTextContent("Lote: 2 casos");
    expect(within(group).getByRole("link", { name: "Abrir o lote" })).toHaveAttribute("href", "/lotes/lot-9");
    expect(within(group).getAllByRole("article")).toHaveLength(2);
  });

  it("sem o campo `lot`: nenhum grupo, a tela é a de sempre", async () => {
    vi.mocked(listSupportCases).mockResolvedValue(
      supportCaseList({ items: [supportCaseItem({ id: "c1" })] }),
    );
    renderPage();
    expect(await screen.findAllByRole("article")).toHaveLength(1);
    expect(screen.queryByTestId("support-lot-group")).toBeNull();
  });
});

describe("Fila do suporte: só o do dia e tempo real (noite 17→18/11, C3)", () => {
  const titled = (
    id: string,
    title: string,
    start: string,
    over: Parameters<typeof supportCaseItem>[0] = {},
  ) =>
    supportCaseItem({
      id,
      startTime: brt(start).toISOString(),
      vacancy: { ...supportCaseItem().vacancy, title },
      ...over,
    });
  const threeDays = [
    titled("c-old", "Cumim", "2026-11-05T18:00:00", { status: "IN_PROGRESS" }),
    titled("c-today", "Garçom", "2026-11-07T18:00:00"),
    titled("c-next", "Barman", "2026-11-09T18:00:00"),
  ];

  afterEach(() => {
    focusManager.setFocused(undefined);
  });

  it("padrão: só os casos de hoje, com contadores e o aviso dos outros dias; dá para ver atrasados, próximos e todos", async () => {
    vi.mocked(listSupportCases).mockResolvedValue(
      supportCaseList({
        items: threeDays,
        counts: { open: 3, mine: 0, closedToday: 0 },
      }),
    );
    renderPage();
    expect(
      await screen.findByRole("article", { name: /^Garçom · / }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: /^Cumim · / })).toBeNull();
    expect(screen.queryByRole("article", { name: /^Barman · / })).toBeNull();
    const group = screen.getByRole("group", { name: "Dia das vagas" });
    expect(within(group).getByRole("button", { name: "Hoje 1" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    for (const name of ["Atrasados 1", "Próximos dias 1", "Todos 3"]) {
      expect(within(group).getByRole("button", { name })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    }
    expect(screen.getByTestId("support-other-days")).toHaveTextContent(
      "2 casos de outros dias: 1 atrasado e 1 dos próximos dias.",
    );

    fireEvent.click(screen.getByRole("button", { name: "Ver atrasados" }));
    expect(
      await screen.findByRole("article", { name: /^Cumim · / }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: /^Garçom · / })).toBeNull();
    expect(screen.queryByTestId("support-other-days")).toBeNull();

    fireEvent.click(within(group).getByRole("button", { name: "Próximos dias 1" }));
    expect(
      await screen.findByRole("article", { name: /^Barman · / }),
    ).toBeInTheDocument();

    fireEvent.click(within(group).getByRole("button", { name: "Todos 3" }));
    expect(await screen.findAllByRole("article")).toHaveLength(3);
  });

  it("sem caso de hoje: diz isso e aponta os outros dias (nada some sem aviso)", async () => {
    vi.mocked(listSupportCases).mockResolvedValue(
      supportCaseList({
        items: [threeDays[0], threeDays[2]],
        counts: { open: 2, mine: 0, closedToday: 0 },
      }),
    );
    renderPage();
    expect(await screen.findByText("Nenhum caso de hoje.")).toBeInTheDocument();
    expect(screen.getByTestId("support-other-days")).toHaveTextContent(
      "2 casos de outros dias: 1 atrasado e 1 dos próximos dias.",
    );
    expect(screen.queryByRole("article")).toBeNull();
  });

  it("Fechados hoje não tem filtro de dia", async () => {
    vi.mocked(listSupportCases).mockResolvedValue(
      supportCaseList({
        items: [],
        counts: { open: 0, mine: 0, closedToday: 0 },
      }),
    );
    renderPage();
    expect(
      await screen.findByRole("group", { name: "Dia das vagas" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Fechados hoje 0" }));
    expect(
      await screen.findByText("Nenhum caso fechado hoje."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Dia das vagas" })).toBeNull();
  });

  it('"Atualizado agora" e, ao voltar para a aba do navegador com a lista velha, recarrega sozinha', async () => {
    vi.mocked(listSupportCases).mockResolvedValue(supportCaseList());
    renderPage();
    expect(await screen.findByTestId("support-updated-ago")).toHaveTextContent(
      "Atualizado agora",
    );
    expect(listSupportCases).toHaveBeenCalledTimes(1);
    vi.setSystemTime(brt("2026-11-07T10:00:20"));
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await waitFor(() => expect(listSupportCases).toHaveBeenCalledTimes(2));
  });

  it("lista cortada em 200: avisa que os contadores por dia podem estar incompletos", async () => {
    const many = Array.from({ length: 200 }, (_, i) =>
      titled(`c-${i}`, "Garçom", "2026-11-07T18:00:00"),
    );
    vi.mocked(listSupportCases).mockResolvedValue(
      supportCaseList({ items: many, counts: { open: 230, mine: 0, closedToday: 0 } }),
    );
    renderPage();
    expect(
      await screen.findByText(/A lista veio cortada em 200 casos/),
    ).toBeInTheDocument();
  });
});

describe("Fila do suporte: pedido de OK do suplente (F2, E6)", () => {
  const approvalItem = (over = {}) =>
    supportCaseItem({
      id: "c-ok",
      reason: "RESERVE_APPROVAL",
      reserveApproval: {
        requestId: "q1",
        version: 2,
        trigger: "CALL_OPENED",
        callReason: "PRINCIPAL_WITHDREW",
        subjectFirstName: "Ana",
        subjectLeftAt: brt("2026-11-07T07:10:00").toISOString(),
        suggested: { name: "Bruno Alves", averageRating: 4.8, distanceInKm: 2.1 },
        deadlineAt: brt("2026-11-07T07:30:00").toISOString(),
        expiredAt: brt("2026-11-07T07:30:00").toISOString(),
      },
      startTime: brt("2026-11-07T18:00:00").toISOString(),
      ...over,
    });

  it("o cartão mostra o motivo, o resumo e o botão Aprovar em nome da empresa, que abre o diálogo", async () => {
    vi.mocked(listSupportCases).mockResolvedValue(
      supportCaseList({ items: [approvalItem()] }),
    );
    renderPage();
    expect(
      await screen.findByText("Empresa não respondeu à sugestão de suplente"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Ana saiu às 7h10. Sugerido: Bruno Alves (★4,8 · 2,1 km). Prazo da empresa: venceu 7h30.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Ação sugerida: Ligar para a empresa e registrar a resposta"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Registrar contato" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Aprovar em nome da empresa" }));
    expect(await screen.findByRole("dialog", { name: "Aprovar em nome da empresa" })).toHaveTextContent(
      "vac-1/q1",
    );
  });

  it("gêmeo campo ausente: caso de outro motivo, ou sem o resumo, não ganha o botão nem a linha", async () => {
    vi.mocked(listSupportCases).mockResolvedValue(
      supportCaseList({
        items: [
          supportCaseItem({ id: "c-a" }),
          approvalItem({ id: "c-b", reserveApproval: undefined }),
        ],
      }),
    );
    renderPage();
    await screen.findAllByRole("article");
    expect(screen.queryByRole("button", { name: "Aprovar em nome da empresa" })).toBeNull();
    expect(screen.queryByText(/Prazo da empresa/)).toBeNull();
  });

  it("caso fechado: mostra como terminou e não oferece aprovar", async () => {
    vi.mocked(listSupportCases).mockResolvedValue(
      supportCaseList({
        items: [
          approvalItem({
            status: "SAVED",
            closeReason: "SUPPORT_FOUND",
            closeNote: "Aprovado pelo suporte em nome de Carla Mendes (ligação às 14h35): ok",
            closedBy: { kind: "ADMIN", adminId: "a1", name: "Júlia Prado" },
            closedAt: brt("2026-11-07T09:00:00").toISOString(),
          }),
        ],
      }),
    );
    renderPage();
    fireEvent.click(await screen.findByRole("tab", { name: /Fechados hoje/ }));
    expect(
      await screen.findByText("Aprovado pelo suporte (Júlia) em nome de Carla Mendes"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aprovar em nome da empresa" })).toBeNull();
  });
});

describe("Fila do suporte: Não chegou · conferir a falta (lote 01/12, item 4)", () => {
  it("o caso aparece em Hoje mesmo no dia seguinte, com os dois botões; a confirmação envia a decisão", async () => {
    // Hoje é dom 08/11; a vaga foi sáb 07/11 (o caso não vai para "Atrasados").
    vi.setSystemTime(brt("2026-11-08T10:00:00"));
    const item = notArrivedCaseItem();
    vi.mocked(listSupportCases).mockResolvedValue(
      supportCaseList({ items: [item], counts: { open: 1, mine: 0, closedToday: 0 } }),
    );
    vi.mocked(decideNotArrivedReview).mockResolvedValue({
      ...supportCaseDetail(),
      decision: { outcome: "DECIDED", review: "DISMISSED", infraction: null },
    });
    renderPage();
    const card = await screen.findByRole("article", { name: "Garçom · Não chegou · conferir a falta" });
    expect(screen.getByRole("button", { name: "Hoje 1" })).toHaveAttribute("aria-pressed", "true");
    expect(within(card).getByText("A empresa disse “Não chegou” ontem às 18h20 pelo WhatsApp.")).toBeInTheDocument();
    expect(within(card).queryByRole("button", { name: "Fechar caso" })).toBeNull();

    fireEvent.click(within(card).getByRole("button", { name: /Não foi falta/ }));
    const dialog = await screen.findByRole("dialog", { name: "Registrar “Não foi falta” para Ana?" });
    expect(decideNotArrivedReview).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText("O que você conferiu (obrigatório)"), {
      target: { value: "Ela estava no local, a empresa confirmou." },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar: não foi falta" }));
    await waitFor(() =>
      expect(decideNotArrivedReview).toHaveBeenCalledWith("case-na", {
        decision: "NOT_A_NO_SHOW",
        note: "Ela estava no local, a empresa confirmou.",
      }),
    );
    expect(toast.success).toHaveBeenCalledWith(
      "Registrado: não foi falta. Ana recebe o aviso “Não ficou falta”.",
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("assumir o caso: o aviso fala de ligar e decidir a falta, não da mensagem A", async () => {
    vi.mocked(listSupportCases).mockResolvedValue(
      supportCaseList({ items: [notArrivedCaseItem()] }),
    );
    vi.mocked(assumeSupportCase).mockResolvedValue(
      supportCaseDetail({ ...notArrivedCaseItem(), status: "IN_PROGRESS" }),
    );
    renderPage();
    const card = await screen.findByRole("article", { name: "Garçom · Não chegou · conferir a falta" });
    fireEvent.click(within(card).getByRole("button", { name: "Assumir" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Caso assumido. Ligue para o freelancer e para a empresa e decida a falta.",
      ),
    );
  });

  it("fechado sozinho em Fechados hoje: 'Não foi falta' e o motivo", async () => {
    vi.mocked(listSupportCases).mockResolvedValue(
      supportCaseList({
        items: [
          notArrivedCaseItem({
            status: "SAVED",
            closeReason: "SYSTEM_RESOLVED",
            closedBy: { kind: "SYSTEM", adminId: null, name: null },
            closeNote: "Não foi falta: a empresa respondeu que o freelancer compareceu",
            closedAt: brt("2026-11-07T09:00:00").toISOString(),
            notArrivedReview: notArrivedReview({
              state: "DISMISSED",
              canDecide: false,
              closedBy: "ATTENDED_AT_END",
              decidedAt: brt("2026-11-07T09:00:00").toISOString(),
              escalationDueAt: null,
            }),
          }),
        ],
      }),
    );
    renderPage();
    fireEvent.click(await screen.findByRole("tab", { name: /Fechados hoje/ }));
    expect(
      await screen.findByText(
        "Não foi falta: a empresa respondeu que a pessoa compareceu. Fechado sozinho hoje às 9h.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Não foi falta")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Falta confirmada/ })).toBeNull();
  });
});

describe("Fila do suporte: atalho para as Solicitações (cartão 410d1ab9)", () => {
  it("mostra quantas solicitações esperam resposta e leva à tela delas, mesmo com a fila desligada", async () => {
    vi.mocked(listSupportCases).mockRejectedValue(apiError(404, "FEATURE_DISABLED"));
    vi.mocked(listSupportRequests).mockResolvedValue({
      items: [],
      counts: { open: 3, answered: 1, closed: 0 },
    });
    renderPage();
    const link = await screen.findByRole("link", {
      name: "Solicitações: 3 esperando resposta",
    });
    expect(link).toHaveAttribute("href", "/fila-do-suporte/solicitacoes");
    expect(link).toHaveTextContent("Solicitações 3");
    expect(
      await screen.findByText("A fila do suporte ainda não está ligada."),
    ).toBeInTheDocument();
    expect(vi.mocked(listSupportRequests).mock.calls[0][0]).toBe("open");
  });

  it("solicitações desligadas na API: o atalho não aparece e a fila segue normal, sem insistir", async () => {
    vi.mocked(listSupportCases).mockResolvedValue(supportCaseList());
    renderPage();
    expect(await screen.findByRole("article")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Solicitações/ })).toBeNull();
    expect(listSupportRequests).toHaveBeenCalledTimes(1);
  });
});
