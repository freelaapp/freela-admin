import "@testing-library/jest-dom";
import type { ComponentProps } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { VacancyItem } from "@/modules/admin/infrastructure/admin-api";

/**
 * O que a tela pede à API em cada modo (28/12/2026: antes, o histórico inteiro, e de novo a cada
 * 60 s no painel). Aqui o hook é o de verdade; só o HTTP é falso.
 */
const { get, state } = vi.hoisted(() => ({ get: vi.fn(), state: { isSuperAdmin: false } }));
const { mutation } = vi.hoisted(() => ({
  mutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, post: vi.fn(), patch: vi.fn(), delete: vi.fn() }),
}));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ user: { name: "Suporte" }, isSuperAdmin: state.isSuperAdmin }),
}));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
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
// Um campo dentro do modal: o que se digita nele não pode se perder.
vi.mock("@/components/admin/vacancy/vacancy-feedbacks-section", () => ({
  VacancyFeedbacksSection: () => <input aria-label="Rascunho no modal" />,
}));
vi.mock("@/components/admin/vacancy/vacancy-price-history-section", () => ({ VacancyPriceHistorySection: () => null }));
vi.mock("@/components/admin/vacancy/issue-report-queue", () => ({ IssueReportQueue: () => null }));
vi.mock("@/components/admin/vacancy/issue-report-resolution", () => ({ IssueReportResolution: () => null }));
// O quadro é o de verdade (é ele que afirma os números), com o que recebeu escrito em cima.
vi.mock("../_components/vacancy-board", async (importOriginal) => {
  const { VacancyBoard } = await importOriginal<typeof import("../_components/vacancy-board")>();
  return {
    VacancyBoard: (props: ComponentProps<typeof VacancyBoard>) => (
      <>
        <div data-testid="quadro">
          {props.vacancies.map((v) => v.id).join(",")} | {props.foraDaLista} fora
        </div>
        <VacancyBoard {...props} />
      </>
    ),
  };
});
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

import { toast } from "sonner";
import JobsPage from "../page";

const doDia = (id: string, dia: string, over: Partial<VacancyItem> = {}): VacancyItem => ({
  id,
  contractorId: "c1",
  title: "Garçom",
  description: null,
  serviceType: "Garçom",
  date: `${dia}T00:00:00.000Z`,
  startTime: `${dia}T21:00:00.000Z`,
  endTime: `${dia}T23:00:00.000Z`,
  payment: 15000,
  address: "Juiz de Fora",
  cityId: null,
  status: "CLOSED",
  createdAt: "2026-02-10T12:00:00.000Z",
  contractorCompanyName: "Bar do Zé",
  providerId: null,
  providerName: null,
  providerPixKeys: [],
  candidacyCount: 0,
  job: { id: `job-${id}`, status: "COMPLETED" } as VacancyItem["job"],
  ...over,
});

const ANTIGA = "0b1c2d3e-0000-4000-8000-000000000001";
const TODAS = [
  doDia("vac-hoje", "2026-12-28"),
  doDia("vac-dezembro", "2026-12-05"),
  doDia("vac-outubro", "2026-10-20"),
  doDia(ANTIGA, "2026-03-10", { contractorCompanyName: "Cantina Azul" }),
];

type Params = {
  from?: string;
  to?: string;
  q?: string;
  pending?: string;
  cursor?: string;
  limit?: number;
  consultantId?: string;
};
type Config = { params: Params; signal?: AbortSignal };

/** A API nova, só com as fechadas (as outras duas listas vêm vazias). */
function api(path: string, config?: Config) {
  if (!config || !path.endsWith("-vacancies")) return new Promise(() => {});
  const { params } = config;
  const base = path === "/closed-vacancies" ? TODAS : [];
  const q = params.q?.toLowerCase();
  const achadas = base.filter(
    (v) => !q || v.contractorCompanyName!.toLowerCase().includes(q) || v.id.startsWith(q),
  );
  const data = achadas.filter((v) => {
    const dia = v.date.slice(0, 10);
    return (!params.from || dia >= params.from) && (!params.to || dia <= params.to);
  });
  return Promise.resolve({
    data: { data, meta: { total: data.length, historyTotal: achadas.length, limit: 500, nextCursor: null } },
  });
}

/** Segura as respostas dos pedidos que casam, até soltar. */
function segurar(casa: (params: Params) => boolean) {
  let soltar!: () => void;
  const porta = new Promise<void>((resolve) => (soltar = resolve));
  get.mockImplementation(async (path: string, config?: Config) => {
    if (config && casa(config.params)) await porta;
    return api(path, config);
  });
  return () => act(async () => soltar());
}

/** Os recortes pedidos à lista de fechadas, na ordem (as três listas recebem o mesmo). */
const pedidos = () =>
  get.mock.calls.filter(([path]) => path === "/closed-vacancies").map(([, config]) => config.params);

/** `gcTime: 0` = nada do recorte anterior fica guardado (quem passou mais de 5 minutos em outro). */
function renderPage(gcTime?: number) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime } } });
  render(
    <QueryClientProvider client={client}>
      <JobsPage />
    </QueryClientProvider>,
  );
  return client;
}

const linhas = () => within(screen.getByTestId("data-table-desktop")).getAllByText(/Bar do Zé|Cantina Azul/).length;
const botao = (name: string | RegExp) => screen.getByRole("button", { name });
const escolherDia = (value: string) =>
  fireEvent.change(screen.getByLabelText("Data do serviço:"), { target: { value } });
const buscar = (value: string) =>
  fireEvent.change(screen.getByPlaceholderText("Buscar por empresa, título ou código..."), { target: { value } });
async function abrirNaTabela() {
  renderPage();
  await screen.findByTestId("quadro");
  fireEvent.click(botao(/Ver tabela/));
  await screen.findByRole("button", { name: "Todas do período (2)" });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-28T15:00:00.000Z") });
  vi.clearAllMocks();
  get.mockImplementation(api);
  state.isSuperAdmin = false;
});
afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

describe("Vagas Empresa: o que é pedido em cada modo", () => {
  it("painel: só os dias que ele mostra, e o rodapé recebe quantas ficaram de fora", async () => {
    renderPage();
    expect(await screen.findByTestId("quadro")).toHaveTextContent("vac-hoje | 3 fora");
    expect(pedidos()).toEqual([{ from: "2026-12-20", pending: "in_progress", limit: 500 }]);
    // As três listas recebem o mesmo recorte.
    const rotas = get.mock.calls.filter(([path]) => String(path).endsWith("-vacancies"));
    expect(rotas.map(([path]) => path)).toEqual(["/open-vacancies", "/closed-vacancies", "/cancelled-vacancies"]);
    expect(new Set(rotas.map(([, config]) => JSON.stringify(config.params))).size).toBe(1);
  });

  it("tabela: últimos 30 dias e o que vem, com as antigas sem desfecho; e diz o que ficou de fora", async () => {
    await abrirNaTabela();
    expect(pedidos().at(-1)).toEqual({ from: "2026-11-28", pending: "all", limit: 500 });
    expect(linhas()).toBe(2);
    expect(screen.getByTestId("recorte-da-lista")).toHaveTextContent(
      "2 vagas: serviço de 28/11/2026 em diante e as mais antigas ainda sem desfecho. Outras 2 mais antigas estão fora deste período.",
    );
  });

  it("\"Carregar mais\" recua 30 dias por vez", async () => {
    await abrirNaTabela();
    fireEvent.click(botao("Carregar mais 30 dias"));
    await waitFor(() => expect(pedidos().at(-1)).toEqual({ from: "2026-10-29", pending: "all", limit: 500 }));
    await waitFor(() => expect(botao("Carregar mais 30 dias")).toBeEnabled());
    fireEvent.click(botao("Carregar mais 30 dias"));
    expect(await screen.findByRole("button", { name: "Todas do período (3)" })).toBeInTheDocument();
    expect(pedidos().at(-1)).toEqual({ from: "2026-09-29", pending: "all", limit: 500 });
  });

  it("todo o histórico: sem data, e não há mais o que carregar", async () => {
    await abrirNaTabela();
    fireEvent.change(screen.getByLabelText("Período:"), { target: { value: "tudo" } });
    expect(await screen.findByRole("button", { name: "Todas (4)" })).toBeInTheDocument();
    expect(pedidos().at(-1)).toEqual({ limit: 500 });
    expect(screen.getByTestId("recorte-da-lista")).toHaveTextContent("Todas as 4 vagas do histórico.");
    expect(screen.queryByRole("button", { name: "Carregar mais 30 dias" })).not.toBeInTheDocument();
  });

  it("dia fora da janela: pede só aquele dia, em vez de dizer que não há vaga", async () => {
    renderPage();
    await screen.findByTestId("quadro");
    escolherDia("2026-10-20");
    // Enquanto carrega, não afirma "0 vagas".
    expect(screen.queryByText(/0 vagas em/)).not.toBeInTheDocument();
    expect(await screen.findByText("1 vaga em 20/10/2026")).toBeInTheDocument();
    expect(screen.getByTestId("quadro")).toHaveTextContent("vac-outubro | 0 fora");
    expect(pedidos().at(-1)).toEqual({ from: "2026-10-20", to: "2026-10-20", pending: "none", limit: 500 });
  });

  it("busca: vai à API, em todo o histórico, e o campo não perde o foco", async () => {
    await abrirNaTabela();
    const campo = screen.getByPlaceholderText("Buscar por empresa, título ou código...");
    campo.focus();
    fireEvent.change(campo, { target: { value: "cantina" } });
    await waitFor(() => expect(pedidos().at(-1)).toEqual({ q: "cantina", limit: 500 }));
    expect(await screen.findByText('1 vaga com "cantina" em todo o histórico.')).toBeInTheDocument();
    expect(linhas()).toBe(1);
    expect(campo).toHaveFocus();
  });
});

describe("Vagas Empresa: enquanto o recorte novo carrega, nenhum número é afirmado", () => {
  it("quadro, em dia fora da janela: \"…\" em vez de 0 vagas, R$ 0 e \"Nenhuma vaga\"", async () => {
    renderPage();
    expect(await screen.findByText(/^1 vaga\(s\) ativa\(s\)/)).toBeInTheDocument();
    const soltar = segurar((p) => p.from === "2026-10-20");
    escolherDia("2026-10-20");
    expect(screen.getByText(/^… vaga\(s\) no dia/)).toHaveTextContent("terça-feira, 20 de outubro");
    expect(screen.getByRole("status")).toHaveTextContent("Carregando as vagas…");
    expect(screen.queryByText(/R\$/)).not.toBeInTheDocument();
    expect(screen.queryByText("Nenhuma vaga")).not.toBeInTheDocument();
    expect(screen.queryByText(/fora do painel/)).not.toBeInTheDocument();
    await soltar();
    expect(await screen.findByText(/^1 vaga\(s\) no dia/)).toBeInTheDocument();
    expect(screen.getAllByText("Nenhuma vaga").length).toBeGreaterThan(0);
  });

  it("quadro, de um dia antigo de volta a \"De hoje em diante\": também não afirma", async () => {
    renderPage(0);
    await screen.findByTestId("quadro");
    escolherDia("2026-10-20");
    await screen.findByText(/^1 vaga\(s\) no dia/);
    const soltar = segurar((p) => p.pending === "in_progress");
    fireEvent.click(botao("De hoje em diante"));
    expect(screen.getByText(/^… vaga\(s\) ativa\(s\)/)).toBeInTheDocument();
    await soltar();
    expect(await screen.findByText(/^1 vaga\(s\) ativa\(s\)/)).toBeInTheDocument();
  });

  it("quadro, na atualização de cada minuto: os números continuam na tela", async () => {
    const client = renderPage();
    await screen.findByText(/^1 vaga\(s\) ativa\(s\)/);
    const soltar = segurar(() => true);
    const antes = pedidos().length;
    act(() => void client.invalidateQueries({ queryKey: ["admin", "vacancies"] }));
    await waitFor(() => expect(pedidos()).toHaveLength(antes + 1));
    expect(screen.getByText(/^1 vaga\(s\) ativa\(s\)/)).toBeInTheDocument();
    await soltar();
  });

  it("quadro, em Hoje e Amanhã: usa o que já está carregado, na hora e sem pedido novo", async () => {
    renderPage();
    await screen.findByText(/^1 vaga\(s\) ativa\(s\)/);
    fireEvent.click(botao("Hoje"));
    expect(screen.getByText(/^1 vaga\(s\) no dia/)).toBeInTheDocument();
    expect(screen.getByText("1 vaga em 28/12/2026")).toBeInTheDocument();
    expect(screen.getByTestId("quadro")).toHaveTextContent("vac-hoje | 0 fora");
    fireEvent.click(botao("Amanhã"));
    expect(screen.getByText(/^0 vaga\(s\) no dia/)).toBeInTheDocument();
    expect(pedidos()).toHaveLength(1);
  });

  it("tabela: os chips mostram \"…\" ao trocar de período", async () => {
    await abrirNaTabela();
    const soltar = segurar((p) => !p.from);
    fireEvent.change(screen.getByLabelText("Período:"), { target: { value: "tudo" } });
    expect(botao("Todas (…)")).toBeInTheDocument();
    expect(botao("Concluídas (…)")).toBeInTheDocument();
    expect(botao("Canceladas (…)")).toBeInTheDocument();
    await soltar();
    expect(await screen.findByRole("button", { name: "Todas (4)" })).toBeInTheDocument();
    expect(botao("Concluídas (4)")).toBeInTheDocument();
  });

  it("consultor: as vagas de um não ficam na tela com o nome do outro", async () => {
    state.isSuperAdmin = true;
    renderPage();
    await screen.findByTestId("quadro");
    fireEvent.change(screen.getByLabelText("Consultor:"), { target: { value: "cons-1" } });
    await waitFor(() => expect(pedidos().at(-1)).toMatchObject({ consultantId: "cons-1" }));
    expect(await screen.findByTestId("quadro")).toHaveTextContent("vac-hoje");
    const soltar = segurar((p) => p.consultantId === "cons-2");
    fireEvent.change(screen.getByLabelText("Consultor:"), { target: { value: "cons-2" } });
    expect(screen.queryByText(/vac-hoje/)).not.toBeInTheDocument();
    expect(screen.queryByText("Bar do Zé")).not.toBeInTheDocument();
    await soltar();
    expect(await screen.findByTestId("quadro")).toHaveTextContent("vac-hoje");
  });
});

describe("Vagas Empresa: o custo da busca", () => {
  it("com menos de 3 letras, avisa em vez de mostrar a lista inteira calada, e não pede nada à API", async () => {
    await abrirNaTabela();
    const antes = pedidos().length;
    buscar("c");
    expect(await screen.findByText(/Digite ao menos 3 letras para buscar/)).toBeInTheDocument();
    buscar("ca");
    await waitFor(() => expect(screen.getByTestId("recorte-da-lista")).toHaveTextContent(/^Carregando/));
    expect(await screen.findByText(/Digite ao menos 3 letras para buscar/)).toBeInTheDocument();
    expect(pedidos()).toHaveLength(antes);
    buscar("can");
    await waitFor(() => expect(pedidos().at(-1)).toEqual({ q: "can", limit: 500 }));
  });

  it("a busca abandonada é cancelada", async () => {
    await abrirNaTabela();
    const sinalDe = (q: string) =>
      get.mock.calls.find(([, config]) => config?.params?.q === q)?.[1].signal as AbortSignal | undefined;
    segurar((p) => p.q === "can");
    buscar("can");
    await waitFor(() => expect(sinalDe("can")?.aborted).toBe(false));
    buscar("cantina");
    expect(await screen.findByText('1 vaga com "cantina" em todo o histórico.')).toBeInTheDocument();
    expect(sinalDe("can")?.aborted).toBe(true);
    expect(sinalDe("cantina")?.aborted).toBe(false);
  });
});

describe("Vagas Empresa: abrir uma vaga que não está na lista", () => {
  it("o link /jobs?vaga=<id> abre a vaga antiga", async () => {
    window.history.replaceState(null, "", `/jobs?vaga=${ANTIGA}`);
    renderPage();
    expect(await screen.findByText("Detalhes da Vaga")).toBeInTheDocument();
    expect(pedidos().at(-1)).toEqual({ q: ANTIGA, limit: 500 });
    expect(window.location.search).toBe("");
  });

  it("\"Buscar por ID\" aceita o código do cartão; o que não existe é avisado", async () => {
    renderPage();
    await screen.findByTestId("quadro");
    fireEvent.click(botao(/Buscar por ID/));
    const campo = screen.getByPlaceholderText("Cole aqui o ID da vaga");
    fireEvent.change(campo, { target: { value: "ffffffff" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Vaga não encontrada com este ID."));
    fireEvent.change(campo, { target: { value: "0b1c2d3e" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(await screen.findByText("Detalhes da Vaga")).toBeInTheDocument();
  });

  it.each(["b", "Cantina Azul", "0b1c2d3"])(
    "\"Buscar por ID\" com o que não é código (%s): não baixa nada e manda para a busca da tabela",
    async (texto) => {
      renderPage();
      await screen.findByTestId("quadro");
      const antes = pedidos().length;
      fireEvent.click(botao(/Buscar por ID/));
      const campo = screen.getByPlaceholderText("Cole aqui o ID da vaga");
      fireEvent.change(campo, { target: { value: texto } });
      fireEvent.keyDown(campo, { key: "Enter" });
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("use a busca da tabela")));
      expect(pedidos()).toHaveLength(antes);
    },
  );

  it("a vaga aberta no modal sai do período: o modal segue aberto, com o que foi digitado", async () => {
    await abrirNaTabela();
    fireEvent.change(screen.getByLabelText("Período:"), { target: { value: "tudo" } });
    await screen.findByRole("button", { name: "Todas (4)" });
    fireEvent.click(within(screen.getByTestId("data-table-desktop")).getByText("Cantina Azul"));
    const rascunho = await screen.findByLabelText("Rascunho no modal");
    fireEvent.change(rascunho, { target: { value: "ligar amanhã" } });
    const soltar = segurar((p) => p.q === ANTIGA);
    fireEvent.change(screen.getByLabelText("Período:"), { target: { value: "30" } });
    await waitFor(() => expect(pedidos().at(-1)).toMatchObject({ q: ANTIGA }));
    expect(screen.getByLabelText("Rascunho no modal")).toBe(rascunho);
    await soltar();
    expect(screen.getByLabelText("Rascunho no modal")).toBe(rascunho);
    expect(rascunho).toHaveValue("ligar amanhã");
  });

  it("a vaga aberta no modal foi apagada: aí sim o modal fecha, e não reabre sozinho se ela voltar", async () => {
    await abrirNaTabela();
    fireEvent.change(screen.getByLabelText("Período:"), { target: { value: "tudo" } });
    await screen.findByRole("button", { name: "Todas (4)" });
    fireEvent.click(within(screen.getByTestId("data-table-desktop")).getByText("Cantina Azul"));
    await screen.findByText("Detalhes da Vaga");
    get.mockImplementation((path: string, config?: Config) =>
      config?.params?.q === ANTIGA
        ? Promise.resolve({ data: { data: [], meta: { total: 0, historyTotal: 0, limit: 500, nextCursor: null } } })
        : api(path, config),
    );
    fireEvent.change(screen.getByLabelText("Período:"), { target: { value: "30" } });
    await waitFor(() => expect(screen.queryByText("Detalhes da Vaga")).not.toBeInTheDocument());
    get.mockImplementation(api);
    fireEvent.change(screen.getByLabelText("Período:"), { target: { value: "tudo" } });
    await screen.findByRole("button", { name: "Todas (4)" });
    expect(screen.queryByText("Detalhes da Vaga")).not.toBeInTheDocument();
  });

  it("falha da API não vira \"não encontrada\"", async () => {
    renderPage();
    await screen.findByTestId("quadro");
    get.mockImplementation(() => Promise.reject(new Error("fora do ar")));
    fireEvent.click(botao(/Buscar por ID/));
    const campo = screen.getByPlaceholderText("Cole aqui o ID da vaga");
    fireEvent.change(campo, { target: { value: "ffffffff" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Não foi possível buscar a vaga. Tente de novo."));
  });
});
