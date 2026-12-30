import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  caseChoice,
  caseDetail,
  caseSignal,
  caseStage,
} from "@/modules/admin/application/cases.test-fixtures";
import type { CaseDetail } from "@/modules/admin/infrastructure/cases-api";

const api = vi.hoisted(() => ({
  getCase: vi.fn(),
  decideCase: vi.fn(),
  assumeCase: vi.fn(),
  registerCaseContact: vi.fn(),
  addCaseNote: vi.fn(),
  listCases: vi.fn(),
  getCaseCounts: vi.fn(),
}));
const conversation = vi.hoisted(() => ({
  useSupportRequest: vi.fn(),
}));
vi.mock("@/modules/admin/infrastructure/cases-api", () => ({ ...api, CASE_PAGE_SIZE: 50 }));
// As ferramentas da Fila têm teste próprio (ferramentas.test.tsx): aqui ficam carregando.
vi.mock("@/modules/admin/infrastructure/support-cases-api", () => ({
  getSupportCase: () => new Promise(() => {}),
}));
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "caso-1" }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ user: { id: "adm-1", name: "Bruna" }, hasPermission: () => true }),
}));
vi.mock("@/modules/admin/application/use-support-requests", () => ({
  useSupportRequestsEnabled: () => ({ enabled: false, isLoading: false }),
  useSupportRequest: conversation.useSupportRequest,
}));

import CasePage from "../[id]/page";

const effects = {
  money: "Sai um Pix de R$ 120,00 para a chave cadastrada.",
  penalty: "Nenhuma.",
  notice: "Nenhum aviso sai agora.",
  undo: "Não tem volta.",
};
const retry = (over: Parameters<typeof caseChoice>[0] = {}) =>
  caseChoice({
    choice: "RETRY_WITHDRAWAL",
    signalId: "saq-1",
    label: "Reenviar o saque",
    confirmLabel: "Reenviar R$ 120,00",
    amountInCents: 12000,
    effects,
    ...over,
  });
const finance = { label: "Financeiro", path: "/financeiro?aba=pagamentos-aos-freelancers", warning: null };
const withdrawal = caseSignal({
  id: "saq-1",
  source: "WITHDRAWAL",
  sourceId: "rep-1",
  label: "O Pix do saque falhou",
  today: finance,
});
const money = (over: Parameters<typeof caseStage>[0] = {}) =>
  caseStage({ stage: "MONEY", signals: [withdrawal], choices: [retry()], ...over });

const noteSignal = (id: string, openedAt: string) =>
  caseSignal({
    id,
    source: "FISCAL_NOTE",
    sourceId: id,
    label: "A prefeitura recusou a nota fiscal",
    openedAt,
    today: { label: "Financeiro", path: "/financeiro?aba=notas-fiscais&recusadas=todas", warning: null },
  });
const reissue = (signalId: string, amount: string, over: Parameters<typeof caseChoice>[0] = {}) =>
  caseChoice({
    choice: "REISSUE_NOTE",
    signalId,
    label: "Reemitir a nota",
    confirmLabel: `Reemitir a nota de R$ ${amount}`,
    amountInCents: Number(amount.replace(",", "")),
    effects: { ...effects, money: `A nota de R$ ${amount} é pedida de novo.` },
    ...over,
  });

const chat = caseSignal({
  id: "conv-1",
  source: "SUPPORT_REQUEST",
  sourceId: "sol-1",
  label: "Pedido sem resposta",
  today: { label: "Solicitações", path: "/fila-do-suporte/solicitacoes/sol-1", warning: null },
});
const talk = (choice: string, label: string, confirmLabel: string) =>
  caseChoice({
    choice,
    signalId: "conv-1",
    label,
    confirmLabel,
    amountInCents: null,
    effects: {
      money: "Nada muda no dinheiro.",
      penalty: "Nenhuma.",
      notice: "Aviso.",
      undo: "Não tem volta.",
    },
  });
const talks = [
  talk("REQUEST_REPLY", "Responder", "Enviar para Ana Souza"),
  talk("REQUEST_CLOSE", "Encerrar a conversa", "Encerrar a conversa"),
];
const chatStage = (over: Parameters<typeof caseStage>[0] = {}) =>
  caseStage({ stage: "CONVERSATION", signals: [chat], choices: talks, ...over });
const thread = {
  request: { id: "sol-1", status: "OPEN" },
  requester: { name: "Ana Souza" },
  messages: [
    {
      id: "m1",
      senderKind: "REQUESTER",
      content: "Não recebi o meu pagamento.",
      createdAt: "2026-12-28T12:00:00.000Z",
      attachments: [],
    },
  ],
};

const detail = (stage: CaseDetail["stages"][number]) =>
  caseDetail({
    case: { stage: stage.stage, person: null, contacts: { person: null, company: null } },
    stages: [stage],
  });

const answered = {
  outcome: {
    result: "CONFIRMED",
    replayed: false,
    effects: [{ ok: true, text: "Feito." }],
    message: "Feito.",
  },
  detail: null,
};
const httpError = (status: number, code: string) =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message: "Frase da API." } },
  });

let qc: QueryClient;
const show = async (data: CaseDetail) => {
  api.getCase.mockResolvedValue(data);
  render(
    <QueryClientProvider client={qc}>
      <CasePage />
    </QueryClientProvider>,
  );
  await screen.findByRole("textbox", { name: "Anotar" });
};
const radio = (name: string) => screen.getByRole("radio", { name });
const box = (name: string) => screen.queryByRole("textbox", { name });
const messageBox = () => box("Mensagem para Ana Souza");
const noteBox = () => box("O que você conferiu?");
const write = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const sent = () => api.decideCase.mock.calls[0][1];
const financeLink = () =>
  screen.queryByRole("link", { name: "Resolva no Financeiro (abre em outra aba)" });
const NOT_SENT = /Conferi na Woovi que ele não saiu/;

beforeEach(() => {
  qc = new QueryClient();
  Object.values(api).forEach((fn) => fn.mockReset());
  api.decideCase.mockResolvedValue(answered);
  conversation.useSupportRequest.mockReset();
  conversation.useSupportRequest.mockReturnValue({ data: thread, isError: false });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Dinheiro (fatia 7b)", () => {
  it("reenviar o saque: botão com o valor e o motivo no envio", async () => {
    await show(detail(money()));
    expect(screen.getByRole("group", { name: "O que fazer com o saque?" })).toBeInTheDocument();
    fireEvent.click(radio("Reenviar o saque"));
    expect(screen.queryByRole("checkbox")).toBeNull();
    write(noteBox()!, "Conferi a chave.");
    click("Reenviar R$ 120,00");
    await waitFor(() => expect(api.decideCase).toHaveBeenCalledTimes(1));
    expect(sent()).toMatchObject({
      stage: "MONEY",
      choice: "RETRY_WITHDRAWAL",
      signalId: "saq-1",
      shownAmountInCents: 12000,
    });
    expect(sent().details).toBeUndefined();
  });

  it("saque sem resposta: a caixa é obrigatória", async () => {
    await show(detail(money({ choices: [retry({ fields: ["WITHDRAWAL_NOT_SENT"] })] })));
    fireEvent.click(radio("Reenviar o saque"));
    write(noteBox()!, "Conferi na Woovi.");
    expect(button("Confirme que o saque não saiu")).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: NOT_SENT }));
    click("Reenviar R$ 120,00");
    await waitFor(() => expect(api.decideCase).toHaveBeenCalledTimes(1));
    expect(sent().details).toEqual({ withdrawalNotSentConfirmed: true });
  });

  it("sem resposta da API, a caixa trava junto com o resto", async () => {
    api.decideCase.mockRejectedValue(new AxiosError("caiu"));
    await show(detail(money({ choices: [retry({ fields: ["WITHDRAWAL_NOT_SENT"] })] })));
    fireEvent.click(radio("Reenviar o saque"));
    write(noteBox()!, "Conferi na Woovi.");
    fireEvent.click(screen.getByRole("checkbox", { name: NOT_SENT }));
    click("Reenviar R$ 120,00");
    await screen.findByRole("button", { name: "Tentar de novo" });
    expect(screen.getByRole("checkbox", { name: NOT_SENT })).toBeDisabled();
    expect(financeLink()).toBeNull();
  });

  it("o que só existe no Financeiro fica por link", async () => {
    await show(detail(money()));
    expect(
      screen.getByText(/A chave Pix mudou, o saque já saiu ou você pagou por fora\?/),
    ).toBeInTheDocument();
    expect(financeLink()).toHaveAttribute("href", finance.path);
    expect(financeLink()).toHaveAttribute("target", "_blank");
    expect(screen.getAllByRole("radio")).toHaveLength(1);
  });

  it("nota não tem a frase do saque", async () => {
    await show(
      detail(
        money({
          signals: [noteSignal("n-1", "2026-12-20T12:00:00.000Z")],
          choices: [reissue("n-1", "10,00")],
        }),
      ),
    );
    expect(financeLink()).toBeNull();
  });

  it("uma pergunta por nota, uma por vez, com a data de cada uma", async () => {
    await show(
      detail(
        money({
          signals: [
            noteSignal("n-1", "2026-12-20T12:00:00.000Z"),
            noteSignal("n-2", "2026-12-21T12:00:00.000Z"),
          ],
          choices: [reissue("n-1", "10,00"), reissue("n-2", "20,00")],
        }),
      ),
    );
    const group = () => screen.getByRole("group", { name: "O que fazer com a nota?" });
    expect(within(group()).getByText(/recusou a nota fiscal · 20\/12/)).toBeInTheDocument();
    fireEvent.click(radio("Reemitir a nota"));
    expect(button("Reemitir a nota de R$ 10,00")).toBeInTheDocument();
    // A mesma pergunta duas vezes: o botão diz de qual nota é a outra.
    fireEvent.click(button(/^O que fazer com a nota\? .*21\/12/));
    expect(within(group()).getByText(/recusou a nota fiscal · 21\/12/)).toBeInTheDocument();
    expect(radio("Reemitir a nota")).not.toBeChecked();
    fireEvent.click(radio("Reemitir a nota"));
    expect(button("Reemitir a nota de R$ 20,00")).toBeInTheDocument();
  });

  it("nota de mensalidade vem travada com o motivo da API", async () => {
    const reason = "Nota de mensalidade não tem reemissão.";
    await show(
      detail(
        money({
          signals: [noteSignal("n-1", "2026-12-20T12:00:00.000Z")],
          choices: [reissue("n-1", "10,00", { enabled: false, disabledReason: reason })],
        }),
      ),
    );
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });

  it("sem FINANCE, a etapa é só leitura", async () => {
    const reason = "Só quem tem acesso ao Financeiro decide esta parte.";
    await show(
      detail(
        money({
          canDecide: false,
          blockedReason: reason,
          signals: [{ ...withdrawal, today: null }],
          choices: [],
        }),
      ),
    );
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(financeLink()).toBeNull();
  });
});

describe("Conversas (fatia 7b)", () => {
  it("as mensagens vêm antes da resposta", async () => {
    await show(detail(chatStage()));
    expect(conversation.useSupportRequest).toHaveBeenCalledWith("sol-1", true);
    const message = screen.getByText("Não recebi o meu pagamento.");
    expect(
      message.compareDocumentPosition(
        screen.getByRole("group", { name: "O que fazer com este pedido?" }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('a resposta usa "Mensagem para …", sem atalhos, e uma letra basta', async () => {
    await show(detail(chatStage()));
    fireEvent.click(radio("Responder"));
    expect(noteBox()).toBeNull();
    expect(screen.getByText("Ana Souza vai ler esta mensagem no Freela.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Falei com a empresa" })).toBeNull();
    click("Enviar para Ana Souza");
    expect(screen.getByText("Escreva a mensagem.")).toBeInTheDocument();
    write(messageBox()!, "  Ok  ");
    click("Enviar para Ana Souza");
    await waitFor(() => expect(api.decideCase).toHaveBeenCalledTimes(1));
    expect(sent()).toMatchObject({ choice: "REQUEST_REPLY", note: "Ok" });
    expect(await screen.findByRole("heading", { name: "Pronto" })).toBeInTheDocument();
  });

  it("para mandar foto, o link é o de Solicitações", async () => {
    await show(detail(chatStage()));
    fireEvent.click(radio("Responder"));
    expect(screen.getByText(/Para mandar foto, responda em Solicitações\./)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Abrir em Solicitações (abre em outra aba)" }),
    ).toHaveAttribute("href", "/fila-do-suporte/solicitacoes/sol-1");
  });

  it("trocar de opção mostra o outro campo vazio, avisa que o texto ficou guardado e deixa voltar", async () => {
    await show(detail(chatStage()));
    const kept = "O que você escreveu ficou guardado na outra opção.";
    fireEvent.click(radio("Encerrar a conversa"));
    write(noteBox()!, "Texto só da equipe.");
    fireEvent.click(radio("Responder"));
    expect(messageBox()).toHaveValue("");
    expect(screen.getByText(kept)).toBeInTheDocument();
    click("Trazer de volta para lá");
    expect(radio("Encerrar a conversa")).toBeChecked();
    expect(noteBox()).toHaveValue("Texto só da equipe.");
    expect(screen.queryByText(kept)).toBeNull();
    expect(api.decideCase).not.toHaveBeenCalled();
  });

  it("encerrar usa o campo interno de sempre", async () => {
    await show(detail(chatStage()));
    fireEvent.click(radio("Encerrar a conversa"));
    write(noteBox()!, "Resolvido por telefone.");
    click("Encerrar a conversa");
    await waitFor(() => expect(sent().note).toBe("Resolvido por telefone."));
  });

  it("depois de um 409, o texto interno não passa para a mensagem", async () => {
    api.decideCase.mockRejectedValue(httpError(409, "CASE_CHOICE_BLOCKED"));
    await show(detail(chatStage()));
    fireEvent.click(radio("Encerrar a conversa"));
    write(noteBox()!, "Texto só da equipe.");
    click("Encerrar a conversa");
    fireEvent.click(await screen.findByRole("button", { name: "Ver como ficou" }));
    await waitFor(() => expect(radio("Responder")).not.toBeChecked());
    await waitFor(() => expect(radio("Responder")).toBeEnabled());
    fireEvent.click(radio("Responder"));
    expect(messageBox()).toHaveValue("");
  });

  it.each([
    ["carregando", { data: undefined, isError: false }, "Carregando as mensagens…"],
    [
      "erro",
      { data: undefined, isError: true },
      "Não conseguimos mostrar as mensagens. Abra em Solicitações.",
    ],
  ])("conversa %s: a resposta fica travada, encerrar não", async (_, result, reason) => {
    conversation.useSupportRequest.mockReturnValue(result);
    await show(detail(chatStage()));
    expect(radio("Responder")).toBeDisabled();
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(radio("Encerrar a conversa")).toBeEnabled();
    expect(
      screen.getByRole("link", { name: "Abrir em Solicitações (abre em outra aba)" }),
    ).toHaveAttribute("href", "/fila-do-suporte/solicitacoes/sol-1");
  });

  it("sem JOBS, não busca a conversa", async () => {
    await show(
      detail(
        chatStage({ canDecide: false, blockedReason: "Só Vagas.", choices: [], signals: [chat] }),
      ),
    );
    expect(conversation.useSupportRequest).not.toHaveBeenCalled();
  });

  it("sem resposta, tentar de novo manda o mesmo código: a mensagem sai uma vez", async () => {
    api.decideCase.mockRejectedValueOnce(new AxiosError("caiu"));
    await show(detail(chatStage()));
    fireEvent.click(radio("Responder"));
    write(messageBox()!, "Já conferimos.");
    click("Enviar para Ana Souza");
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(api.decideCase).toHaveBeenCalledTimes(2));
    expect(api.decideCase.mock.calls[1][1]).toEqual(sent());
  });

  it("respondeu: a conversa de Solicitações é lida de novo", async () => {
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    await show(detail(chatStage()));
    fireEvent.click(radio("Responder"));
    write(messageBox()!, "Já conferimos.");
    click("Enviar para Ana Souza");
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["admin", "support-requests"] }),
    );
  });
});

/** Como vai ao ar: `CASES_DECIDE_MONEY` desligada. */
describe("chave desligada", () => {
  const off = (label: string, path: string | null) => ({
    enabled: false,
    disabledReason: `Por enquanto, decida em ${label}.`,
    disabledPath: path,
  });
  const financeLinks = () =>
    screen.queryAllByRole("link", { name: /(Decidir em Financeiro|Resolva no Financeiro|Decidir lá)/ });

  it("saque travado: um link só para o Financeiro, e nada é enviado", async () => {
    await show(detail(money({ choices: [retry(off("Financeiro", finance.path))] })));
    expect(financeLinks()).toHaveLength(1);
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(api.decideCase).not.toHaveBeenCalled();
  });

  it("conversa travada: o link para Solicitações, sem buscar as mensagens", async () => {
    const path = "/fila-do-suporte/solicitacoes/sol-1";
    const choices = talks.map((c) => ({ ...c, ...off("Solicitações", path) }));
    await show(detail(chatStage({ choices })));
    expect(screen.getByRole("link", { name: /Decidir em Solicitações/ })).toBeInTheDocument();
    expect(screen.queryByText("Não recebi o meu pagamento.")).toBeNull();
    expect(conversation.useSupportRequest).not.toHaveBeenCalledWith("sol-1", true);
  });

  // Regra 9.6 (fatia 4b): se alguma resposta não tem para onde ir, a etapa não oferece atalho
  // nenhum. A nota de mensalidade vem da API sem caminho e leva junto o link das outras notas.
  it("nota de mensalidade junto de outra: a etapa fica sem atalho", async () => {
    await show(
      detail(
        money({
          signals: [
            noteSignal("n-1", "2026-12-20T12:00:00.000Z"),
            noteSignal("n-2", "2026-12-21T12:00:00.000Z"),
          ],
          choices: [
            reissue("n-1", "10,00", off("Financeiro", null)),
            reissue("n-2", "20,00", off("Financeiro", "/financeiro?aba=notas-fiscais")),
          ],
        }),
      ),
    );
    expect(financeLinks()).toHaveLength(0);
  });
});
