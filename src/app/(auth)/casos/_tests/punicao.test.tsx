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
vi.mock("@/modules/admin/infrastructure/cases-api", () => ({ ...api, CASE_PAGE_SIZE: 50 }));
// As ferramentas da Fila têm teste próprio (ferramentas.test.tsx): aqui ficam carregando.
vi.mock("@/modules/admin/infrastructure/support-cases-api", () => ({
  getSupportCase: () => new Promise(() => {}),
}));
// O histórico da pessoa também (pegar-e-historico.test.tsx).
vi.mock("@/modules/admin/infrastructure/occurrences-api", () => ({
  getOccurrence: () => new Promise(() => {}),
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

const httpError = (status: number, code: string, message: string, extra = {}) =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message, ...extra } },
  });

const occurrence = caseSignal({
  id: "sig-1",
  source: "OCCURRENCE",
  sourceId: "falta-1",
  label: "Falta a decidir",
  today: { label: "Ocorrências", path: "/ocorrencias/falta-1", warning: null },
});
const contest = caseSignal({
  ...occurrence,
  id: "sig-c",
  source: "PENALTY_CONTEST",
  label: "Discordou da punição",
});
const talk = caseSignal({
  id: "sig-t",
  source: "SUSPENSION_TALK",
  sourceId: "susp-1",
  label: "Suspensão esperando conversa",
  today: { label: "Suspensões", path: "/suspensoes?s=susp-1", warning: null },
});

const effects = (penalty: string) => ({
  money: "Nada muda no dinheiro.",
  penalty,
  notice: "O freelancer recebe aviso no app.",
  undo: "Sim, em \"Desfazer\".",
});
const option = (choice: string, label: string, over = {}) =>
  caseChoice({
    choice,
    label,
    confirmLabel: label,
    amountInCents: null,
    fields: ["CONTACT_RESULT", "PROVIDER_SAID"],
    effects: effects(`${label}: o que acontece.`),
    ...over,
  });
const keep = option("KEEP_SUSPENSION", "Manter a suspensão");
const suspend = option("SUSPEND", "Suspender", {
  fields: ["SUSPENSION_DAYS", "CONTACT_RESULT", "PROVIDER_SAID"],
  effects: effects("Não se candidata até a data escolhida. A suspensão nova troca a automática."),
  suspensionOptions: [
    {
      days: 7,
      label: "7 dias, até 05/01",
      penalty: "Não se candidata até 05/01.",
      confirmLabel: "Suspender por 7 dias, até 05/01",
    },
    {
      days: 15,
      label: "15 dias, até 13/01",
      penalty: "Não se candidata até 13/01.",
      confirmLabel: "Suspender por 15 dias, até 13/01",
    },
  ],
});
const lift = option("LIFT_SUSPENSION", "Tirar a suspensão", {
  signalId: "sig-t",
  fields: ["LIFT_REASON"],
});
const undo = option("UNDO_PENALTY", "Desfazer a decisão", {
  fields: [],
  effects: {
    money: "Nada muda no dinheiro.",
    penalty: "A decisão sai e a falta volta a esperar resposta.",
    notice: "Nenhum aviso sai agora.",
    undo: "Dá para decidir de novo.",
  },
});

const stage = (over: Partial<CaseDetail["stages"][number]> = {}) =>
  caseStage({ stage: "PENALTY", signals: [occurrence], choices: [keep, suspend], ...over });
const detail = (over: Partial<CaseDetail["stages"][number]> = {}, rest = {}) =>
  caseDetail({ case: { stage: "PENALTY" }, stages: [stage(over)], ...rest });
const answered = (over = {}) => ({
  outcome: { result: "CONFIRMED", replayed: false, effects: [], message: "Feito.", ...over },
  detail: null,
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
const radio = (name: string | RegExp) => screen.getByRole("radio", { name });
const choose = (name: string | RegExp) => fireEvent.click(radio(name));
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const write = (text = "Falei com a empresa.") =>
  fireEvent.change(screen.getByRole("textbox", { name: "O que você conferiu?" }), {
    target: { value: text },
  });
const said = () => screen.queryByRole("textbox", { name: "O que Freelancer disse? (opcional)" });
const sentBody = (i = 0) => api.decideCase.mock.calls[i][1];

beforeEach(() => {
  qc = new QueryClient();
  Object.values(api).forEach((fn) => fn.mockReset());
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("decidir Punição (fatia 5b)", () => {
  it("os campos aparecem conforme a opção, sem nada marcado", async () => {
    await show();
    expect(screen.queryByRole("group", { name: "Falou com Freelancer?" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Por quanto tempo?" })).toBeNull();

    choose("Manter a suspensão");
    const contact = screen.getByRole("group", { name: "Falou com Freelancer?" });
    for (const name of [
      "Liguei e falei",
      "Falei pelo WhatsApp",
      "Tentei e não consegui",
      "Não tentei",
    ]) {
      expect(within(contact).getByRole("radio", { name })).not.toBeChecked();
    }
    expect(screen.queryByRole("group", { name: "Por quanto tempo?" })).toBeNull();

    choose("Suspender");
    const days = screen.getByRole("group", { name: "Por quanto tempo?" });
    for (const r of within(days).getAllByRole("radio")) expect(r).not.toBeChecked();
  });

  it("a data da suspensão vem escrita na opção, no efeito e no botão", async () => {
    await show();
    choose("Suspender");
    expect(button("Escolha por quanto tempo")).toBeDisabled();
    choose("7 dias, até 05/01");
    expect(radio("Suspender")).toHaveAccessibleDescription(
      /troca a automática\. Não se candidata até 05\/01\./,
    );
    expect(button("Suspender por 7 dias, até 05/01").className).toContain("bg-red-600");
    choose("15 dias, até 13/01");
    expect(button("Suspender por 15 dias, até 13/01")).toBeEnabled();
  });

  it("'O que disse' só aparece depois de falar", async () => {
    await show();
    choose("Manter a suspensão");
    expect(said()).toBeNull();
    for (const name of ["Liguei e falei", "Falei pelo WhatsApp"]) {
      choose(name);
      expect(said()).toBeInTheDocument();
    }
    choose("Tentei e não consegui");
    expect(said()).toBeNull();
  });

  it("sem dizer se falou, não envia e o foco vai para a pergunta", async () => {
    await show();
    choose("Manter a suspensão");
    write();
    click("Manter a suspensão");
    expect(screen.getByText("Diga se falou com a pessoa.")).toBeInTheDocument();
    expect(radio("Liguei e falei")).toHaveFocus();
    expect(api.decideCase).not.toHaveBeenCalled();
  });

  // As duas telas ainda existem e guardam a lista por 5 minutos.
  it.each([
    ["valeu", () => Promise.resolve(answered())],
    ["ficou sem resposta, e pode ter valido", () => Promise.reject(new AxiosError("caiu"))],
  ])("%s: as listas de Suspensões e de Ocorrências ficam velhas", async (_, answer) => {
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    await show();
    choose("Manter a suspensão");
    choose("Não tentei");
    write();
    api.decideCase.mockImplementation(answer);
    click("Manter a suspensão");
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["admin", "suspensions"] }),
    );
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["admin", "occurrences"] });
  });

  it("sessão vencida: não relê nada, porque a leitura levaria ao login e apagaria o texto", async () => {
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    await show();
    choose("Manter a suspensão");
    choose("Não tentei");
    write();
    api.decideCase.mockRejectedValue(httpError(401, "UNAUTHORIZED", "x"));
    click("Manter a suspensão");
    expect(await screen.findByRole("alert")).toHaveTextContent("Não deu para registrar.");
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("manda os campos da opção, e nada do que ficou escondido", async () => {
    await show();
    choose("Suspender");
    choose("7 dias, até 05/01");
    choose("Liguei e falei");
    fireEvent.change(said()!, { target: { value: "Avisou a gerente." } });
    choose("Não tentei");
    write();
    api.decideCase.mockResolvedValue(answered());
    click("Suspender por 7 dias, até 05/01");
    await waitFor(() => expect(api.decideCase).toHaveBeenCalled());
    expect(sentBody()).toMatchObject({
      stage: "PENALTY",
      choice: "SUSPEND",
      signalId: "sig-1",
      shownAmountInCents: null,
    });
    expect(sentBody().details).toEqual({ suspensionDays: 7, contactResult: "NOT_TRIED" });
  });

  it("sem resposta, os campos travam e a nova tentativa repete o mesmo pedido", async () => {
    await show();
    choose("Manter a suspensão");
    choose("Liguei e falei");
    fireEvent.change(said()!, { target: { value: "Avisou a gerente." } });
    write();
    api.decideCase.mockRejectedValueOnce(httpError(502, "X", "x"));
    click("Manter a suspensão");
    await screen.findByRole("button", { name: "Tentar de novo" });
    expect(radio("Falei pelo WhatsApp")).toBeDisabled();
    expect(said()).toHaveAttribute("readonly");
    api.decideCase.mockResolvedValue(answered());
    click("Tentar de novo");
    await waitFor(() => expect(api.decideCase).toHaveBeenCalledTimes(2));
    expect(sentBody(1)).toEqual(sentBody(0));
    expect(sentBody(1).details).toEqual({
      contactResult: "CALL",
      providerSaid: "Avisou a gerente.",
    });
  });

  it("o campo que a API cobra aparece junto do campo", async () => {
    await show();
    choose("Manter a suspensão");
    choose("Não tentei");
    write();
    api.decideCase.mockRejectedValue(
      httpError(422, "CASE_FIELD_REQUIRED", "Diga se falou com a pessoa.", {
        field: "contactResult",
      }),
    );
    click("Manter a suspensão");
    const group = screen.getByRole("group", { name: "Falou com Freelancer?" });
    expect(await within(group).findByRole("alert")).toHaveTextContent("Diga se falou");
    expect(screen.getAllByText("Diga se falou com a pessoa.")).toHaveLength(1);
  });

  it("tirar a suspensão pede o motivo, e a recusa da API aparece", async () => {
    await show(detail({ signals: [talk], choices: [lift] }));
    choose("Tirar a suspensão");
    const reasons = screen.getByRole("group", { name: "Por que tirar a suspensão?" });
    for (const r of within(reasons).getAllByRole("radio")) expect(r).not.toBeChecked();
    write();
    click("Tirar a suspensão");
    expect(screen.getByText("Diga por que tirar a suspensão.")).toBeInTheDocument();
    expect(api.decideCase).not.toHaveBeenCalled();

    choose("A contestação foi aceita");
    api.decideCase.mockRejectedValue(
      httpError(409, "CASE_CHOICE_BLOCKED", "Responda nas opções da falta."),
    );
    click("Tirar a suspensão");
    expect(await screen.findByText(/Responda nas opções da falta\./)).toBeInTheDocument();
    expect(sentBody().details).toEqual({ liftReason: "CONTEST_ACCEPTED" });
  });

  it("o que o freelancer escreveu fica em destaque acima da pergunta", async () => {
    const choices = [
      option("CONTEST_DENIED", "Negar a contestação", { signalId: "sig-c" }),
      option("CONTEST_ACCEPTED", "Aceitar a contestação", { signalId: "sig-c" }),
    ];
    const facts = [
      { side: "PROVIDER", text: 'Escreveu: "Avisei no sábado."', at: null, known: true },
    ];
    await show(detail({ signals: [occurrence, contest], choices }, { facts }));
    const question = screen.getByRole("group", { name: "O freelancer discorda. A punição fica?" });
    const quote = screen.getByTestId("o-que-ele-escreveu");
    expect(quote).toHaveTextContent('Escreveu: "Avisei no sábado."');
    expect(quote.compareDocumentPosition(question)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    // A mesma falta: a ocorrência não ganha um atalho ao lado do formulário que decide aqui.
    expect(screen.queryByRole("link", { name: /Decidir em/ })).toBeNull();
  });

  it("a conversa da suspensão vem depois da falta, e só por ela", async () => {
    await show(
      detail({
        signals: [talk, occurrence],
        choices: [option("TALK_DONE", "Já conversei", { signalId: "sig-t" }), lift, keep, suspend],
      }),
    );
    expect(radio("Manter a suspensão")).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Tirar a suspensão" })).toBeNull();
    click("Já conversou com o freelancer?");
    expect(radio("Tirar a suspensão")).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Manter a suspensão" })).toBeNull();
  });

  it("sem a permissão, a etapa fica em leitura com o motivo", async () => {
    await show(
      detail({
        canDecide: false,
        blockedReason: "Só quem tem acesso a Freelancers decide esta parte.",
        choices: [],
      }),
    );
    expect(screen.getByText(/acesso a Freelancers/)).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("chave desligada: opções travadas, sem campos, com um link só", async () => {
    const locked = [keep, suspend].map((c) => ({
      ...c,
      enabled: false,
      disabledReason: "Por enquanto, decida em Ocorrências.",
      disabledPath: "/ocorrencias/falta-1",
    }));
    await show(detail({ choices: locked }));
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByText("Falou com Freelancer?")).toBeNull();
    expect(screen.getAllByRole("link", { name: /Decidir em Ocorrências/ })).toHaveLength(1);
  });
});

describe("desfazer (10.3)", () => {
  const done = (choices: CaseDetail["stages"][number]["choices"]) =>
    detail({
      state: "DONE",
      signals: [{ ...occurrence, state: "CLOSED", outcomeLabel: "Só os pontos" }],
      choices,
      lastDecision: {
        choiceLabel: "Só os pontos",
        adminName: "Bruna",
        at: "2026-12-29T12:00:00.000Z",
        note: null,
        effects: [],
      },
    });

  it("sem a opção da API não há botão nem promessa de volta", async () => {
    await show(done([]));
    expect(screen.queryByRole("button", { name: /Desfazer/ })).toBeNull();
    expect(screen.queryByText(/[Dd]esfazer/)).toBeNull();
  });

  it("abre o efeito, pede o motivo e envia", async () => {
    await show(done([undo]));
    click("Desfazer esta decisão");
    expect(
      screen.getByText(/A decisão sai e a falta volta a esperar resposta\./),
    ).toBeInTheDocument();
    const why = screen.getByRole("textbox", { name: "Por que desfazer?" });
    expect(why).toHaveFocus();
    click("Desfazer a decisão");
    expect(screen.getByRole("alert")).toHaveTextContent("pelo menos 10 letras");
    expect(api.decideCase).not.toHaveBeenCalled();

    fireEvent.change(why, { target: { value: "Marquei a falta errada." } });
    api.decideCase.mockResolvedValue(
      answered({
        result: "PENDING_EFFECT",
        message: "Não deu para conferir agora.",
        effects: [{ ok: false, text: "A decisão continua valendo." }],
      }),
    );
    click("Desfazer a decisão");
    expect(await screen.findByText("Não deu para conferir agora.")).toBeInTheDocument();
    expect(screen.getByText("A decisão continua valendo.")).toBeInTheDocument();
    expect(sentBody()).toMatchObject({
      stage: "PENALTY",
      choice: "UNDO_PENALTY",
      signalId: "sig-1",
      note: "Marquei a falta errada.",
      shownAmountInCents: null,
    });
    expect(sentBody()).not.toHaveProperty("details");
  });

  it("desfeita: a frase aparece uma vez só, com o próximo passo", async () => {
    await show(done([undo]));
    click("Desfazer esta decisão");
    fireEvent.change(screen.getByRole("textbox", { name: "Por que desfazer?" }), {
      target: { value: "Marquei a falta errada." },
    });
    const text = "Decisão desfeita. Escolha outra resposta.";
    const { case: before, ...rest } = detail();
    const back = { ...rest, case: { ...before, version: before.version + 1 } };
    api.getCase.mockResolvedValue(back);
    api.decideCase.mockResolvedValue({
      ...answered({ message: text, effects: [{ ok: true, text }] }),
      detail: back,
    });
    const seen: string[] = [];
    Element.prototype.scrollIntoView = function () {
      seen.push(`${this.textContent} ${!!screen.queryByRole("radio", { name: /^Manter a suspensão/ })}`);
    };
    click("Desfazer a decisão");
    expect(await screen.findAllByText(text)).toHaveLength(1);
    // As opções voltam em cima da frase e a empurram: a tela acompanha.
    await waitFor(() => expect(seen.at(-1)).toBe(`${text} true`));
    // O campo e o botão sumiram: quem usa teclado ou leitor de tela segue da frase, não do começo.
    expect(screen.getByText(text).closest('[role="status"]')).toHaveFocus();
  });

  it("vale também quando a decisão foi tomada fora da Central", async () => {
    await show(detail({ choices: [undo] }));
    expect(button("Desfazer esta decisão")).toBeInTheDocument();
  });
});
