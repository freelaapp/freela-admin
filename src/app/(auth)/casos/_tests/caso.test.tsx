import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import {
  caseChoice,
  caseDetail,
  caseItem,
  casePage,
  caseSignal,
  caseStage,
} from "@/modules/admin/application/cases.test-fixtures";
import { CASE_LIST_KEY } from "@/modules/admin/application/use-cases";
import type { CaseDetail } from "@/modules/admin/infrastructure/cases-api";

const api = vi.hoisted(() => ({
  getCase: vi.fn(),
  assumeCase: vi.fn(),
  registerCaseContact: vi.fn(),
  addCaseNote: vi.fn(),
  listCases: vi.fn(),
  getCaseCounts: vi.fn(),
}));
vi.mock("@/modules/admin/infrastructure/cases-api", () => ({ ...api, CASE_PAGE_SIZE: 50 }));
// As ferramentas da Fila têm teste próprio (ferramentas.test.tsx): aqui ficam carregando. Pegar nas
// duas também (pegar-e-historico.test.tsx): aqui a Fila aceita.
vi.mock("@/modules/admin/infrastructure/support-cases-api", () => ({
  getSupportCase: () => new Promise(() => {}),
  assumeSupportCase: async () => ({}),
}));

const nav = vi.hoisted(() => ({ id: "caso-1", query: "" }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: nav.id }),
  useSearchParams: () => new URLSearchParams(nav.query),
}));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ user: { id: "adm-1", name: "Bruna" }, hasPermission: () => true }),
}));
vi.mock("@/modules/admin/application/use-support-requests", () => ({
  useSupportRequestsEnabled: () => ({ enabled: false, isLoading: false }),
  useSupportRequest: () => ({ data: undefined, isError: false }),
}));

import CasePage from "../[id]/page";
import { NoteDraftsProvider } from "../_components/note-drafts";

const httpError = (status: number, code?: string, extra: Record<string, unknown> = {}) =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: code ? { error: { code, message: "Fulana já está com este caso desde 14h05.", ...extra } } : {},
  });

let qc: QueryClient;
const ui = () => (
  <QueryClientProvider client={qc}>
    <CasePage />
  </QueryClientProvider>
);
const renderPage = () => render(ui());
const title = () => screen.findByRole("heading", { level: 1, name: /Faltou ou não\?/ });
const show = async (detail: CaseDetail) => {
  api.getCase.mockResolvedValue(detail);
  const view = renderPage();
  // O campo de nota só existe com o caso carregado (o título já aparece no molde).
  await screen.findByRole("textbox", { name: "Anotar" });
  return view;
};
const region = (name: string) => screen.getByRole("region", { name });
/** Volta para a aba do navegador, como depois de decidir na outra. */
const comeBack = async () => {
  await act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
};
const lines = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `t-${i}`,
    at: "2026-12-29T17:05:00.000Z",
    who: "Fulana",
    text: `anotou ${i}`,
    note: null,
    noteErased: false,
    origin: "CASE" as const,
  }));

/** Sem pendência da Fila: com ela, os três botões rápidos viram um (ferramentas.test.tsx). */
const quickDetail = (over: Parameters<typeof caseDetail>[0] = {}) =>
  caseDetail({
    stages: [caseStage({ signals: [caseSignal({ source: "ATTENDANCE_FLOW" })] })],
    ...over,
  });

beforeEach(() => {
  qc = new QueryClient();
  nav.id = "caso-1";
  nav.query = "";
  Object.values(api).forEach((fn) => fn.mockReset());
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  focusManager.setFocused(undefined);
});

describe("caso aberto (fatia 3c)", () => {
  it("mostra quem, a situação, o dono, os links e põe o foco no título", async () => {
    nav.query = "situacao=esperando";
    await show(
      caseDetail({
        case: { isLegacy: true, reopenCount: 2 },
        links: [{ label: "Abrir a vaga", path: "/jobs?vaga=v-1" }],
      }),
    );
    expect(await title()).toHaveFocus();
    expect(screen.getByText("Freelancer Exemplo · Bar Exemplo")).toBeInTheDocument();
    expect(screen.getByText(/Sem prazo definido/)).toBeInTheDocument();
    expect(screen.getByText("Antigo")).toBeInTheDocument();
    expect(screen.getByText("Reaberto 2 vezes")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Voltar para a lista/ })).toHaveAttribute(
      "href",
      "/casos?situacao=esperando",
    );
    const vacancy = screen.getByRole("link", { name: "Abrir a vaga (abre em outra aba)" });
    expect(vacancy).toHaveAttribute("href", "/jobs?vaga=v-1");
    expect(vacancy).toHaveAttribute("target", "_blank");
    expect(screen.getByRole("link", { name: "Ver os casos desta empresa" })).toHaveAttribute(
      "href",
      "/casos?empresa=emp-1",
    );
  });

  it("o que cada lado disse: prova que falta aparece escrita e o telefone liga", async () => {
    await show(
      caseDetail({
        facts: [
          { side: "COMPANY", text: "A empresa disse que ele não chegou", at: null, known: true },
          { side: "SYSTEM", text: "Ninguém tocou em Iniciar", at: null, known: false },
        ],
      }),
    );
    const facts = region("O que cada lado disse");
    expect(within(facts).getByText("Ninguém tocou em Iniciar")).toBeInTheDocument();
    expect(facts).toHaveTextContent("A empresa disse que ele não chegou");
    expect(facts).toHaveTextContent("Nada registrado.");
    expect(within(facts).getByRole("link", { name: "Ligar (11) 91111-2222" })).toHaveAttribute(
      "href",
      "tel:+5511911112222",
    );
    expect(within(facts).getByRole("link", { name: "Ligar (11) 93333-4444" })).toHaveAttribute(
      "href",
      "tel:+5511933334444",
    );
  });

  it("telefone vazio, sem permissão e conta excluída dizem coisas diferentes", async () => {
    await show(
      quickDetail({
        case: { contacts: { person: { name: "Freelancer Exemplo", phone: null }, company: null } },
      }),
    );
    expect(screen.getByText("Sem telefone no cadastro.")).toBeInTheDocument();
    expect(screen.getByText("Seu acesso não mostra este telefone.")).toBeInTheDocument();
    // Sem ver o telefone, ainda dá para registrar o contato.
    expect(screen.getAllByRole("button", { name: "Falei por telefone" })).toHaveLength(2);
    cleanup();
    qc.clear();
    await show(
      quickDetail({
        case: { contacts: { person: { name: "Conta excluída", phone: null }, company: null } },
      }),
    );
    expect(screen.queryByText("Sem telefone no cadastro.")).toBeNull();
  });

  it("contato em um clique, e o clique duplo manda um só", async () => {
    await show(quickDetail());
    let done: (value: CaseDetail) => void = () => {};
    api.registerCaseContact.mockReturnValue(new Promise((resolve) => (done = resolve)));
    const company = screen.getByRole("group", { name: "Contato com a empresa" });
    const button = within(company).getByRole("button", { name: "Falei por telefone" });
    expect(button.className).toContain("min-h-11");
    button.focus();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await within(company).findByText("Registrando…")).toBeInTheDocument();
    expect(within(company).getByRole("button", { name: "Não atendeu" })).toBeDisabled();
    // O navegador tira o foco do botão desligado; o jsdom não faz isso sozinho.
    document.body.tabIndex = -1;
    document.body.focus();
    expect(document.body).toHaveFocus();
    await act(async () => done(quickDetail({ case: { owner: { adminId: "adm-1", name: "Bruna" } } })));
    expect(api.registerCaseContact).toHaveBeenCalledTimes(1);
    expect(api.registerCaseContact).toHaveBeenCalledWith("caso-1", {
      with: "COMPANY",
      channel: "CALL",
      result: "TALKED",
    });
    expect(screen.getByText(/Registrado: você falou com a empresa às/)).toBeInTheDocument();
    // O cabeçalho vem do cache do React Query, que avisa a tela num passo depois.
    expect(await screen.findByText(/Com você/)).toBeInTheDocument();
    expect(button).toHaveFocus();
    document.body.removeAttribute("tabindex");
    fireEvent.click(screen.getByRole("button", { name: "Escrever o que foi dito" }));
    const field = screen.getByRole("textbox", { name: "Anotar" });
    expect(field).toHaveValue("Falei com a empresa: ");
    expect(field).toHaveFocus();
  });

  it("a hora do contato é a que a API gravou, e não a do aparelho", async () => {
    const old = { ...lines(1)[0], id: "velho", at: "2026-12-29T12:00:00.000Z", text: "falou com a empresa por telefone" };
    await show(quickDetail({ timeline: [old] }));
    api.registerCaseContact.mockResolvedValue(
      quickDetail({
        timeline: [
          { ...old, id: "novo", at: "2026-12-29T17:05:00.000Z", text: "ligou para a empresa e não atenderam" },
          old,
        ],
      }),
    );
    const company = screen.getByRole("group", { name: "Contato com a empresa" });
    fireEvent.click(within(company).getByRole("button", { name: "Não atendeu" }));
    expect(
      await within(company).findByText("Registrado: a empresa não atendeu às 14h05."),
    ).toBeInTheDocument();
  });

  it("a hora do contato não muda quando a releitura traz outro contato", async () => {
    await show(quickDetail());
    const mine = { ...lines(1)[0], id: "meu", at: "2026-12-29T17:05:00.000Z", text: "falou com a empresa por telefone" };
    api.registerCaseContact.mockResolvedValue(quickDetail({ timeline: [mine] }));
    const company = screen.getByRole("group", { name: "Contato com a empresa" });
    fireEvent.click(within(company).getByRole("button", { name: "Falei por telefone" }));
    const sentence = "Registrado: você falou com a empresa às 14h05.";
    expect(await within(company).findByText(sentence)).toBeInTheDocument();

    const later = { ...mine, id: "de-outra-pessoa", at: "2026-12-29T18:30:00.000Z", who: "Fulana" };
    api.getCase.mockResolvedValue(quickDetail({ timeline: [later, mine] }));
    await comeBack();
    await screen.findAllByText(/Fulana/);
    expect(within(company).getByText(sentence)).toBeInTheDocument();
  });

  it.each([
    ["Falei no WhatsApp", "WHATSAPP", "TALKED"],
    ["Não atendeu", "CALL", "NO_ANSWER"],
  ])("%s manda o canal e o resultado certos", async (name, channel, result) => {
    await show(quickDetail());
    api.registerCaseContact.mockResolvedValue(quickDetail());
    const group = screen.getByRole("group", { name: "Contato com o freelancer" });
    fireEvent.click(within(group).getByRole("button", { name }));
    await waitFor(() =>
      expect(api.registerCaseContact).toHaveBeenCalledWith("caso-1", {
        with: "PROVIDER",
        channel,
        result,
      }),
    );
  });

  it("sem internet, o contato não é enviado", async () => {
    await show(quickDetail());
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    fireEvent.click(screen.getAllByRole("button", { name: "Falei por telefone" })[0]);
    expect(await screen.findByText(/Nada foi enviado/)).toBeInTheDocument();
    expect(api.registerCaseContact).not.toHaveBeenCalled();
  });

  it("aviso aparece antes do link; nulo, só o link; sem o campo, nenhum link", async () => {
    const warning = "Outra pessoa está nesta vaga agora.";
    const today = { label: "Verificação de serviços", path: "/verificacao-servicos?job=j-1" };
    const link = () => screen.queryByRole("link", { name: /Decidir em Verificação de serviços/ });
    await show(
      caseDetail({ stages: [caseStage({ signals: [caseSignal({ today: { ...today, warning } })] })] }),
    );
    expect(link()).toHaveAttribute("target", "_blank");
    expect(link()).toHaveAttribute("rel", "noopener");
    expect(link()).toHaveAttribute("href", "/verificacao-servicos?job=j-1");
    expect(link()).toHaveAccessibleDescription(warning);
    expect(
      screen.getByText(warning).compareDocumentPosition(link()!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    cleanup();
    qc.clear();
    await show(
      caseDetail({
        stages: [caseStage({ signals: [caseSignal({ today: { ...today, warning: null } })] })],
      }),
    );
    expect(link()).toBeInTheDocument();
    expect(screen.queryByText(warning)).toBeNull();
    expect(screen.getByText(/este caso se atualiza aqui em cerca de 2 minutos/)).toBeInTheDocument();
    cleanup();
    qc.clear();
    await show(caseDetail({ stages: [caseStage({ signals: [caseSignal({ today })] })] }));
    expect(link()).toBeNull();
    expect(
      screen.getByText("Confira na vaga quem está trabalhando antes de decidir."),
    ).toBeInTheDocument();
  });

  it("duas pendências abertas têm dois links; a fechada, nenhum; sem tela, a frase", async () => {
    await show(
      caseDetail({
        stages: [
          caseStage({
            nextStep: "Fale com o freelancer. Ele ainda não respondeu.",
            signals: [
              caseSignal(),
              caseSignal({
                id: "sig-2",
                today: { label: "Verificação de serviços", path: "/verificacao-servicos", warning: null },
              }),
              caseSignal({ id: "sig-3", today: null }),
              caseSignal({ id: "sig-4", state: "CLOSED", today: null }),
            ],
          }),
        ],
      }),
    );
    expect(screen.getAllByRole("link", { name: /Decidir em/ })).toHaveLength(2);
    expect(screen.getAllByText(/Esta parte ainda não tem tela/)).toHaveLength(1);
    expect(
      screen.getByText("Próximo passo: Fale com o freelancer. Ele ainda não respondeu."),
    ).toBeInTheDocument();
    expect(screen.getByText("Falta decidir")).toBeInTheDocument();
  });

  it("etapa sem permissão aparece travada com o motivo e sem link", async () => {
    await show(
      caseDetail({
        stages: [
          caseStage({
            stage: "MONEY",
            canDecide: false,
            blockedReason: "Só quem tem acesso ao Financeiro decide esta parte.",
          }),
        ],
      }),
    );
    expect(
      screen.getByText("Só quem tem acesso ao Financeiro decide esta parte."),
    ).toBeInTheDocument();
    expect(screen.getByText("Você pode ligar, anotar e pegar o caso.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Decidir em/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ir para a decisão" })).toBeNull();
    cleanup();
    qc.clear();
    // Em Dinheiro a própria frase da API já diz o que dá para fazer: uma vez só.
    const own = "Quem tem Financeiro resolve. Você pode ligar e anotar.";
    await show(
      caseDetail({ stages: [caseStage({ stage: "MONEY", canDecide: false, blockedReason: own })] }),
    );
    expect(screen.getByText(own)).toBeInTheDocument();
    expect(screen.queryByText("Você pode ligar, anotar e pegar o caso.")).toBeNull();
  });

  it("etapa resolvida é uma linha, com os detalhes dentro", async () => {
    await show(
      caseDetail({
        stages: [
          caseStage({
            stage: "MONEY",
            state: "DONE",
            signals: [
              caseSignal({ state: "CLOSED", today: null, outcomeLabel: "O Pix foi enviado" }),
            ],
          }),
        ],
      }),
    );
    const money = region("Dinheiro");
    expect(money).toHaveTextContent("Resolvida");
    expect(money).toHaveTextContent("O Pix foi enviado");
    expect(within(money).getByText("Ver detalhes").closest("details")).not.toHaveAttribute("open");
  });

  it("decisão em andamento: diz quem, esconde o link e relê", async () => {
    await show(
      caseDetail({
        pendingDecision: { at: "2026-12-29T17:02:00.000Z", byName: "Fulana", mine: false },
      }),
    );
    expect(
      screen.getByText(
        "Uma decisão está sendo aplicada desde 14h02, por Fulana. Esta tela se atualiza sozinha.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Decidir em/ })).toBeNull();
  });

  it("quem não se sabe: a faixa só aparece em caso de turno", async () => {
    // Sem pessoa, a API também manda o contato dela nulo: não é falta de acesso.
    const contacts = { person: null, company: { name: "Bar Exemplo", phone: "11933334444" } };
    await show(caseDetail({ case: { person: null, contacts } }));
    expect(screen.getByText("Ninguém identificado · Bar Exemplo")).toBeInTheDocument();
    expect(screen.getByText(/Não sabemos quem estava nesta vaga/)).toBeInTheDocument();
    expect(screen.queryByText("Seu acesso não mostra este telefone.")).toBeNull();
    expect(screen.getByRole("group", { name: "Contato com o freelancer" })).toBeInTheDocument();
    cleanup();
    qc.clear();
    await show(caseDetail({ case: { person: null, kind: "STAFFING" } }));
    expect(screen.queryByText(/Não sabemos quem estava nesta vaga/)).toBeNull();
    expect(screen.queryByRole("group", { name: "Contato com o freelancer" })).toBeNull();
  });

  it("falta de gente não tem pessoa: o topo mostra só a empresa, como a linha da lista", async () => {
    const stage = "STAFFING" as const;
    await show(caseDetail({ case: { person: null, kind: stage, stage } }));
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.nextElementSibling).toHaveTextContent(/^Bar Exemplo$/);
    expect(screen.queryByText(/Ninguém identificado/)).toBeNull();
    cleanup();
    qc.clear();
    // Sem empresa também, não sobra linha vazia.
    await show(caseDetail({ case: { person: null, company: null, kind: stage, stage } }));
    const next = screen.getByRole("heading", { level: 1 }).nextElementSibling;
    expect(next).not.toBeEmptyDOMElement();
  });

  it("histórico: texto apagado, de onde veio, dez primeiro e o aviso de corte", async () => {
    const [first, second, ...rest] = lines(12);
    await show(
      caseDetail({
        timeline: [
          { ...first, noteErased: true },
          { ...second, note: "Ligou <b>cedo</b> https://exemplo.test/link-comprido", origin: "QUEUE_CONTACT" },
          ...rest,
        ],
        timelineTruncated: true,
      }),
    );
    const history = region("Histórico");
    expect(history).toHaveTextContent("Texto removido: conta excluída.");
    expect(history).not.toHaveTextContent(/Fila/);
    const long = within(history).getByText(/"Ligou <b>cedo<\/b> https/);
    expect(long.className).toContain("[overflow-wrap:anywhere]");
    expect(within(history).getAllByRole("listitem")).toHaveLength(10);
    fireEvent.click(screen.getByRole("button", { name: "Ver o histórico inteiro (12)" }));
    expect(within(history).getAllByRole("listitem")).toHaveLength(12);
    expect(history).toHaveTextContent("Mostrando os 200 registros mais novos.");
  });

  it("anotar: guarda, limpa e diz; se falhar, o texto fica", async () => {
    await show(caseDetail());
    const field = screen.getByRole("textbox", { name: "Anotar" });
    const save = screen.getByRole("button", { name: "Guardar nota" });
    expect(save).toBeDisabled();
    api.addCaseNote.mockRejectedValueOnce(new AxiosError("caiu"));
    fireEvent.change(field, { target: { value: "  Liguei duas vezes.  " } });
    fireEvent.click(save);
    expect(await screen.findByText(/Não tivemos resposta/)).toBeInTheDocument();
    expect(field).toHaveValue("  Liguei duas vezes.  ");
    api.addCaseNote.mockResolvedValue(caseDetail());
    fireEvent.click(save);
    expect(await screen.findByText("Nota guardada.")).toBeInTheDocument();
    expect(api.addCaseNote).toHaveBeenLastCalledWith("caso-1", "Liguei duas vezes.");
    expect(field).toHaveValue("");
  });

  it("o botão da nota, desligado, diz o que falta", async () => {
    await show(caseDetail());
    const button = screen.getByRole("button", { name: "Guardar nota" });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription("Escreva a nota para guardar.");
    fireEvent.change(screen.getByRole("textbox", { name: "Anotar" }), { target: { value: "oi" } });
    expect(button).toBeEnabled();
    expect(button).not.toHaveAccessibleDescription();
    expect(screen.queryByText("Escreva a nota para guardar.")).toBeNull();
  });

  it("o rascunho da nota fica com o seu caso ao trocar de caso, e some depois de gravado", async () => {
    api.getCase.mockImplementation(async (id: string) => caseDetail({ case: { id } }));
    const tree = () => (
      <QueryClientProvider client={qc}>
        <NoteDraftsProvider>
          <CasePage />
        </NoteDraftsProvider>
      </QueryClientProvider>
    );
    const view = render(tree());
    const field = () => screen.findByRole("textbox", { name: "Anotar" });
    const goTo = (id: string) => {
      nav.id = id;
      view.rerender(tree());
    };
    fireEvent.change(await field(), { target: { value: "ligar de novo às 15h" } });
    goTo("caso-2");
    await waitFor(async () => expect(await field()).toHaveValue(""));
    goTo("caso-1");
    await waitFor(async () => expect(await field()).toHaveValue("ligar de novo às 15h"));

    api.addCaseNote.mockRejectedValueOnce(httpError(500));
    fireEvent.click(screen.getByRole("button", { name: "Guardar nota" }));
    await screen.findByRole("alert");
    goTo("caso-2");
    goTo("caso-1");
    await waitFor(async () => expect(await field()).toHaveValue("ligar de novo às 15h"));

    // Gravou depois de a pessoa já ter saído do caso: o rascunho some assim mesmo.
    let done: (value: CaseDetail) => void = () => {};
    api.addCaseNote.mockReturnValue(new Promise((resolve) => (done = resolve)));
    fireEvent.click(screen.getByRole("button", { name: "Guardar nota" }));
    goTo("caso-2");
    await act(async () => done(caseDetail()));
    goTo("caso-1");
    await waitFor(async () => expect(await field()).toHaveValue(""));
  });

  it("releitura não rouba o foco nem apaga a nota, e avisa o que se resolveu", async () => {
    qc.setQueryData([...CASE_LIST_KEY, { tab: "TO_DO" }], {
      pages: [casePage([caseItem(), caseItem({ id: "caso-2" })])],
      pageParams: [null],
    });
    await show(caseDetail());
    const field = screen.getByRole("textbox", { name: "Anotar" });
    field.focus();
    fireEvent.change(field, { target: { value: "rascunho" } });
    const link = screen.getByRole("link", { name: /Decidir em/ });
    link.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(link);
    const before = api.getCase.mock.calls.length;
    await comeBack();
    expect(api.getCase.mock.calls.length).toBeGreaterThan(before);
    expect(await screen.findByText(/Se você já decidiu, espere um pouco/)).toBeInTheDocument();

    api.getCase.mockResolvedValue(
      caseDetail({
        case: { tab: "CLOSED" },
        stages: [
          caseStage({
            state: "DONE",
            signals: [
              caseSignal({
                state: "CLOSED",
                today: null,
                outcomeLabel: "A presença foi confirmada",
              }),
            ],
          }),
        ],
      }),
    );
    await comeBack();
    expect(await screen.findByText(/Resolvido: A presença foi confirmada\./)).toBeInTheDocument();
    expect(screen.queryByText(/Se você já decidiu/)).toBeNull();
    expect(screen.getByRole("link", { name: "Próximo caso" })).toHaveAttribute(
      "href",
      "/casos/caso-2",
    );
    expect(field).toHaveValue("rascunho");
    expect(field).toHaveFocus();
  });

  it("pegar um caso sem dono", async () => {
    await show(caseDetail());
    api.assumeCase.mockResolvedValue(
      caseDetail({ case: { owner: { adminId: "adm-1", name: "Bruna" } } }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Pegar para mim" }));
    expect(await screen.findByText("Este caso está com você.")).toBeInTheDocument();
    expect(api.assumeCase).toHaveBeenCalledWith("caso-1", false);
    expect(screen.queryByRole("button", { name: "Pegar para mim" })).toBeNull();
  });

  it("pegar de outra pessoa pergunta antes e diz desde quando", async () => {
    await show(
      caseDetail({
        case: { owner: { adminId: "adm-2", name: "Fulana" } },
        timeline: [{ ...lines(1)[0], at: new Date().toISOString(), text: "pegou o caso" }],
      }),
    );
    expect(screen.getByText(/Com Fulana desde \d\dh\d\d/)).toBeInTheDocument();
    api.assumeCase.mockResolvedValue(caseDetail());
    fireEvent.click(screen.getByRole("button", { name: "Pegar de Fulana" }));
    expect(screen.getByText(/Quem está com o caso não recebe aviso/)).toBeInTheDocument();
    expect(api.assumeCase).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Deixar como está" }));
    expect(screen.queryByText(/Quem está com o caso não recebe aviso/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pegar de Fulana" }));
    fireEvent.click(screen.getByRole("button", { name: "Pegar de Fulana" }));
    await waitFor(() => expect(api.assumeCase).toHaveBeenCalledWith("caso-1", true));
  });

  it("409 ao pegar mostra o nome de quem pegou antes", async () => {
    await show(caseDetail());
    api.assumeCase.mockRejectedValue(
      httpError(409, "CASE_ALREADY_ASSUMED", { ownerName: "Fulana" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Pegar para mim" }));
    expect(
      await screen.findByText(/Fulana já está com este caso desde 14h05\. Quem está com o caso não recebe aviso/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pegar de Fulana" })).toBeInTheDocument();
  });

  /** O navegador tira o foco do botão desligado; o jsdom não faz isso sozinho. */
  const pressAndLoseFocus = (name: string) => {
    const button = screen.getByRole("button", { name });
    button.focus();
    fireEvent.click(button);
    document.body.tabIndex = -1;
    document.body.focus();
    return button;
  };

  it("pegar: ao terminar, o foco vai para o título", async () => {
    await show(caseDetail());
    api.assumeCase.mockResolvedValue(caseDetail({ case: { owner: { adminId: "adm-1", name: "Bruna" } } }));
    pressAndLoseFocus("Pegar para mim");
    await screen.findByText("Este caso está com você.");
    expect(await title()).toHaveFocus();
    document.body.removeAttribute("tabindex");
  });

  it("pegar que falha: o foco volta ao botão; no 409, sem o botão, vai para o título", async () => {
    await show(caseDetail());
    api.assumeCase.mockRejectedValueOnce(httpError(500));
    const button = pressAndLoseFocus("Pegar para mim");
    await screen.findByRole("alert");
    expect(button).toHaveFocus();

    api.assumeCase.mockRejectedValueOnce(
      httpError(409, "CASE_ALREADY_ASSUMED", { ownerName: "Fulana" }),
    );
    pressAndLoseFocus("Pegar para mim");
    await screen.findByRole("button", { name: "Pegar de Fulana" });
    expect(await title()).toHaveFocus();
    document.body.removeAttribute("tabindex");
  });

  it("gravação que valeu atualiza só a linha; se saiu da situação, ela some", async () => {
    const key = [...CASE_LIST_KEY, { tab: "TO_DO", legacy: false }];
    qc.setQueryData(key, {
      pages: [casePage([caseItem(), caseItem({ id: "caso-2" })], { total: 9 })],
      pageParams: [null],
    });
    const pages = () => qc.getQueryData<{ pages: ReturnType<typeof casePage>[] }>(key)!.pages;
    await show(caseDetail());
    api.addCaseNote.mockResolvedValue(caseDetail({ case: { reason: "Novo motivo" } }));
    const field = screen.getByRole("textbox", { name: "Anotar" });
    const save = async () => {
      fireEvent.change(field, { target: { value: "x" } });
      fireEvent.click(screen.getByRole("button", { name: "Guardar nota" }));
      await waitFor(() => expect(field).toHaveValue(""));
    };
    await save();
    expect(pages()[0].items.map((i) => i.reason)).toEqual([
      "Novo motivo",
      "O freelancer não respondeu",
    ]);
    expect(pages()[0].items[0]).not.toHaveProperty("contacts");
    api.addCaseNote.mockResolvedValue(caseDetail({ case: { tab: "CLOSED" } }));
    await save();
    expect(pages()[0].items.map((i) => i.id)).toEqual(["caso-2"]);
    expect(pages()[0].meta.total).toBe(8);
  });

  it("enquanto carrega, o título vem da linha da lista", async () => {
    qc.setQueryData([...CASE_LIST_KEY, { tab: "TO_DO" }], {
      pages: [casePage()],
      pageParams: [null],
    });
    api.getCase.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(screen.getByLabelText("Carregando o caso")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Faltou ou não?");
    expect(screen.getByText("Freelancer Exemplo · Bar Exemplo")).toBeInTheDocument();
  });

  it("caso que não existe e endereço estranho (sem chamar a API)", async () => {
    api.getCase.mockRejectedValue(httpError(404, "CASE_NOT_FOUND"));
    renderPage();
    expect(await screen.findByText("Não achamos este caso, ou ele é de uma área que você não acessa.")).toBeInTheDocument();
    cleanup();
    qc.clear();
    api.getCase.mockClear();
    nav.id = "<x>";
    renderPage();
    expect(screen.getByText("Não achamos este caso, ou ele é de uma área que você não acessa.")).toBeInTheDocument();
    expect(api.getCase).not.toHaveBeenCalled();
  });

  it("caso que não existe tem título, e ele recebe o foco", async () => {
    api.getCase.mockRejectedValue(httpError(404, "CASE_NOT_FOUND"));
    renderPage();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Não achamos este caso, ou ele é de uma área que você não acessa." }),
    ).toHaveFocus();
    expect(screen.getByText("Peça a quem mandou o link ou volte para a lista.")).toBeInTheDocument();
  });

  it("Central desligada mostra o aviso", async () => {
    api.getCase.mockRejectedValue(httpError(404, "FEATURE_DISABLED"));
    renderPage();
    expect(await screen.findByText("A aba Casos ainda não está ligada.")).toBeInTheDocument();
  });

  it("erro sem nada na tela tenta de novo; erro ao reler mantém o caso", async () => {
    api.getCase.mockRejectedValueOnce(new AxiosError("caiu")).mockResolvedValue(caseDetail());
    renderPage();
    expect(await screen.findByText(/Não conseguimos abrir o caso/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await title();
    api.getCase.mockRejectedValue(new AxiosError("caiu"));
    await comeBack();
    expect(
      await screen.findByText(/Não conseguimos atualizar\. Você está vendo o caso de/),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Faltou ou não?");
  });

  it("resposta fora do formato não manda conferir a conexão", async () => {
    api.getCase.mockRejectedValue(new ZodError([]));
    renderPage();
    expect(
      await screen.findByText("Não conseguimos ler este caso. Avise quem cuida do sistema."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/conexão/)).toBeNull();
    expect(screen.getByRole("link", { name: "Voltar para a lista" })).toHaveAttribute("href", "/casos");
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it("fonte parada aparece acima das etapas", async () => {
    await show(
      caseDetail({
        sources: [
          { source: "WITHDRAWAL", state: "STALE", lastOkAt: null, label: "Saque: não atualiza." },
        ],
      }),
    );
    expect(screen.getByText(/^Saque: não atualiza\. Pode faltar alguma coisa neste caso/)).toBeInTheDocument();
  });

  it("fechado diz por quê e deixa anotar", async () => {
    await show(
      caseDetail({
        case: {
          tab: "CLOSED",
          closed: {
            at: "2026-12-29T17:05:00.000Z",
            by: "SYSTEM",
            adminName: null,
            label: "Fechou porque a falta foi confirmada",
          },
        },
      }),
    );
    expect(screen.getByText(/Fechou porque a falta foi confirmada/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Anotar" })).toBeInTheDocument();
  });
});

describe("o caso depois da revisão de tela", () => {
  const todo = { nextAction: "Ligue para os dois e marque se ele foi", waited: "Esperando há 2 dias" };

  it("o que fazer agora vem do alto, com atalho para a decisão", async () => {
    await show(caseDetail({ case: { ...todo, also: "Também espera conversa" } }));
    expect(screen.getByText(todo.nextAction)).toBeInTheDocument();
    expect(screen.getByText("Também espera conversa")).toBeInTheDocument();
    expect(screen.getByText(/^Esperando há 2 dias$/)).toBeInTheDocument();
    const go = screen.getByRole("button", { name: "Ir para a decisão" });
    expect(go.className).toContain("bg-[#1d1d1b]");
    expect(screen.getByRole("button", { name: "Pegar para mim" }).className).not.toContain(
      "bg-[#1d1d1b]",
    );
    fireEvent.click(go);
    expect(screen.getByRole("heading", { level: 2, name: "Presença" })).toHaveFocus();
  });

  it("com o sistema cuidando ou esperando resposta, não há decisão para onde ir", async () => {
    await show(caseDetail({ case: { ...todo, tab: "WATCHING" }, stages: [caseStage({ state: "WATCHING" })] }));
    expect(screen.queryByRole("button", { name: "Ir para a decisão" })).toBeNull();
  });

  it("caso resolvido não manda fazer nada nem oferece Pegar", async () => {
    const closed = {
      at: "2026-12-29T17:05:00.000Z",
      by: "ADMIN" as const,
      adminName: "Bruna",
      label: "Fechou porque a pessoa recebeu advertência",
    };
    await show(
      caseDetail({ case: { ...todo, tab: "CLOSED", closed }, stages: [caseStage({ state: "DONE" })] }),
    );
    expect(screen.queryByText(todo.nextAction)).toBeNull();
    expect(screen.queryByRole("button", { name: /Pegar|Ir para a decisão/ })).toBeNull();
    expect(screen.queryByText(/Sem responsável/)).toBeNull();
    cleanup();
    qc.clear();
    const owner = { adminId: "adm-2", name: "Fulana" };
    await show(caseDetail({ case: { tab: "CLOSED", closed, owner } }));
    expect(screen.queryByRole("button", { name: /Pegar/ })).toBeNull();
  });

  it("a aba do navegador leva o nome do caso, e volta ao que era", async () => {
    document.title = "Freela Admin";
    const view = await show(caseDetail());
    expect(document.title).toBe("Faltou ou não? Garçom, 28/12, 18h · Freelancer Exemplo · Casos");
    view.unmount();
    expect(document.title).toBe("Freela Admin");
  });

  it("conversa: o título é o assunto, com quem pediu, e a mensagem vem antes do contato", async () => {
    await show(
      caseDetail({
        case: {
          kind: "CONVERSATION",
          stage: "CONVERSATION",
          title: "Pedido de suporte",
          person: null,
          request: { subject: "Não recebi o pagamento de sábado", from: "COMPANY", name: "Rita" },
        },
        stages: [caseStage({ stage: "CONVERSATION" })],
      }),
    );
    const title = screen.getByRole("heading", { level: 1, name: "Não recebi o pagamento de sábado" });
    expect(title.nextElementSibling).toHaveTextContent("Empresa · Bar Exemplo · Rita");
    expect(document.body).not.toHaveTextContent(/Ninguém identificado|Nada registrado\.|O que cada lado disse/);
    const talk = region("Conversas");
    const contact = region("Contato");
    expect(talk.compareDocumentPosition(contact) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("link comprido no texto da empresa quebra, em vez de alargar a tela", async () => {
    const text = `Escreveu: "https://exemplo.test/${"a".repeat(120)}"`;
    await show(caseDetail({ facts: [{ side: "COMPANY", text, at: null, known: true }] }));
    const line = screen.getByText(text);
    expect(line.className).toContain("[overflow-wrap:anywhere]");
    const block = line.closest("div")!;
    expect(block.className).toContain("min-w-0");
    expect(block.parentElement!.className).toMatch(/\bgrid-cols-1\b/);
    // Nada do sistema: o bloco dele não aparece vazio.
    expect(screen.queryByRole("heading", { name: "Sistema" })).toBeNull();
  });

  it("o contato registrado aparece no lado de quem falou", async () => {
    const said = (id: string, text: string) => ({ ...lines(1)[0], id, text });
    await show(
      caseDetail({
        facts: [{ side: "PROVIDER", text: "Não respondeu", at: null, known: false }],
        timeline: [
          said("c-2", "falou com a empresa por telefone: vai retornar"),
          said("c-1", "ligou para a empresa e não atenderam"),
        ],
      }),
    );
    const facts = region("O que cada lado disse");
    expect(facts).toHaveTextContent(/Fulana falou com a empresa por telefone: vai retornar/);
    expect(facts).not.toHaveTextContent("ligou para a empresa");
    expect(facts).not.toHaveTextContent("Nada registrado.");
  });

  it("Ligar e os botões de contato têm espaço entre eles", async () => {
    await show(quickDetail());
    const group = screen.getByRole("group", { name: "Contato com a empresa" });
    const call = within(group).getByRole("link", { name: /^Ligar/ });
    expect(call.parentElement!.className).toMatch(/flex-wrap.*gap-2/);
    expect(call.parentElement).toContainElement(
      within(group).getByRole("button", { name: "Falei por telefone" }),
    );
  });

  it("a conferência de uma decisão diz o que falta e leva ao Financeiro", async () => {
    await show(
      caseDetail({
        stages: [
          caseStage({
            nextStep: "Veja no Financeiro por que o pagamento não saiu",
            signals: [
              caseSignal({
                source: "EFFECT_CHECK",
                label: "O pagamento do freelancer não saiu",
                today: { label: "Financeiro", path: "/financeiro", warning: null },
              }),
            ],
            choices: [
              caseChoice({
                choice: "EFFECT_REVIEWED",
                label: "Marcar como conferido",
                confirmLabel: "Marcar como conferido",
                amountInCents: null,
              }),
            ],
          }),
        ],
      }),
    );
    const presence = region("Presença");
    expect(presence).toHaveTextContent("O pagamento do freelancer não saiu");
    expect(
      within(presence).getByRole("link", { name: "Ver no Financeiro (abre em outra aba)" }),
    ).toHaveAttribute("href", "/financeiro");
    expect(presence).not.toHaveTextContent("Depois de decidir lá");
  });
});
