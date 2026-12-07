import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { VacancySelectionRoundSection } from "./vacancy-selection-round-section";
import type {
  AdminCompanyView,
  AdminSelectionPerson,
  AdminSelectionRoundView,
} from "@/modules/admin/infrastructure/selection-round-api";

const api = vi.hoisted(() => ({ getVacancySelectionRound: vi.fn(), releaseVacancyCandidateList: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/modules/admin/infrastructure/selection-round-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getVacancySelectionRound: api.getVacancySelectionRound,
  releaseVacancyCandidateList: api.releaseVacancyCandidateList,
}));

/** Fluxo v2, fatia E: a seção "Rodada de seleção" do modal da vaga (designer, lote 2 §5.6). */
function axios404(code: string | null) {
  const headers = new AxiosHeaders();
  return new AxiosError("Not Found", "ERR_BAD_REQUEST", { headers }, null, {
    status: 404,
    statusText: "Not Found",
    data: code
      ? { error: { code, message: "Este recurso ainda não está disponível." } }
      : { message: "Cannot GET /v1/bars-restaurants/admin/vacancies/vac-1/selection-round" },
    headers,
    config: { headers },
  });
}

const pessoa = (over: Partial<AdminSelectionPerson>): AdminSelectionPerson => ({
  candidacyId: `c-${over.position}`,
  position: 1,
  batch: 1,
  name: "Ana Souza",
  rankReason: "APPLIED_FIRST",
  workedHereCount: 0,
  situation: "ASKED",
  reservePosition: null,
  waitlistPosition: null,
  answer: null,
  askedAt: "2026-11-06T16:00:00.000Z",
  answerDeadlineAt: "2026-11-06T17:00:00.000Z",
  answeredAt: null,
  answeredVia: null,
  ...over,
});

const VIEW: AdminSelectionRoundView = {
  round: {
    id: "r1",
    stage: "aguardando_contratante",
    phase: "OPTIONS_SENT",
    band: "HOURS_24_TO_48",
    preselectionSize: 10,
    windowClosedAt: "2026-11-06T16:00:00.000Z",
    availabilityDeadlineAt: "2026-11-06T17:00:00.000Z", // sex 14h em Brasília
    optionsSentAt: "2026-11-06T17:00:00.000Z",
    contractorDeadlineAt: "2026-11-06T19:00:00.000Z", // sex 16h
    otherNamesUsed: 0,
    otherNamesMax: 2,
    closedAt: null,
    closedReason: null,
    closedByKind: null,
    waitlistBuiltAt: null,
    waitlistEndedAt: null,
  },
  people: [
    pessoa({
      position: 1,
      name: "Ana Souza",
      rankReason: "WORKED_HERE",
      workedHereCount: 3,
      situation: "SENT_TO_CONTRACTOR",
      answer: "AVAILABLE",
      answeredAt: "2026-11-06T16:10:00.000Z",
      answeredVia: "WHATSAPP",
    }),
    pessoa({ position: 2, name: "Maria Lima", rankReason: "DISTANCE_BAND", situation: "RESERVE", reservePosition: 1 }),
    pessoa({ position: 3, name: "Pedro Reis", rankReason: "SCORE", situation: "WAITLIST", waitlistPosition: 2 }),
    pessoa({ position: 4, name: "João Dias", situation: "NOT_AVAILABLE" }),
    pessoa({ position: 5, name: "Bia Rocha", situation: "NO_RESPONSE" }),
    pessoa({ position: 11, batch: 2, name: "Caio Melo", situation: "ASKED" }),
  ],
};

let client: QueryClient;
const ui = () => (
  <QueryClientProvider client={client}>
    <VacancySelectionRoundSection vacancyId="vac-1" />
  </QueryClientProvider>
);

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  api.getVacancySelectionRound.mockReset();
  api.releaseVacancyCandidateList.mockReset();
});

describe("VacancySelectionRoundSection", () => {
  it("chave da API desligada (404 FEATURE_DISABLED): a seção não aparece", async () => {
    api.getVacancySelectionRound.mockRejectedValue(axios404("FEATURE_DISABLED"));
    const { container } = render(ui());
    await vi.waitFor(() => expect(api.getVacancySelectionRound).toHaveBeenCalledWith("vac-1"));
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(screen.queryByText("Rodada de seleção")).not.toBeInTheDocument();
  });

  it.each([
    ["sem código (API de antes, sem a rota)", null],
    ["com outro código", "NOT_FOUND"],
  ])("404 %s: a seção não aparece, nem o erro (revisão 04/11, E7)", async (_label, code) => {
    api.getVacancySelectionRound.mockRejectedValue(axios404(code));
    const { container } = render(ui());
    await vi.waitFor(() => expect(api.getVacancySelectionRound).toHaveBeenCalledWith("vac-1"));
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
    // 404 não tenta de novo.
    expect(api.getVacancySelectionRound).toHaveBeenCalledTimes(1);
  });

  it("carregando: nada, nem o \"Carregando a rodada…\" (o modal não pisca; revisão 04/11, E7)", async () => {
    api.getVacancySelectionRound.mockReturnValue(new Promise(() => undefined));
    const { container } = render(ui());
    await vi.waitFor(() => expect(api.getVacancySelectionRound).toHaveBeenCalledWith("vac-1"));
    expect(container).toBeEmptyDOMElement();
  });

  it("vaga sem rodada: o texto do designer", async () => {
    api.getVacancySelectionRound.mockResolvedValue({ round: null, people: [] });
    render(ui());
    expect(await screen.findByText("Esta vaga não teve rodada de seleção.")).toBeInTheDocument();
    expect(screen.getByText("Rodada de seleção")).toBeInTheDocument();
  });

  it("outro erro: tenta de novo (2 vezes) e não desenha nada (revisão 04/11, E7)", async () => {
    api.getVacancySelectionRound.mockRejectedValue(new Error("rede"));
    const { container } = render(ui());
    await vi.waitFor(() => expect(api.getVacancySelectionRound).toHaveBeenCalledTimes(3), {
      timeout: 8000,
    });
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText("Não foi possível carregar a rodada de seleção.")).not.toBeInTheDocument();
  }, 10_000);

  const serverError = (status: number) => {
    const headers = new AxiosHeaders();
    return new AxiosError("Server", "ERR_BAD_RESPONSE", { headers }, null, {
      status,
      statusText: "Server",
      data: { error: { code: "INTERNAL", message: "Erro" } },
      headers,
      config: { headers },
    });
  };

  it("revisão D1: 502 no primeiro carregamento (deploy): a seção não aparece, nem a caixa de erro", async () => {
    api.getVacancySelectionRound.mockRejectedValue(serverError(502));
    const { container } = render(ui());
    await vi.waitFor(() => expect(api.getVacancySelectionRound).toHaveBeenCalledTimes(3), {
      timeout: 8000,
    });
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText("Não foi possível carregar a rodada de seleção.")).not.toBeInTheDocument();
  }, 12_000);

  it("revisão D1: vaga do piloto sem rodada e uma leitura seguinte que falha: sem caixa de erro", async () => {
    api.getVacancySelectionRound.mockResolvedValueOnce({ round: null, people: [] });
    render(ui());
    expect(await screen.findByText("Esta vaga não teve rodada de seleção.")).toBeInTheDocument();
    api.getVacancySelectionRound.mockRejectedValue(serverError(500));
    await client.refetchQueries({ queryKey: ["admin", "selection-round", "vac-1"] }, { throwOnError: false });
    await vi.waitFor(
      () => expect(client.getQueryState(["admin", "selection-round", "vac-1"])?.status).toBe("error"),
      { timeout: 8000 },
    );
    expect(screen.getByText("Esta vaga não teve rodada de seleção.")).toBeInTheDocument();
    expect(screen.queryByText("Não foi possível carregar a rodada de seleção.")).not.toBeInTheDocument();
  }, 12_000);

  it("lote 3, item 14: rodada já no modal e a leitura seguinte dá 500: a linha com \"Tentar de novo\"", async () => {
    api.getVacancySelectionRound.mockResolvedValueOnce(VIEW);
    render(ui());
    expect(await screen.findByText("Opções enviadas à empresa")).toBeInTheDocument();
    api.getVacancySelectionRound.mockRejectedValue(serverError(500));
    await client.refetchQueries({ queryKey: ["admin", "selection-round", "vac-1"] }, { throwOnError: false });
    expect(
      await screen.findByText("Não foi possível carregar a rodada de seleção.", {}, { timeout: 8000 }),
    ).toBeInTheDocument();
    // A tabela continua à vista.
    expect(screen.getByText("Opções enviadas à empresa")).toBeInTheDocument();
    api.getVacancySelectionRound.mockResolvedValue(VIEW);
    screen.getByRole("button", { name: "Tentar de novo" }).click();
    await vi.waitFor(() =>
      expect(screen.queryByText("Não foi possível carregar a rodada de seleção.")).not.toBeInTheDocument(),
    );
  }, 15_000);

  it("com rodada: a linha dos prazos e a tabela Posição · Pessoa · Por que está aqui · Situação", async () => {
    api.getVacancySelectionRound.mockResolvedValue(VIEW);
    render(ui());
    expect(
      await screen.findByText("Disponibilidade até sex 14h · Empresa até sex 16h · Outros nomes: 0 de 2"),
    ).toBeInTheDocument();
    expect(screen.getByText("Opções enviadas à empresa")).toBeInTheDocument();
    for (const header of ["Posição", "Pessoa", "Por que está aqui", "Situação", "Perguntado às", "Respondeu às"]) {
      expect(screen.getByRole("columnheader", { name: header })).toBeInTheDocument();
    }
    const linhas = screen.getAllByRole("row").slice(1);
    expect(linhas).toHaveLength(6);
    expect(linhas[0]).toHaveTextContent("Ana Souza");
    expect(linhas[0]).toHaveTextContent("Já trabalhou aqui: 3 turnos");
    expect(linhas[0]).toHaveTextContent("Enviado à empresa");
    expect(linhas[0]).toHaveTextContent("pelo WhatsApp");
    expect(linhas[1]).toHaveTextContent("Suplente 1");
    expect(linhas[1]).toHaveTextContent("Mora mais perto");
    expect(linhas[2]).toHaveTextContent("Fila de espera nº 2");
    expect(linhas[3]).toHaveTextContent("Não pode");
    expect(linhas[4]).toHaveTextContent("Sem resposta");
    expect(linhas[5]).toHaveTextContent("Perguntado");
    expect(linhas[5]).toHaveTextContent("(outros nomes)");
  });

  describe("A empresa vê + Liberar a lista agora (pré-seleção curada)", () => {
    const COMPANY: AdminCompanyView = {
      mode: "HIDDEN",
      curated: true,
      stage: "RECEIVING",
      optionsBy: "2099-01-05T17:00:00.000Z",
      reason: null,
      releasedAt: null,
      applicants: 8,
      asked: null,
      options: 0,
      listReleasedByKind: null,
      listReleaseNote: null,
      openTrigger: null,
    };

    const apiError = (status: number, code: string) => {
      const headers = new AxiosHeaders();
      return new AxiosError("x", "ERR_BAD_REQUEST", { headers }, null, {
        status,
        statusText: "x",
        data: { error: { code, message: "m" } },
        headers,
        config: { headers },
      });
    };

    it("antes da rodada (round null): mostra \"A empresa vê\" e o botão", async () => {
      api.getVacancySelectionRound.mockResolvedValue({ round: null, people: [], companyView: COMPANY });
      render(ui());
      expect(await screen.findByTestId("company-view")).toHaveTextContent(
        'A empresa vê "Estamos selecionando" · opções até',
      );
      expect(screen.getByText("Ainda sem rodada de seleção.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Liberar a lista agora" })).toBeInTheDocument();
    });

    it("lista já visível (FULL liberada pelo suporte): motivo, quem e nota, e sem o botão", async () => {
      api.getVacancySelectionRound.mockResolvedValue({
        ...VIEW,
        companyView: {
          ...COMPANY,
          mode: "FULL",
          reason: "ADMIN",
          releasedAt: "2026-11-06T16:50:00.000Z",
          listReleasedByKind: "ADMIN",
          listReleaseNote: "Pedido do dono.",
          openTrigger: "LIST_RELEASED",
        },
      });
      render(ui());
      const card = await screen.findByTestId("company-view");
      expect(card).toHaveTextContent("A empresa vê a lista toda de candidatos");
      expect(card).toHaveTextContent("pelo suporte");
      expect(card).toHaveTextContent("Pedido do dono.");
      expect(card).toHaveTextContent("o suporte liberou a lista");
      expect(screen.queryByRole("button", { name: "Liberar a lista agora" })).not.toBeInTheDocument();
    });

    it("API de antes (sem companyView): nada novo e sem botão", async () => {
      api.getVacancySelectionRound.mockResolvedValue(VIEW);
      render(ui());
      await screen.findByText("Opções enviadas à empresa");
      expect(screen.queryByTestId("company-view")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Liberar a lista agora" })).not.toBeInTheDocument();
    });

    it("confirma antes: nota obrigatória, envia { note } e atualiza a seção", async () => {
      api.getVacancySelectionRound.mockResolvedValue({ round: null, people: [], companyView: COMPANY });
      api.releaseVacancyCandidateList.mockResolvedValue({
        round: null,
        people: [],
        companyView: { ...COMPANY, mode: "FULL", reason: "ADMIN", listReleasedByKind: "ADMIN" },
      });
      render(ui());
      fireEvent.click(await screen.findByRole("button", { name: "Liberar a lista agora" }));
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      const confirm = screen.getByRole("button", { name: "Liberar a lista" });
      expect(confirm).toBeDisabled();
      expect(api.releaseVacancyCandidateList).not.toHaveBeenCalled();
      fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "  a empresa ligou  " } });
      fireEvent.click(confirm);
      await waitFor(() => expect(api.releaseVacancyCandidateList).toHaveBeenCalledWith("vac-1", "a empresa ligou"));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(screen.getByTestId("company-view")).toHaveTextContent("A empresa vê a lista toda de candidatos");
      expect(screen.queryByRole("button", { name: "Liberar a lista agora" })).not.toBeInTheDocument();
    });

    it.each([
      [400, "RELEASE_NOTE_TOO_LONG", "O motivo passa de 500 caracteres."],
      [400, "RELEASE_NOTE_REQUIRED", "Escreva o motivo da liberação."],
      [409, "SELECTION_LIST_ALREADY_VISIBLE", "A empresa já vê a lista. Nada foi alterado."],
      [404, "VACANCY_NOT_FOUND", "Vaga não encontrada."],
    ])("erro %s %s: mensagem no diálogo, que continua aberto", async (status, code, message) => {
      api.getVacancySelectionRound.mockResolvedValue({ round: null, people: [], companyView: COMPANY });
      api.releaseVacancyCandidateList.mockRejectedValue(apiError(status, code));
      render(ui());
      fireEvent.click(await screen.findByRole("button", { name: "Liberar a lista agora" }));
      fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "motivo" } });
      fireEvent.click(screen.getByRole("button", { name: "Liberar a lista" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(message);
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    it("nota com mais de 500 caracteres: barra antes de chamar a API", async () => {
      api.getVacancySelectionRound.mockResolvedValue({ round: null, people: [], companyView: COMPANY });
      render(ui());
      fireEvent.click(await screen.findByRole("button", { name: "Liberar a lista agora" }));
      fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "x".repeat(501) } });
      fireEvent.click(screen.getByRole("button", { name: "Liberar a lista" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("passa de 500");
      expect(api.releaseVacancyCandidateList).not.toHaveBeenCalled();
    });

    it("Voltar fecha sem chamar a API", async () => {
      api.getVacancySelectionRound.mockResolvedValue({ round: null, people: [], companyView: COMPANY });
      render(ui());
      fireEvent.click(await screen.findByRole("button", { name: "Liberar a lista agora" }));
      fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(api.releaseVacancyCandidateList).not.toHaveBeenCalled();
    });
  });

  it("V3: linha da ordem usada e coluna Nota; rankReason nulo continua traço", async () => {
    api.getVacancySelectionRound.mockResolvedValue({
      round: { ...VIEW.round!, rankingOrder: "V3", workedHereCapPct: 30 },
      people: [
        pessoa({ position: 1, name: "Ana Souza", rankReason: "SCORE", rankScore: 4.5 }),
        pessoa({ position: 2, name: "Maria Lima", rankReason: null }),
      ],
    });
    render(ui());
    expect(
      await screen.findByText("Ordem usada: nota → distância → já trabalhou aqui (teto 30%)"),
    ).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Nota" })).toBeInTheDocument();
    expect(screen.getByText("4,5")).toBeInTheDocument();
    const maria = screen.getByText("Maria Lima").closest("tr")!;
    expect(maria).toHaveTextContent("—");
  });

  it("rodada antiga (campos ausentes): sem a linha e sem a coluna Nota, como hoje", async () => {
    api.getVacancySelectionRound.mockResolvedValue(VIEW);
    render(ui());
    await screen.findByText("Ana Souza");
    expect(screen.queryByText(/Ordem usada/)).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Nota" })).not.toBeInTheDocument();
  });
});

// Desenho de 07/12: a Rodada fica fechada, com o resumo na linha de cima.
describe("VacancySelectionRoundSection fechada (07/12)", () => {
  it("começa fechada e o resumo mostra quantas pessoas foram perguntadas", async () => {
    api.getVacancySelectionRound.mockResolvedValue(VIEW);
    render(ui());
    const detalhes = await screen.findByTestId("rodada-de-selecao");
    expect(detalhes).not.toHaveAttribute("open");
    const resumo = detalhes.querySelector("summary") as HTMLElement;
    expect(resumo).toHaveTextContent("Rodada de seleção");
    expect(resumo).toHaveTextContent(`${VIEW.people.length} ${VIEW.people.length === 1 ? "pessoa perguntada" : "pessoas perguntadas"}`);
    expect(resumo.className).toContain("min-h-11");
    fireEvent.click(resumo);
    expect(detalhes).toHaveAttribute("open");
  });

  it("sem a rodada na API (404): não desenha nenhuma caixa vazia", async () => {
    api.getVacancySelectionRound.mockRejectedValue(axios404("FEATURE_DISABLED"));
    const { container } = render(ui());
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(screen.queryByTestId("rodada-de-selecao")).toBeNull();
  });

  it('"Liberar a lista agora" e o cartão "A empresa vê" ficam fora do details fechado', async () => {
    api.getVacancySelectionRound.mockResolvedValue({
      round: null,
      people: [],
      companyView: {
        mode: "HIDDEN", curated: true, stage: "RECEIVING", optionsBy: "2099-01-05T17:00:00.000Z", reason: null,
        releasedAt: null, applicants: 8, asked: null, options: 0, listReleasedByKind: null, listReleaseNote: null, openTrigger: null,
      },
    });
    render(ui());
    const detalhes = await screen.findByTestId("rodada-de-selecao");
    expect(detalhes).not.toHaveAttribute("open");
    const botao = screen.getByRole("button", { name: "Liberar a lista agora" });
    expect(botao.closest("details")).toBeNull();
    expect(screen.getByTestId("company-view").closest("details")).toBeNull();
  });
});
