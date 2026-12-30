import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  decideCase: vi.fn(),
  assumeCase: vi.fn(),
  registerCaseContact: vi.fn(),
  addCaseNote: vi.fn(),
  listCases: vi.fn(),
  getCaseCounts: vi.fn(),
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
}));

import CasePage from "../[id]/page";

const httpError = (status: number, code?: string, message = "Frase da API.") =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: code ? { error: { code, message } } : {},
  });

const faltou = caseChoice();
const compareceu = caseChoice({
  choice: "ATTENDED",
  label: "Compareceu",
  confirmLabel: "Confirmar presença e pagar R$ 120,00",
  amountInCents: 12000,
  effects: {
    money: "O freelancer recebe R$ 120,00.",
    penalty: "Nenhuma.",
    notice: "Os dois recebem o aviso de serviço concluído.",
    undo: "Não tem volta.",
  },
});
const detail = (over: Parameters<typeof caseDetail>[0] = {}) =>
  caseDetail({ stages: [caseStage({ choices: [compareceu, faltou] })], ...over });
const answered = (over: Record<string, unknown> = {}, next: CaseDetail | null = null) => ({
  outcome: {
    result: "CONFIRMED",
    replayed: false,
    effects: [{ ok: true, text: "A falta foi registrada." }],
    message: "A falta foi registrada.",
    ...over,
  },
  detail: next,
});

let qc: QueryClient;
const show = async (data: CaseDetail = detail()) => {
  api.getCase.mockResolvedValue(data);
  render(
    <QueryClientProvider client={qc}>
      <CasePage />
    </QueryClientProvider>,
  );
  await screen.findByRole("textbox", { name: "Anotar" });
};
const radio = (name: string) => screen.getByRole("radio", { name });
const note = () => screen.getByRole("textbox", { name: "O que você conferiu?" });
const write = (text = "Falei com a empresa.") =>
  fireEvent.change(note(), { target: { value: text } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const confirm = () => click(faltou.confirmLabel);
const fill = () => {
  fireEvent.click(radio("Faltou"));
  write();
};
const sentBody = (i = 0) => api.decideCase.mock.calls[i][1];
const comeBack = async () => {
  await act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
};
const online = (value: boolean) =>
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(value);

const scrolled = vi.fn();
beforeEach(() => {
  scrolled.mockReset();
  Element.prototype.scrollIntoView = scrolled;
  qc = new QueryClient();
  Object.values(api).forEach((fn) => fn.mockReset());
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  focusManager.setFocused(undefined);
});

describe("decidir Presença (fatia 4b)", () => {
  it("nada vem marcado, e os textos do efeito são os da API", async () => {
    await show();
    expect(screen.getByRole("group", { name: "O freelancer foi?" })).toBeInTheDocument();
    for (const r of screen.getAllByRole("radio")) expect(r).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Escolha uma resposta" })).toBeDisabled();
    expect(radio("Faltou")).toHaveAccessibleDescription(
      `Dinheiro: ${faltou.effects.money} Punição: ${faltou.effects.penalty}`,
    );
    expect(screen.queryByText(/Tem volta\?/)).toBeNull();
    expect(screen.queryByRole("link", { name: /Decidir em/ })).toBeNull();

    fireEvent.click(radio("Faltou"));
    expect(screen.getByText(/Tem volta\?/).parentElement).toHaveTextContent(faltou.effects.undo);
    const button = screen.getByRole("button", { name: faltou.confirmLabel });
    expect(button.className).toContain("bg-red-600");
    fireEvent.click(radio("Compareceu"));
    expect(
      screen.getByRole("button", { name: compareceu.confirmLabel }).className,
    ).toContain("bg-[#1d1d1b]");
  });

  it("uma opção só também não vem marcada", async () => {
    await show(detail({ stages: [caseStage({ choices: [faltou] })] }));
    expect(radio("Faltou")).not.toBeChecked();
  });

  it("texto curto não é enviado e o foco vai para o campo", async () => {
    await show();
    fireEvent.click(radio("Faltou"));
    write("  curto  ");
    confirm();
    expect(screen.getByText("Escreva pelo menos 10 letras. Faltam 5.")).toBeInTheDocument();
    // Sem isto o navegador mostra o balão dele, no idioma dele, e a frase da tela não aparece.
    expect(note().closest("form")).toHaveAttribute("novalidate");
    expect(note()).toHaveFocus();
    write("nove  let");
    confirm();
    expect(screen.getByText("Escreva pelo menos 10 letras. Falta 1.")).toBeInTheDocument();
    expect(api.decideCase).not.toHaveBeenCalled();
  });

  it("a falta marcada aqui nasce em Ocorrências: a lista de lá fica velha", async () => {
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    await show();
    fill();
    api.decideCase.mockResolvedValue(answered());
    confirm();
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["admin", "occurrences"] }),
    );
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["admin", "suspensions"] });
  });

  it("os atalhos acrescentam a frase sem apagar", async () => {
    await show();
    fireEvent.click(radio("Faltou"));
    click("Falei com a empresa");
    click("Ninguém atendeu");
    expect(note()).toHaveValue("Falei com a empresa. Ninguém atendeu. ");
  });

  it("sem precisar de texto, o campo não aparece e vai vazio", async () => {
    await show(detail({ stages: [caseStage({ choices: [caseChoice({ needsNote: false })] })] }));
    fireEvent.click(radio("Faltou"));
    expect(screen.queryByRole("textbox", { name: "O que você conferiu?" })).toBeNull();
    api.decideCase.mockResolvedValue(answered());
    confirm();
    await waitFor(() => expect(sentBody().note).toBe(""));
  });

  it("Não chegou tem teto de 500 letras, o da Fila", async () => {
    const confirmed = caseChoice({
      choice: "NOT_ARRIVED_CONFIRMED",
      label: "Falta confirmada",
      confirmLabel: "Falta confirmada",
      amountInCents: null,
      effects: { money: "Nada muda.", penalty: "Perde 5.", notice: "Aviso.", undo: "Sim." },
    });
    await show(detail({ stages: [caseStage({ choices: [confirmed] })] }));
    fireEvent.click(radio("Falta confirmada"));
    write("a".repeat(501));
    click("Falta confirmada");
    expect(screen.getByText("Aqui o texto vai até 500 letras. Encurte.")).toBeInTheDocument();
    expect(api.decideCase).not.toHaveBeenCalled();
  });

  it("manda o que a pessoa leu, e o clique duplo manda um só", async () => {
    await show();
    fill();
    api.decideCase.mockReturnValue(new Promise(() => {}));
    const button = screen.getByRole("button", { name: faltou.confirmLabel });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByRole("button", { name: "Registrando…" })).toBeDisabled();
    expect(note()).toHaveAttribute("readonly");
    expect(radio("Compareceu")).toBeDisabled();
    expect(api.decideCase).toHaveBeenCalledTimes(1);
    expect(sentBody()).toEqual({
      stage: "PRESENCE",
      choice: "NO_SHOW",
      signalId: "sig-1",
      note: "Falei com a empresa.",
      expectedVersion: 1,
      clientDecisionId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      shownAmountInCents: 14915,
    });
  });

  it("sem internet não chama a API e o texto fica", async () => {
    await show();
    fill();
    online(false);
    confirm();
    expect(screen.getByRole("alert")).toHaveTextContent("Nada foi enviado");
    // No celular o botão fica preso embaixo da tela: o aviso vai preso junto com ele.
    expect(screen.getByRole("alert").closest('[class*="sticky"]')).toContainElement(
      screen.getByRole("button", { name: faltou.confirmLabel }),
    );
    expect(note()).toHaveValue("Falei com a empresa.");
    expect(api.decideCase).not.toHaveBeenCalled();
  });

  it("sem resposta trava os campos, não diz que nada mudou e repete o mesmo pedido", async () => {
    await show();
    fill();
    api.decideCase.mockRejectedValueOnce(new AxiosError("caiu"));
    confirm();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("A decisão pode ter valido ou não");
    expect(alert).not.toHaveTextContent(/nada mudou/i);
    expect(radio("Compareceu")).toBeDisabled();
    expect(note()).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: faltou.confirmLabel })).toBeNull();

    api.decideCase.mockResolvedValue(answered({ replayed: true }));
    click("Tentar de novo");
    expect(await screen.findByRole("heading", { name: "Pronto" })).toBeInTheDocument();
    expect(sentBody(1)).toEqual(sentBody(0));
    expect(
      screen.getByText("Esta decisão já tinha sido registrada. Nada foi repetido."),
    ).toBeInTheDocument();
  });

  it("a recusa que aponta o texto leva o foco para ele", async () => {
    await show();
    fill();
    api.decideCase.mockRejectedValue(
      httpError(422, "CASE_NOTE_REQUIRED", "Conte o que você conferiu."),
    );
    confirm();
    expect(await screen.findByText("Conte o que você conferiu.")).toBeInTheDocument();
    await waitFor(() => expect(note()).toHaveFocus());
  });

  it("sem resposta, o botão de tentar de novo fica mesmo se a etapa fechar na releitura", async () => {
    await show();
    fill();
    api.decideCase.mockRejectedValueOnce(new AxiosError("caiu"));
    confirm();
    await screen.findByRole("alert");
    api.getCase.mockResolvedValue(
      detail({
        case: { version: 3 },
        stages: [caseStage({ state: "DONE", signals: [caseSignal({ state: "CLOSED" })] })],
      }),
    );
    await comeBack();
    expect(await screen.findByText("Resolvida")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it("recusa do dono: relê, e a nova tentativa usa outro código e a versão nova", async () => {
    await show();
    fill();
    // O pedido recusado já subiu a versão do caso na API.
    api.getCase.mockResolvedValue(detail({ case: { version: 3 } }));
    api.decideCase.mockRejectedValueOnce(httpError(409, "CASE_OWNER_REFUSED"));
    confirm();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Frase da API. O que você escreveu continua aqui.",
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: faltou.confirmLabel })).toBeDisabled(),
    );
    click("Ver como ficou");
    await waitFor(() => expect(radio("Faltou")).not.toBeChecked());
    expect(note()).toHaveValue("Falei com a empresa.");
    fireEvent.click(radio("Faltou"));
    api.decideCase.mockResolvedValue(answered());
    confirm();
    await waitFor(() => expect(api.decideCase).toHaveBeenCalledTimes(2));
    expect(sentBody(1).clientDecisionId).not.toBe(sentBody(0).clientDecisionId);
    expect(sentBody(1).expectedVersion).toBe(3);
  });

  it("caminho lento: depois de 'em andamento', a etapa resolvida não diz que o caso mudou", async () => {
    await show();
    fill();
    api.decideCase.mockRejectedValueOnce(new AxiosError("caiu"));
    confirm();
    await screen.findByRole("alert");
    api.decideCase.mockRejectedValueOnce(httpError(409, "CASE_DECISION_IN_PROGRESS"));
    click("Tentar de novo");
    await waitFor(() => expect(radio("Faltou")).not.toBeChecked());
    expect(note()).toHaveValue("Falei com a empresa.");
    api.getCase.mockResolvedValue(
      detail({
        case: { version: 3 },
        stages: [caseStage({ state: "DONE", signals: [caseSignal({ state: "CLOSED" })] })],
      }),
    );
    await comeBack();
    expect(await screen.findByText("Resolvida")).toBeInTheDocument();
    expect(screen.queryByText(/Este caso mudou/)).toBeNull();
  });

  it("versão nova no meio do preenchimento bloqueia o envio até Ver como ficou", async () => {
    await show();
    fill();
    api.getCase.mockResolvedValue(detail({ case: { version: 2 } }));
    await comeBack();
    expect(await screen.findByRole("alert")).toHaveTextContent("Este caso mudou");
    expect(screen.getByRole("button", { name: faltou.confirmLabel })).toBeDisabled();
    expect(radio("Compareceu")).toBeDisabled();

    click("Ver como ficou");
    await waitFor(() => expect(radio("Faltou")).not.toBeChecked());
    expect(note()).toHaveValue("Falei com a empresa.");
    fireEvent.click(radio("Faltou"));
    api.decideCase.mockResolvedValue(answered());
    confirm();
    await waitFor(() => expect(sentBody().expectedVersion).toBe(2));
  });

  it("valor que mudou pede Ver o valor novo", async () => {
    await show();
    fill();
    api.decideCase.mockRejectedValueOnce(
      httpError(409, "CASE_AMOUNT_CHANGED", "O valor mudou para R$ 100,00."),
    );
    confirm();
    expect(await screen.findByRole("alert")).toHaveTextContent("O valor mudou para R$ 100,00.");
    click("Ver o valor novo");
    await waitFor(() => expect(radio("Faltou")).not.toBeChecked());
    expect(note()).toHaveValue("Falei com a empresa.");
  });

  it("outra pessoa já respondeu: oferece ver e o próximo caso", async () => {
    qc.setQueryData([...CASE_LIST_KEY, {}], {
      pages: [casePage([caseItem(), caseItem({ id: "caso-2" })])],
      pageParams: [null],
    });
    await show();
    fill();
    api.decideCase.mockRejectedValueOnce(
      httpError(409, "CASE_STAGE_DECIDED", "Outra pessoa já respondeu isto às 14h02: faltou."),
    );
    confirm();
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByRole("button", { name: "Ver como ficou" })).toBeInTheDocument();
    expect(within(alert).getByRole("link", { name: "Próximo caso" })).toHaveAttribute(
      "href",
      "/casos/caso-2",
    );
  });

  it("decisão em andamento esconde o formulário", async () => {
    await show(
      detail({ pendingDecision: { at: "2020-01-01T17:02:00.000Z", byName: "Bruna", mine: true } }),
    );
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText(/sendo aplicada desde/)).toHaveTextContent("por você");
    expect(await screen.findByText(/Está demorando mais que o normal/)).toBeInTheDocument();
  });

  it("deu tudo certo: Pronto, os efeitos e o foco no Próximo caso", async () => {
    qc.setQueryData([...CASE_LIST_KEY, {}], {
      pages: [casePage([caseItem({ id: "caso-0" }), caseItem()])],
      pageParams: [null],
    });
    await show();
    fill();
    const after = detail({
      case: { version: 3, tab: "CLOSED" },
      stages: [
        caseStage({
          state: "DONE",
          signals: [caseSignal({ state: "CLOSED", outcomeLabel: "Faltou" })],
          lastDecision: {
            choiceLabel: "Faltou",
            adminName: "Bruna",
            at: "2026-12-29T17:02:00.000Z",
            note: "Falei com a empresa.",
            effects: [{ ok: true, text: "A falta foi registrada." }],
          },
        }),
      ],
    });
    api.decideCase.mockResolvedValue(answered({}, after));
    confirm();
    const ready = await screen.findByRole("heading", { name: "Pronto" });
    // No alto do caso: embaixo, a etapa seguinte aparecia antes do resultado desta.
    expect(
      ready.compareDocumentPosition(screen.getByRole("heading", { name: "Presença" })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(scrolled).toHaveBeenCalled();
    // Na última linha, o próximo é o anterior.
    const next = screen.getByRole("link", { name: "Próximo caso" });
    expect(next).toHaveAttribute("href", "/casos/caso-0");
    expect(next).toHaveFocus();
    expect(screen.getAllByRole("link", { name: "Próximo caso" })).toHaveLength(1);
    expect(screen.getAllByText("A falta foi registrada.")).toHaveLength(1);
    click("Ver este caso");
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    expect(screen.getByText("Última decisão: Faltou, por Bruna", { exact: false })).toBeVisible();
  });

  it("efeito pela metade põe o foco no título e mostra o que faltou", async () => {
    await show();
    fill();
    api.decideCase.mockResolvedValue(
      answered({
        result: "PENDING_EFFECT",
        message: "A falta foi registrada, mas o dinheiro ainda não voltou.",
        effects: [{ ok: false, text: "O dinheiro ainda não voltou." }],
      }),
    );
    confirm();
    const title = await screen.findByRole("heading", { name: "Ficou faltando uma parte" });
    expect(title).toHaveFocus();
    expect(screen.getByText("O dinheiro ainda não voltou.")).toBeInTheDocument();
    // O do cabeçalho do caso e o do painel: sem lista carregada, não há "Próximo caso".
    expect(screen.getAllByRole("link", { name: "Voltar para a lista" })).toHaveLength(2);
  });

  it("resposta que não dá para ler não vira erro", async () => {
    await show();
    fill();
    api.decideCase.mockResolvedValue({ outcome: null, detail: null });
    confirm();
    expect(await screen.findByRole("heading", { name: "Enviado" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
  });
});

describe("opções travadas", () => {
  const off = {
    enabled: false,
    disabledReason: "Por enquanto, decida em Verificação de serviços.",
    disabledPath: "/verificacao-servicos?job=j-1",
  };
  const warned = caseSignal({
    today: {
      label: "Verificação de serviços",
      path: "/verificacao-servicos?job=j-1",
      warning: "Outra pessoa está nesta vaga agora.",
    },
  });
  const stage = (choices: ReturnType<typeof caseChoice>[], signal = warned) =>
    detail({ stages: [caseStage({ signals: [signal], choices })] });
  const both = (over: object) => [
    caseChoice({ ...compareceu, ...over }),
    caseChoice({ ...over }),
  ];

  it.each([["sig-1"], [null]])(
    "chave desligada (signalId %s): o aviso vem antes do link, sem decidir",
    async (signalId) => {
      await show(stage(both({ ...off, signalId })));
      const link = screen.getByRole("link", { name: /Decidir em Verificação de serviços/ });
      expect(link).toHaveAttribute("target", "_blank");
      const warning = screen.getByText("Outra pessoa está nesta vaga agora.");
      expect(warning.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(screen.getByText(off.disabledReason)).toBeInTheDocument();
      expect(screen.getByText("Ver o que cada resposta faz")).toBeInTheDocument();
      expect(screen.queryByRole("radio")).toBeNull();
      expect(screen.queryByRole("button", { name: /Confirmar|Escolha/ })).toBeNull();
      expect(api.decideCase).not.toHaveBeenCalled();
    },
  );

  it("sem achar o aviso, não há link", async () => {
    const noWarning = caseSignal({ today: { label: "Verificação de serviços", path: "/x" } });
    await show(stage(both(off), noWarning));
    expect(screen.queryByRole("link", { name: /Decidir/ })).toBeNull();
    expect(screen.getByText(off.disabledReason)).toBeInTheDocument();
  });

  it("trava sem disabledPath não mostra atalho nenhum", async () => {
    const shift = { enabled: false, disabledReason: "O turno acaba às 23h.", disabledPath: null };
    await show(stage([caseChoice({ ...compareceu, ...off }), caseChoice(shift)]));
    expect(screen.queryByRole("link", { name: /Decidir/ })).toBeNull();
    expect(screen.getByText("O turno acaba às 23h.")).toBeInTheDocument();
  });

  it("uma travada entre liberadas mostra o motivo e o Decidir lá, com o aviso", async () => {
    await show(stage([compareceu, caseChoice(off)]));
    expect(radio("Faltou")).toBeDisabled();
    expect(radio("Compareceu")).toBeEnabled();
    expect(screen.getByRole("link", { name: /Decidir lá/ })).toHaveAttribute(
      "href",
      off.disabledPath,
    );
    expect(screen.getByText("Outra pessoa está nesta vaga agora.")).toBeInTheDocument();
  });

  it("opção sem valor aparece travada", async () => {
    await show(
      stage([
        compareceu,
        caseChoice({
          enabled: false,
          disabledReason: "Não conseguimos calcular o que acontece. Atualize o caso.",
          amountInCents: null,
        }),
      ]),
    );
    expect(radio("Faltou")).toBeDisabled();
    expect(screen.getByText(/Não conseguimos calcular o que acontece/)).toBeInTheDocument();
  });

  it("duas pendências: uma pergunta por vez, e a outra fica a um toque", async () => {
    const contest = caseChoice({
      choice: "COMPANY_CONTEST_ANSWERED",
      signalId: "sig-2",
      label: "Marcar a reclamação como respondida",
      confirmLabel: "Marcar a reclamação como respondida",
      amountInCents: null,
      effects: { money: "Nada muda.", penalty: "Nenhuma.", notice: "Nenhum.", undo: "Reabrir." },
    });
    await show(
      detail({
        stages: [
          caseStage({
            signals: [caseSignal(), caseSignal({ id: "sig-2", source: "COMPANY_CONTEST" })],
            choices: [faltou, contest],
          }),
        ],
      }),
    );
    const groups = () => screen.getAllByRole("group", { name: /\?$/ });
    expect(groups()).toHaveLength(1);
    expect(screen.getAllByRole("radio")).toHaveLength(1);
    expect(screen.getByText("Este caso tem mais 1 pergunta. Responda uma por vez.")).toBeVisible();
    fireEvent.click(radio("Faltou"));

    click("Já respondeu a reclamação da empresa?");
    expect(groups()).toHaveLength(1);
    expect(groups()[0]).toHaveFocus();
    // O que estava marcado na outra pergunta não sai no envio desta.
    expect(radio("Marcar a reclamação como respondida")).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Escolha uma resposta" })).toBeDisabled();

    // Quem volta acha a resposta como deixou.
    click("O freelancer foi?");
    expect(radio("Faltou")).toBeChecked();
    click("Já respondeu a reclamação da empresa?");
    fireEvent.click(radio("Marcar a reclamação como respondida"));
    write();
    api.decideCase.mockResolvedValue(answered());
    click("Marcar a reclamação como respondida");
    await waitFor(() => expect(api.decideCase).toHaveBeenCalledTimes(1));
    expect(sentBody()).toMatchObject({ choice: "COMPANY_CONTEST_ANSWERED", signalId: "sig-2" });
  });

  it("o que é igual em todas as respostas é dito uma vez, acima delas", async () => {
    const free = { money: "Nada muda no dinheiro.", penalty: "Nenhuma." };
    const one = { ...faltou, effects: { ...faltou.effects, ...free } };
    const two = { ...compareceu, effects: { ...compareceu.effects, ...free } };
    await show(stage([one, two]));
    expect(screen.getAllByText("Nenhuma resposta mexe em dinheiro ou punição.")).toHaveLength(1);
    expect(screen.queryByText(/^(Dinheiro|Punição):/)).toBeNull();
    expect(screen.getByRole("group", { name: "O freelancer foi?" })).toHaveAccessibleDescription(
      "Nenhuma resposta mexe em dinheiro ou punição.",
    );
    cleanup();
    qc.clear();
    // Só a punição é igual: o dinheiro continua em cada uma.
    await show(stage([{ ...one, effects: { ...one.effects, money: "Volta R$ 120,00." } }, two]));
    expect(screen.getByText("Nenhuma resposta mexe em punição.")).toBeInTheDocument();
    expect(screen.getAllByText(/^Dinheiro:/)).toHaveLength(2);
  });

  it("só a conferência da Central: a outra pendência continua com o link de hoje", async () => {
    await show(
      detail({
        stages: [
          caseStage({
            signals: [caseSignal(), caseSignal({ id: "sig-2", source: "EFFECT_CHECK", today: null })],
            choices: [
              caseChoice({
                choice: "EFFECT_REVIEWED",
                signalId: "sig-2",
                label: "Marcar como conferido",
                confirmLabel: "Marcar como conferido",
                amountInCents: null,
              }),
            ],
          }),
        ],
      }),
    );
    expect(screen.getByRole("link", { name: /Decidir em Fila do suporte/ })).toBeInTheDocument();
    expect(screen.queryByText(/ainda não tem tela/)).toBeNull();
  });
});

describe("pendências sem resposta aqui", () => {
  const report = caseSignal({
    id: "sig-9",
    source: "ISSUE_REPORT",
    label: "A empresa relatou um problema",
    today: { label: "Vagas Empresa", path: "/jobs?vaga=v-1", warning: null },
  });
  const queue = caseSignal({ id: "sig-2", source: "QUEUE_PRESENCE" });
  const flow = caseSignal({ source: "ATTENDANCE_FLOW" });
  const links = () => screen.queryAllByRole("link", { name: /Decidir em/ }).map((l) => l.textContent);
  const at = (choices: ReturnType<typeof caseChoice>[]) =>
    detail({ stages: [caseStage({ signals: [flow, queue, report], choices })] });

  it("seguem com o link de hoje; a mesma pergunta de presença, não", async () => {
    await show(at([compareceu, faltou]));
    expect(links()).toEqual(["Decidir em Vagas Empresa (abre em outra aba)"]);
  });

  it("com uma trava sem saída, nenhum atalho", async () => {
    const shift = { enabled: false, disabledReason: "O turno acaba às 23h.", disabledPath: null };
    await show(at([caseChoice({ ...compareceu, ...shift }), caseChoice(shift)]));
    expect(links()).toEqual([]);
  });
});

describe("reabrir", () => {
  const reopen = caseChoice({
    choice: "REOPEN",
    signalId: null,
    label: "Reabrir",
    confirmLabel: "Reabrir",
    amountInCents: null,
    effects: { money: "Nada muda.", penalty: "Nada muda.", notice: "Nenhum.", undo: "Sim." },
  });
  const closed = (choices = [reopen]) =>
    detail({
      case: { tab: "CLOSED" },
      stages: [
        caseStage({ state: "DONE", signals: [caseSignal({ state: "CLOSED" })], choices }),
      ],
    });

  it("some quando a API não manda", async () => {
    await show(closed([]));
    expect(screen.queryByRole("button", { name: "Reabrir este caso" })).toBeNull();
  });

  it("pede o motivo, envia e o caso volta para a lista", async () => {
    await show(closed());
    click("Reabrir este caso");
    expect(screen.getByText("O caso volta para a lista. Não muda dinheiro nem pontos.")).toBeVisible();
    const why = screen.getByRole("textbox", { name: "Por que reabrir?" });
    expect(why).toHaveFocus();
    click("Reabrir");
    expect(api.decideCase).not.toHaveBeenCalled();
    fireEvent.change(why, { target: { value: "A empresa mandou foto nova." } });
    api.decideCase.mockResolvedValue(
      answered({ effects: [], message: "O caso voltou para a lista." }, detail({ case: { version: 2 } })),
    );
    click("Reabrir");
    expect(await screen.findByText("O caso voltou para a lista.")).toBeInTheDocument();
    expect(sentBody()).toMatchObject({
      choice: "REOPEN",
      stage: "PRESENCE",
      note: "A empresa mandou foto nova.",
      shownAmountInCents: null,
    });
    expect(sentBody()).not.toHaveProperty("signalId");
    // O caso novo da resposta já está na tela, sem esperar a releitura.
    expect(radio("Faltou")).toBeInTheDocument();
  });
});
