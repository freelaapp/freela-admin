import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
// Como no App Router, a busca é lida a cada renderização (fora dele o hook devolve null).
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/modules/admin/infrastructure/occurrences-api", () => ({
  listOccurrences: vi.fn(),
  getOccurrence: vi.fn(),
  decideOccurrence: vi.fn(),
  revokeOccurrenceDecision: vi.fn(),
}));
vi.mock("@/modules/admin/infrastructure/infractions-api", () => ({
  CONTESTED_LIMIT: 100,
  listContestedInfractions: vi.fn(),
  resolveInfraction: vi.fn(),
}));

import { listOccurrences } from "@/modules/admin/infrastructure/occurrences-api";
import {
  listContestedInfractions,
  resolveInfraction,
  type ContestedInfraction,
  type ContestedList,
} from "@/modules/admin/infrastructure/infractions-api";
import { occurrenceList } from "@/modules/admin/application/occurrences.test-fixtures";
import OcorrenciasPage from "../page";

const apiError = (status: number, code = "X") =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message: "x" } },
  });

const row = (over: Partial<ContestedInfraction> = {}): ContestedInfraction => ({
  id: "inf-1",
  description: "Não compareceu ao serviço",
  points: 5,
  contestedAt: "2026-12-14T15:00:00.000Z",
  justification: "Eu avisei a gerente no sábado de manhã.",
  vacancy: {
    title: "Garçom",
    companyName: "Bar Exemplo B",
    startsAt: "2026-12-12T22:00:00.000Z",
  },
  inOccurrenceQueue: false,
  name: "Freelancer Exemplo 01",
  email: null,
  phone: "11999990000",
  ...over,
});

const list = (items: ContestedInfraction[], over: Partial<ContestedList> = {}): ContestedList => ({
  items,
  total: items.length,
  notifiesProvider: true,
  unreadable: 0,
  ...over,
});

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 }, mutations: { retry: false } },
  });
  const tree = () => (
    <QueryClientProvider client={qc}>
      <OcorrenciasPage />
    </QueryClientProvider>
  );
  const view = render(tree());
  /** Link interno para a mesma rota: a URL muda e a página continua montada. */
  const navigate = (url: string) => {
    window.history.replaceState(null, "", url);
    view.rerender(tree());
  };
  return { ...view, navigate };
}
const openTab = async (name: RegExp | string = /^Contestações/) =>
  fireEvent.click(await screen.findByRole("radio", { name }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listOccurrences).mockResolvedValue(occurrenceList());
  vi.mocked(listContestedInfractions).mockResolvedValue(list([row()], { total: 47 }));
});
afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.unstubAllEnvs();
});

describe("Ocorrências: aba Contestações (fatia 1c), só a lista", () => {
  it("o nome da aba leva o total e a linha mostra quem, o quê, a vaga e o que ele disse", async () => {
    renderPage();
    await openTab("Contestações 47");

    expect(await screen.findByText("Freelancer Exemplo 01")).toBeInTheDocument();
    expect(screen.getByText("contestou em 14/12")).toBeInTheDocument();
    expect(screen.getByText("Não compareceu ao serviço · perdeu 5 pontos")).toBeInTheDocument();
    expect(screen.getByText(/^Garçom, sáb 12\/12, 19h.* · Bar Exemplo B$/)).toBeInTheDocument();
    expect(
      screen.getByText("O que ele disse: “Eu avisei a gerente no sábado de manhã.”"),
    ).toBeInTheDocument();
    expect(screen.getByText(/A mais nova fica em cima\./)).toBeInTheDocument();
    expect(screen.getByText(/sem contar a mesma falta duas vezes/)).toBeInTheDocument();
  });

  it("por padrão não há botão Responder nem chamada de resposta", async () => {
    renderPage();
    await openTab();
    await screen.findByText("Freelancer Exemplo 01");

    expect(screen.queryByRole("button", { name: "Responder" })).not.toBeInTheDocument();
    expect(screen.getByText(/Responder por aqui ainda não está ligado\./)).toBeInTheDocument();
    expect(resolveInfraction).not.toHaveBeenCalled();
  });

  it("a que está na fila de ocorrências leva à ocorrência", async () => {
    vi.mocked(listContestedInfractions).mockResolvedValue(list([row({ inOccurrenceQueue: true })]));
    renderPage();
    await openTab();

    expect(await screen.findByRole("link", { name: "Abrir a ocorrência" })).toHaveAttribute(
      "href",
      "/ocorrencias/inf-1",
    );
  });

  it("sem vaga, sem motivo, sem descrição e sem pontos", async () => {
    vi.mocked(listContestedInfractions).mockResolvedValue(
      list([row({ vacancy: null, justification: null, description: null, points: 0 })]),
    );
    renderPage();
    await openTab();

    expect(await screen.findByText("Punição sem descrição · não perdeu pontos")).toBeInTheDocument();
    expect(screen.getByText("Esta punição não tem vaga de Empresas ligada a ela.")).toBeInTheDocument();
    expect(screen.getByText("Ele não escreveu o motivo.")).toBeInTheDocument();
  });

  it("vazio", async () => {
    vi.mocked(listContestedInfractions).mockResolvedValue(list([]));
    renderPage();
    await openTab();

    expect(await screen.findByText("Nenhuma contestação esperando resposta.")).toBeInTheDocument();
  });

  it("carregando", async () => {
    vi.mocked(listContestedInfractions).mockReturnValue(new Promise(() => {}));
    renderPage();
    await openTab("Contestações");

    expect(screen.getByLabelText("Carregando as contestações")).toBeInTheDocument();
  });

  it("erro, e tentar de novo", async () => {
    vi.mocked(listContestedInfractions).mockRejectedValue(apiError(500));
    renderPage();
    await openTab("Contestações");

    expect(
      await screen.findByText(
        "Não conseguimos carregar as contestações. Confira a conexão e toque em Tentar de novo.",
      ),
    ).toBeInTheDocument();
    vi.mocked(listContestedInfractions).mockResolvedValue(list([row()]));
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Freelancer Exemplo 01")).toBeInTheDocument();
  });

  it("a busca filtra a aba, por nome sem acento, empresa ou telefone", async () => {
    renderPage();
    await openTab();
    await screen.findByText("Freelancer Exemplo 01");
    const search = screen.getByRole("searchbox");

    fireEvent.change(search, { target: { value: "99999" } });
    expect(screen.getByText("Freelancer Exemplo 01")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "ninguém" } });
    expect(screen.getByText("Nenhuma contestação com essa busca.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Limpar busca" }));
    expect(screen.getByText("Freelancer Exemplo 01")).toBeInTheDocument();
  });

  it("mais do que veio: diz quantas está mostrando", async () => {
    vi.mocked(listContestedInfractions).mockResolvedValue(list([row()], { total: 130 }));
    renderPage();
    await openTab();

    expect(await screen.findByText("Mostrando as 1 mais novas de 130.")).toBeInTheDocument();
  });

  it("funciona com a fila de ocorrências desligada; as outras abas avisam", async () => {
    vi.mocked(listOccurrences).mockRejectedValue(apiError(404, "FEATURE_DISABLED"));
    renderPage();

    expect(await screen.findByText(/As ocorrências ainda não estão ligadas/)).toBeInTheDocument();
    await openTab("Contestações 47");
    expect(await screen.findByText("Freelancer Exemplo 01")).toBeInTheDocument();
    expect(screen.queryByText(/As ocorrências ainda não estão ligadas/)).not.toBeInTheDocument();
  });

  it("?aba=contestacoes&item= abre a aba e marca a linha", async () => {
    window.history.replaceState(null, "", "/ocorrencias?aba=contestacoes&item=inf-2");
    vi.mocked(listContestedInfractions).mockResolvedValue(
      list([row(), row({ id: "inf-2", name: "Outra Pessoa" })]),
    );
    renderPage();

    const line = (await screen.findByText("Outra Pessoa")).closest("li") as HTMLElement;
    await waitFor(() => expect(line).toHaveFocus());
    expect(line).toHaveAttribute("aria-current", "true");
    expect(screen.getByText("Freelancer Exemplo 01").closest("li")).not.toHaveAttribute("aria-current");
    expect(vi.mocked(listOccurrences)).not.toHaveBeenCalledWith("contested");
  });

  it("link para a mesma rota com a página já aberta: abre a aba, limpa a busca e marca a linha", async () => {
    vi.mocked(listContestedInfractions).mockResolvedValue(
      list([row(), row({ id: "inf-2", name: "Outra Pessoa" })]),
    );
    const { navigate } = renderPage();
    await screen.findByRole("radio", { name: "Contestações 2" });
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ninguém" } });

    navigate("/ocorrencias?aba=contestacoes&item=inf-2");

    const line = (await screen.findByText("Outra Pessoa")).closest("li") as HTMLElement;
    await waitFor(() => expect(line).toHaveFocus());
    expect(line).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("searchbox")).toHaveValue("");

    // Outro link, agora sem item: a marca anterior sai.
    navigate("/ocorrencias?aba=contestacoes");
    await waitFor(() => expect(line).not.toHaveAttribute("aria-current"));
  });

  it("?item= de uma que não veio: avisa", async () => {
    window.history.replaceState(null, "", "/ocorrencias?aba=contestacoes&item=sumiu");
    renderPage();

    expect(
      await screen.findByText(
        "Esta contestação já foi respondida ou não está entre as 100 mais novas.",
      ),
    ).toBeInTheDocument();
  });
});

describe("Contestações: o Responder, pronto e desligado", () => {
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_CONTEST_REPLY_ENABLED", "true"));

  const startReply = async () => {
    renderPage();
    await openTab();
    fireEvent.click(await screen.findByRole("button", { name: "Responder" }));
  };
  const note = () => screen.getByLabelText("O que você conferiu?");

  it("nada vem marcado, e o botão diz o que falta", async () => {
    await startReply();

    for (const radio of within(screen.getByRole("group", { name: /A punição fica\?/ })).getAllByRole("radio")) {
      expect(radio).not.toBeChecked();
    }
    expect(screen.getByRole("button", { name: "Escolha uma resposta" })).toBeDisabled();
  });

  it("aceitar: mostra os avisos, exige 10 letras e envia ANNULLED", async () => {
    vi.mocked(resolveInfraction).mockResolvedValue({ status: "ANNULLED" });
    await startReply();

    fireEvent.click(screen.getByRole("radio", { name: /Não foi falta dele/ }));
    expect(screen.getByText("Aviso: o freelancer recebe a resposta no app.")).toBeInTheDocument();
    expect(screen.getByText("A empresa recebe “Análise concluída”.")).toBeInTheDocument();
    expect(screen.getByText("Não tem volta.")).toBeInTheDocument();
    fireEvent.change(note(), { target: { value: "curto" } });
    fireEvent.click(screen.getByRole("button", { name: "Devolver os 5 pontos" }));
    expect(screen.getByText("Escreva o que você conferiu, com pelo menos 10 letras.")).toBeInTheDocument();
    expect(resolveInfraction).not.toHaveBeenCalled();

    fireEvent.change(note(), { target: { value: "  Falei com a empresa.  " } });
    const send = screen.getByRole("button", { name: "Devolver os 5 pontos" });
    fireEvent.click(send);
    fireEvent.click(send);
    expect(await screen.findByText("Resposta registrada. Os 5 pontos voltaram.")).toBeInTheDocument();
    expect(resolveInfraction).toHaveBeenCalledTimes(1);
    expect(resolveInfraction).toHaveBeenCalledWith("inf-1", {
      decision: "ANNULLED",
      note: "Falei com a empresa.",
    });
  });

  it("outra pessoa respondeu antes: não diz que registrou", async () => {
    vi.mocked(resolveInfraction).mockResolvedValue({ status: "ANNULLED" });
    await startReply();
    fireEvent.click(screen.getByRole("radio", { name: /A punição fica/ }));
    fireEvent.change(note(), { target: { value: "Falei com a empresa." } });
    fireEvent.click(screen.getByRole("button", { name: "Manter a punição" }));

    expect(
      await screen.findByText(
        "Outra pessoa já respondeu esta contestação. A sua resposta não foi aplicada.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Resposta registrada/)).not.toBeInTheDocument();
  });

  it("sem resposta da API: o texto fica e a tela manda conferir", async () => {
    vi.mocked(resolveInfraction).mockRejectedValue(apiError(502));
    await startReply();
    fireEvent.click(screen.getByRole("radio", { name: /A punição fica/ }));
    fireEvent.change(note(), { target: { value: "Falei com a empresa." } });
    fireEvent.click(screen.getByRole("button", { name: "Manter a punição" }));

    expect(
      await screen.findByText(
        "Não tivemos resposta. Toque em Atualizar para ver se ficou registrado antes de tentar de novo.",
      ),
    ).toBeInTheDocument();
    expect(note()).toHaveValue("Falei com a empresa.");
  });

  it.each([
    [false, "Aviso: o freelancer não recebe nada."],
    [null, "Aviso: o freelancer pode receber a resposta no app."],
  ])("o aviso segue o que a API diz (%s)", async (notifiesProvider, text) => {
    vi.mocked(listContestedInfractions).mockResolvedValue(list([row()], { notifiesProvider }));
    await startReply();
    fireEvent.click(screen.getByRole("radio", { name: /A punição fica/ }));

    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it.each([
    ["na fila de ocorrências", true],
    ["API antiga, sem o campo", null],
  ])("%s: sem Responder", async (_nome, inOccurrenceQueue) => {
    vi.mocked(listContestedInfractions).mockResolvedValue(list([row({ inOccurrenceQueue })]));
    renderPage();
    await openTab();
    await screen.findByText("Freelancer Exemplo 01");

    expect(screen.queryByRole("button", { name: "Responder" })).not.toBeInTheDocument();
  });
});
