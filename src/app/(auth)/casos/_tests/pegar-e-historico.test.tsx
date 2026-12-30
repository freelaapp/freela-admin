import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  caseChoice,
  caseDetail,
  caseSignal,
  caseStage,
} from "@/modules/admin/application/cases.test-fixtures";
import { occurrenceDetail } from "@/modules/admin/application/occurrences.test-fixtures";
import { supportCaseDetail } from "@/modules/admin/application/support-queue.test-fixtures";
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
const queue = vi.hoisted(() => ({ getSupportCase: vi.fn(), assumeSupportCase: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/support-cases-api", () => queue);
const occurrences = vi.hoisted(() => ({ getOccurrence: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/occurrences-api", () => occurrences);
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "caso-1" }),
  useSearchParams: () => new URLSearchParams(),
}));
const auth = vi.hoisted(() => ({ permissions: [] as string[] }));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({
    user: { id: "adm-1", name: "Bruna Lima" },
    hasPermission: (p: string) => auth.permissions.includes(p),
  }),
}));
vi.mock("@/modules/admin/application/use-support-requests", () => ({
  useSupportRequestsEnabled: () => ({ enabled: false, isLoading: false }),
}));

import CasePage from "../[id]/page";

const httpError = (status: number, code: string, message = "Frase da API.") =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message } },
  });

let qc: QueryClient;
/** Espera o que já respondeu chegar à tela. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));
async function show(data: CaseDetail) {
  api.getCase.mockResolvedValue(data);
  render(
    <QueryClientProvider client={qc}>
      <CasePage />
    </QueryClientProvider>,
  );
  await screen.findByRole("textbox", { name: "Anotar" });
  await settle();
}
const reread = async (data: CaseDetail) => {
  api.getCase.mockResolvedValue(data);
  await act(async () => {
    await qc.invalidateQueries({ queryKey: ["admin", "cases", "detail"] });
  });
  await settle();
};

beforeEach(() => {
  // As novas tentativas do histórico acontecem na hora.
  qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  auth.permissions = ["JOBS", "FREELANCERS"];
  for (const mocks of [api, queue, occurrences]) {
    Object.values(mocks).forEach((fn) => fn.mockReset());
  }
  queue.getSupportCase.mockImplementation(async (id: string) => supportCaseDetail({ id }));
});
afterEach(cleanup);

describe("pegar vale na Central e na Fila", () => {
  const mine = { adminId: "adm-1", name: "Bruna Lima" };
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const taken = () => screen.findByText("Este caso está com você.");
  const notice = () => screen.queryByText(/Você pegou o caso, mas/);
  const FAILED = /Você pegou o caso, mas a vaga não ficou no seu nome\. Toque em Assumir esta vaga\./;
  const staffing = (...signals: Parameters<typeof caseSignal>[0][]) =>
    caseDetail({
      stages: [
        caseStage({
          stage: "STAFFING",
          signals: signals.map((over) => caseSignal({ source: "QUEUE_STAFFING", ...over })),
        }),
      ],
    });

  beforeEach(() => {
    api.assumeCase.mockResolvedValue(caseDetail({ case: { owner: mine } }));
  });

  it("Pegar para mim assume nas duas, e a Fila lenta não segura a resposta", async () => {
    await show(caseDetail());
    queue.assumeSupportCase.mockReturnValue(new Promise(() => {}));
    press("Pegar para mim");
    await taken();
    expect(api.assumeCase).toHaveBeenCalledWith("caso-1", false);
    expect(queue.assumeSupportCase.mock.calls).toEqual([["fila-1"]]);
    expect(notice()).toBeNull();
  });

  it("assume cada alarme aberto da Fila, e só eles", async () => {
    await show(
      staffing(
        { id: "s-1", sourceId: "al-1" },
        { id: "s-2", sourceId: "al-2", source: "QUEUE_PRESENCE" },
        { id: "s-3", sourceId: "al-3", state: "CLOSED" },
        { id: "s-4", sourceId: "fluxo-1", source: "ATTENDANCE_FLOW" },
      ),
    );
    queue.assumeSupportCase.mockResolvedValue(supportCaseDetail());
    press("Pegar para mim");
    await taken();
    await waitFor(() => expect(queue.assumeSupportCase).toHaveBeenCalledTimes(2));
    expect(queue.assumeSupportCase.mock.calls).toEqual([["al-1"], ["al-2"]]);
    await settle();
    expect(notice()).toBeNull();
  });

  it("a Central recusou: a Fila não é tocada", async () => {
    await show(caseDetail());
    api.assumeCase.mockRejectedValue(httpError(500, "X"));
    press("Pegar para mim");
    await screen.findByRole("alert");
    await settle();
    expect(queue.assumeSupportCase).not.toHaveBeenCalled();
    expect(notice()).toBeNull();
  });

  it("sem a área Vagas, só a Central", async () => {
    auth.permissions = ["FREELANCERS"];
    await show(caseDetail());
    press("Pegar para mim");
    await taken();
    await settle();
    expect(queue.assumeSupportCase).not.toHaveBeenCalled();
    expect(notice()).toBeNull();
  });

  it("a Fila falhou: o caso é da pessoa, e o aviso diz o que fazer, com o link", async () => {
    await show(caseDetail());
    queue.assumeSupportCase.mockRejectedValue(httpError(500, "X"));
    press("Pegar para mim");
    expect(await screen.findByText(FAILED)).toBeInTheDocument();
    expect(screen.getByText(/Com você/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Abrir na tela de antes (abre em outra aba)" }),
    ).toHaveAttribute("href", "/fila-do-suporte?caso=fila-1");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(notice()!.closest('[role="status"]')).not.toBeNull();
  });

  it("com dois alarmes, o aviso é só do que falhou, e diz qual é", async () => {
    await show(
      staffing(
        { id: "s-1", sourceId: "al-1", label: "Ninguém aceitou" },
        { id: "s-2", sourceId: "al-2", label: "Sem suplente" },
      ),
    );
    queue.assumeSupportCase.mockImplementation(async (id: string) => {
      if (id === "al-2") throw httpError(500, "X");
      return supportCaseDetail({ id });
    });
    // A Central devolve os mesmos alarmes, agora com dono.
    const after = staffing(
      { id: "s-1", sourceId: "al-1", label: "Ninguém aceitou" },
      { id: "s-2", sourceId: "al-2", label: "Sem suplente" },
    );
    after.case.owner = mine;
    api.assumeCase.mockResolvedValue(after);
    press("Pegar para mim");
    expect(await screen.findAllByText(FAILED)).toHaveLength(1);
    expect(
      screen.getByRole("link", { name: "Abrir na tela de antes: Sem suplente (abre em outra aba)" }),
    ).toHaveAttribute("href", "/fila-do-suporte?caso=al-2");
  });

  it("na Fila o caso já é de outra pessoa: diz de quem, sem mandar tocar em Assumir", async () => {
    await show(caseDetail({ case: { owner: { adminId: "adm-2", name: "Fulana" } } }));
    queue.assumeSupportCase.mockRejectedValue(
      httpError(409, "SUPPORT_CASE_ALREADY_ASSUMED", "Fulana já assumiu este caso às 14h05."),
    );
    press("Pegar de Fulana");
    press("Pegar de Fulana");
    await waitFor(() => expect(api.assumeCase).toHaveBeenCalledWith("caso-1", true));
    await waitFor(() => expect(notice()).not.toBeNull());
    expect(notice()).toHaveTextContent(
      "Você pegou o caso, mas a vaga continua com outra pessoa. Fulana já assumiu este caso às 14h05. Avise que agora é com você.",
    );
    expect(notice()).not.toHaveTextContent("toque em Assumir");
  });

  it.each([
    ["a Fila já tinha fechado a parte dela", 409, "SUPPORT_CASE_CLOSED"],
    ["a Fila está desligada", 404, "FEATURE_DISABLED"],
  ])("%s: não há o que assumir, então não há aviso", async (_, status, code) => {
    await show(caseDetail());
    queue.assumeSupportCase.mockRejectedValue(httpError(status, code));
    press("Pegar para mim");
    await taken();
    await waitFor(() => expect(queue.assumeSupportCase).toHaveBeenCalled());
    await settle();
    expect(notice()).toBeNull();
  });

  it.each([
    [
      "a Fila passou para a pessoa",
      () =>
        queue.getSupportCase.mockResolvedValue(
          supportCaseDetail({ status: "IN_PROGRESS", assignedTo: mine }),
        ),
      caseDetail({ case: { owner: mine } }),
    ],
    [
      "a pendência da Fila fechou",
      () => {},
      caseDetail({
        case: { owner: mine },
        stages: [caseStage({ signals: [caseSignal({ state: "CLOSED" })] })],
      }),
    ],
  ])("o aviso sai sozinho quando %s", async (_, change, after) => {
    await show(caseDetail());
    queue.assumeSupportCase.mockRejectedValue(httpError(500, "X"));
    press("Pegar para mim");
    await screen.findByText(FAILED);
    change();
    await reread(after);
    await waitFor(() => expect(notice()).toBeNull());
  });
});

describe("o caso já é meu, e a Fila ainda está sem dono", () => {
  const mine = { adminId: "adm-1", name: "Bruna Lima" };
  const button = () => screen.queryByRole("button", { name: "Assumir esta vaga" });
  const notice = () => screen.queryByText(/Você pegou o caso, mas/);
  /** A Fila passa para a pessoa quando aceita o pedido. */
  const queueAccepts = () =>
    queue.assumeSupportCase.mockImplementation(async (id: string) => {
      const taken = supportCaseDetail({ id, status: "IN_PROGRESS", assignedTo: mine });
      queue.getSupportCase.mockResolvedValue(taken);
      return taken;
    });

  it("dá para assumir lá sem sair do caso: um pedido, e o botão sai com o foco no título", async () => {
    await show(caseDetail({ case: { owner: mine } }));
    queueAccepts();
    button()!.focus();
    fireEvent.click(button()!);
    fireEvent.click(screen.getByRole("button", { name: "Registrando…" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Assumir|Registrando/ })).toBeNull());
    expect(queue.assumeSupportCase.mock.calls).toEqual([["fila-1"]]);
    expect(api.assumeCase).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });

  it("com dois alarmes, só o que está sem dono tem o botão", async () => {
    queue.getSupportCase.mockImplementation(async (id: string) =>
      supportCaseDetail(
        id === "al-1" ? { id, status: "IN_PROGRESS", assignedTo: mine } : { id },
      ),
    );
    await show(
      caseDetail({
        case: { owner: mine },
        stages: [
          caseStage({
            signals: ["al-1", "al-2"].map((id) =>
              caseSignal({ id: `s-${id}`, sourceId: id, label: `Alarme ${id}` }),
            ),
          }),
        ],
      }),
    );
    queueAccepts();
    const second = within(screen.getByRole("group", { name: "Alarme al-2" }));
    expect(screen.getAllByRole("button", { name: "Assumir esta vaga" })).toHaveLength(1);
    fireEvent.click(second.getByRole("button", { name: "Assumir esta vaga" }));
    await waitFor(() => expect(queue.assumeSupportCase.mock.calls).toEqual([["al-2"]]));
  });

  it("a Fila recusou: o aviso diz por quê, e o botão continua ali", async () => {
    await show(caseDetail({ case: { owner: mine } }));
    queue.assumeSupportCase.mockRejectedValue(httpError(500, "X"));
    fireEvent.click(button()!);
    await waitFor(() => expect(notice()).not.toBeNull());
    expect(button()).toBeEnabled();
  });

  it.each([
    ["sem dono", null],
    ["de outra pessoa", { adminId: "adm-2", name: "Fulana" }],
  ])("caso %s em Casos: o botão é o do topo", async (_, owner) => {
    await show(caseDetail({ case: { owner } }));
    expect(button()).toBeNull();
  });

  it("logo depois de Pegar para mim, o pedido já saiu: o botão não aparece", async () => {
    await show(caseDetail());
    api.assumeCase.mockResolvedValue(caseDetail({ case: { owner: mine } }));
    queue.assumeSupportCase.mockReturnValue(new Promise(() => {}));
    fireEvent.click(screen.getByRole("button", { name: "Pegar para mim" }));
    await screen.findByText("Este caso está com você.");
    await settle();
    expect(queue.assumeSupportCase).toHaveBeenCalledTimes(1);
    expect(button()).toBeNull();
  });
});

describe("histórico desta pessoa", () => {
  const LINE =
    "Últimos 90 dias: 2 faltas sem aviso · 1 desistência em cima da hora · 1 suspensão.";
  const occurrence = (over: Parameters<typeof caseSignal>[0] = {}) =>
    caseSignal({ id: "sig-o", source: "OCCURRENCE", sourceId: "falta-1", today: null, ...over });
  const penalty = (signal = occurrence()) =>
    caseDetail({
      case: { stage: "PENALTY" },
      stages: [
        caseStage({
          stage: "PENALTY",
          signals: [signal],
          choices: [caseChoice({ choice: "KEEP_SUSPENSION", signalId: signal.id })],
        }),
      ],
    });
  const heading = () => screen.queryByRole("heading", { name: "Histórico desta pessoa" });
  const loading = () => screen.queryByLabelText("Carregando o histórico desta pessoa");

  it("os últimos 90 dias aparecem na Punição, antes de decidir", async () => {
    occurrences.getOccurrence.mockResolvedValue(occurrenceDetail());
    await show(penalty());
    const stage = within(screen.getByRole("region", { name: "Punição" }));
    const line = stage.getByText(LINE);
    expect(stage.getByRole("heading", { name: "Histórico desta pessoa" })).toBeInTheDocument();
    expect(line.compareDocumentPosition(stage.getAllByRole("radio")[0])).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(occurrences.getOccurrence.mock.calls).toEqual([["falta-1"]]);
  });

  it("sem FREELANCERS não há histórico, e nenhum pedido sai", async () => {
    auth.permissions = ["JOBS", "FINANCE"];
    await show(penalty());
    expect(heading()).toBeNull();
    expect(loading()).toBeNull();
    expect(occurrences.getOccurrence).not.toHaveBeenCalled();
  });

  it("caso sem falta registrada não pede nada", async () => {
    await show(penalty(occurrence({ source: "SUSPENSION_TALK", sourceId: "susp-1" })));
    expect(heading()).toBeNull();
    expect(occurrences.getOccurrence).not.toHaveBeenCalled();
  });

  it.each([
    ["a API falhou, mesmo tentando de novo", 500, "X", 3],
    ["as Ocorrências estão desligadas", 404, "FEATURE_DISABLED", 1],
  ])("%s: a linha não aparece, e o resto do caso continua", async (_, status, code, calls) => {
    occurrences.getOccurrence.mockRejectedValue(httpError(status, code));
    await show(penalty());
    await waitFor(() => expect(loading()).toBeNull());
    expect(occurrences.getOccurrence).toHaveBeenCalledTimes(calls);
    expect(heading()).toBeNull();
    expect(screen.queryByText(/Últimos/)).toBeNull();
    expect(screen.getAllByRole("radio")).toHaveLength(1);
  });

  it("carregando: o lugar da linha fica guardado, e dá para decidir", async () => {
    occurrences.getOccurrence.mockReturnValue(new Promise(() => {}));
    await show(penalty());
    expect(loading()).toBeInTheDocument();
    expect(screen.getAllByRole("radio")[0]).toBeEnabled();
  });

  it("a falta decidida relê a conta; a releitura comum do caso, não", async () => {
    occurrences.getOccurrence.mockResolvedValue(occurrenceDetail());
    await show(penalty());
    await reread(penalty());
    expect(occurrences.getOccurrence).toHaveBeenCalledTimes(1);
    occurrences.getOccurrence.mockResolvedValue(
      occurrenceDetail({ history: { days: 90, noShows: 1, lateWithdrawals: 1, suspensions: 0 } }),
    );
    await reread(penalty(occurrence({ state: "CLOSED", outcomeLabel: "Não foi falta" })));
    expect(await screen.findByText(/1 falta sem aviso .* 0 suspensões/)).toBeInTheDocument();
    expect(occurrences.getOccurrence).toHaveBeenCalledTimes(2);
  });

  it("a falta que some do caso não vira um pedido sem código", async () => {
    occurrences.getOccurrence.mockResolvedValue(occurrenceDetail());
    await show(penalty());
    await reread(penalty(occurrence({ id: "sig-t", source: "SUSPENSION_TALK", sourceId: "susp-1" })));
    expect(heading()).toBeNull();
    expect(occurrences.getOccurrence.mock.calls).toEqual([["falta-1"]]);
  });
});
