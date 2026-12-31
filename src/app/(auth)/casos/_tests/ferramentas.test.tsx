import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { caseDetail, caseSignal, caseStage } from "@/modules/admin/application/cases.test-fixtures";
import {
  brt,
  notArrivedCaseItem,
  notArrivedReview,
  prestartNoReplyCaseItem,
  supportCaseDetail,
  supportCaseItem,
  supportCaseList,
} from "@/modules/admin/application/support-queue.test-fixtures";
import type { CaseDetail } from "@/modules/admin/infrastructure/cases-api";
import type { SupportCaseItem } from "@/modules/admin/infrastructure/support-cases-api";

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
const queue = vi.hoisted(() => ({
  listSupportCases: vi.fn(),
  getSupportCase: vi.fn(),
  assumeSupportCase: vi.fn(),
  recordSupportContact: vi.fn(),
  closeSupportCase: vi.fn(),
  decideNotArrivedReview: vi.fn(),
}));
vi.mock("@/modules/admin/infrastructure/support-cases-api", () => queue);
const vacancyOps = vi.hoisted(() => ({ getVacancyOperations: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/vacancy-ops-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/vacancy-ops-api")>()),
  ...vacancyOps,
}));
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
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
// Os painéis do modal da vaga e o pedido de OK têm testes próprios; aqui só importa que abrem.
vi.mock("@/components/admin/vacancy/compatible-invite-section", () => ({
  CompatibleInviteSection: (p: { startOpen?: boolean }) => (
    <p>{p.startOpen ? "convite já aberto" : "convite fechado"}</p>
  ),
}));
vi.mock("@/components/admin/vacancy/vacancy-reserves-section", () => ({
  VacancyReservesSection: () => <p>suplentes da vaga</p>,
}));
vi.mock("../../fila-do-suporte/_components/approve-on-behalf-dialog", () => ({
  ApproveOnBehalfDialog: (p: { vacancyId: string; requestId?: string | null }) => (
    <div role="dialog" aria-label="Aprovar em nome da empresa">{`${p.vacancyId}/${p.requestId}`}</div>
  ),
}));

import { SupportCaseCard } from "../../fila-do-suporte/_components/support-case-card";
import CasePage from "../[id]/page";

const NOW = brt("2026-11-07T15:10:00");
const ANA = {
  candidacyId: "cand-ana",
  name: "Ana Souza",
  phone: "5511977776666",
  role: "PRINCIPAL" as const,
  position: null,
  confirmed: false,
};
const httpError = (status: number, code: string) =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message: "Frase da API." } },
  });

/** O caso da Central com esta pendência da Fila aberta. */
const presence = (over: Parameters<typeof caseDetail>[0] = {}) =>
  caseDetail({
    case: { person: { providerGlobalId: "p-1", name: "Ana Souza" } },
    ...over,
  });
const alarm = (id: string, over: Parameters<typeof caseSignal>[0] = {}) =>
  caseSignal({ id: `sig-${id}`, source: "QUEUE_STAFFING", sourceId: id, label: `Alarme ${id}`, ...over });
const staffing = (...ids: string[]) =>
  caseDetail({
    case: {
      kind: "STAFFING",
      stage: "STAFFING",
      person: null,
      contacts: { person: null, company: { name: "Bar do Zé", phone: "11988887777" } },
    },
    stages: [caseStage({ stage: "STAFFING", signals: ids.map((id) => alarm(id)) })],
  });
const APPROVAL: SupportCaseItem["reserveApproval"] = {
  requestId: "ped-1",
  version: 1,
  trigger: "SUGGESTION",
  callReason: null,
  subjectFirstName: null,
  subjectLeftAt: null,
  suggested: { name: "Bruno Alves", averageRating: null, distanceInKm: null },
  deadlineAt: brt("2026-11-07T15:30:00").toISOString(),
  expiredAt: null,
};

let qc: QueryClient;
const wrap = (ui: React.ReactNode) => <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
async function show(data: CaseDetail, item: Partial<SupportCaseItem> = supportCaseItem()) {
  api.getCase.mockResolvedValue(data);
  queue.getSupportCase.mockImplementation(async (id: string) =>
    supportCaseDetail({ people: [ANA], ...item, id }),
  );
  await open();
}
/**
 * A Fila ainda não respondeu: o contato está de cada lado, e já vai para ela. Devolve a função que
 * faz a resposta chegar.
 */
async function showSlow(data: CaseDetail) {
  api.getCase.mockResolvedValue(data);
  let answer = () => {};
  queue.getSupportCase.mockReturnValue(
    new Promise((resolve) => {
      answer = () => resolve(supportCaseDetail({ people: [ANA] }));
    }),
  );
  await open();
  return () => act(async () => answer());
}
/** Abre o caso com a Fila já simulada e espera o que estiver para chegar. */
async function open() {
  render(wrap(<CasePage />));
  await screen.findByRole("textbox", { name: "Anotar" });
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
}
const tools = () => screen.queryByRole("region", { name: "Ferramentas da vaga" });
const inTools = () => within(tools()!);
const press = (name: string) => fireEvent.click(inTools().getByRole("button", { name }));
const dialog = (name: string) => screen.getByRole("dialog", { name });
/** O que o quadro do contato não traz marcado: como foi e o que deu. */
const mark = (result: string, channel = "Ligação") => {
  const frame = within(dialog("Registrar contato"));
  fireEvent.click(frame.getByRole("radio", { name: channel }));
  fireEvent.click(frame.getByRole("radio", { name: result }));
};
/** O nome do botão que abre a vaga, quando a lista mandou convidar gente. */
const INVITE = "Convidar gente nova para a vaga";
const side = (name: "a empresa" | "o freelancer") =>
  within(screen.getByRole("group", { name: `Contato com ${name}` }));
const QUICK = ["Falei por telefone", "Falei no WhatsApp", "Não atendeu"];

beforeEach(() => {
  qc = new QueryClient();
  auth.permissions = ["JOBS", "FREELANCERS"];
  [...Object.values(api), ...Object.values(queue)].forEach((fn) => fn.mockReset());
  // A chave do detalhe da vaga desligada, como na Fila.
  vacancyOps.getVacancyOperations.mockReset().mockResolvedValue(null);
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("os botões", () => {
  const SHARED: [string, RegExp][] = [
    ["Manter o freelancer", /^Manter o freelancer$/],
    ["Aprovar em nome da empresa", /^Aprovar em nome da empresa$/],
    ["Mensagens prontas", /^Mensagens prontas$/],
    // Aqui o botão diz o que a lista mandou fazer.
    ["Ações da vaga", /^(Ações da vaga|Convidar .+ a vaga|Chamar um suplente)$/],
    ["Registrar contato", /^Registrar contato$/],
  ];
  const named = (within_: ReturnType<typeof within>) =>
    SHARED.filter(([, name]) => within_.queryByRole("button", { name })).map(([name]) => name);

  it.each<[string, SupportCaseItem]>([
    ["ninguém aceitou", supportCaseItem()],
    ["com dono", supportCaseItem({ status: "IN_PROGRESS" })],
    ["sem pedido de OK vivo", supportCaseItem({ reason: "RESERVE_APPROVAL", reserveApproval: null })],
    ["com pedido de OK vivo", supportCaseItem({ reason: "RESERVE_APPROVAL", reserveApproval: APPROVAL })],
    ["não respondeu se vai", prestartNoReplyCaseItem()],
    ["já confirmou", prestartNoReplyCaseItem({}, { checkStatus: "CONFIRMED" })],
    ["contestação de presença", supportCaseItem({ reason: "ATTENDANCE_DISPUTE" })],
    ["não iniciado", supportCaseItem({ reason: "NOT_STARTED" })],
    ["início sem prova", supportCaseItem({ reason: "START_UNPROVEN" })],
    ["não chegou", notArrivedCaseItem()],
  ])("%s: os mesmos do cartão da Fila", async (_, item) => {
    const card = render(
      wrap(
        <SupportCaseCard
          item={item}
          now={NOW}
          cutoffLabel="16h30"
          myAdminId="adm-1"
          assuming={false}
          onAssume={vi.fn()}
          onOpenDialog={vi.fn()}
        />,
      ),
    );
    const expected = named(within(card.container));
    card.unmount();
    expect(expected.length).toBeGreaterThan(0);
    await show(presence(), item);
    expect(named(inTools())).toEqual(expected);
  });

  it("decidir, fechar e assumir não são ferramentas: o caso já tem o lugar deles", async () => {
    await show(presence(), notArrivedCaseItem());
    for (const name of ["Falta confirmada", "Não foi falta", "Fechar caso", "Assumir"]) {
      expect(inTools().queryByRole("button", { name })).toBeNull();
    }
    expect(inTools().queryByRole("link", { name: /Decidir em/ })).toBeNull();
  });

  it("o relógio da notícia, o escalado e quantos contatos já houve", async () => {
    await show(
      presence(),
      supportCaseItem({
        reason: "ATTENDANCE_DISPUTE",
        newsDueAt: brt("2026-11-07T15:00:00").toISOString(),
        escalatedAt: brt("2026-11-07T14:00:00").toISOString(),
        contactsCount: 2,
      }),
    );
    expect(tools()).toHaveTextContent("A empresa espera notícia há 10 min");
    expect(tools()).toHaveTextContent("Escalado às 14h");
    expect(tools()).toHaveTextContent("Contatos registrados: 2");
  });

  it("nenhum contato: diz que não há", async () => {
    await show(presence(), supportCaseItem({ contactsCount: 0 }));
    expect(tools()).toHaveTextContent("Contatos registrados: nenhum");
  });

  it("nada na tela manda procurar na Fila, que saiu do menu", async () => {
    await show(staffing("fila-1"), prestartNoReplyCaseItem());
    expect(tools()!.textContent).not.toMatch(/\bFila\b/);
  });

  it("todo alvo tem 44 px no toque", async () => {
    await show(presence(), prestartNoReplyCaseItem());
    const targets = [...inTools().getAllByRole("button"), ...inTools().getAllByRole("link")];
    expect(targets.length).toBeGreaterThan(5);
    for (const el of targets) expect(el.className).toContain("min-h-11");
  });
});

describe("quem chamar", () => {
  const people = () =>
    within(inTools().getByRole("list", { name: "Quem chamar" }))
      .getAllByRole("listitem")
      .map((li) => li.textContent);

  it("na ordem, com o número escrito, Ligar e WhatsApp", async () => {
    await show(staffing("fila-1"), prestartNoReplyCaseItem());
    expect(tools()).toHaveTextContent("Ana Souza não respondeu à confirmação do dia");
    expect(people()[0]).toMatch(/^1 · Freelancer · Ana Souza\(11\) 97777-6666/);
    expect(people()[0]).toContain("Pergunte se vai hoje às 18h.");
    expect(people()[1]).toMatch(/^2 · Empresa · Carla Souza\(11\) 98888-7777/);
    expect(inTools().getByRole("link", { name: "Ligar para Ana Souza" })).toHaveAttribute(
      "href",
      "tel:+5511977776666",
    );
    const chat = inTools().getByRole("link", { name: "WhatsApp de Ana Souza (abre em outra aba)" });
    expect(chat).toHaveAttribute("target", "_blank");
    expect(chat).toHaveAttribute("rel", "noopener");
    const url = new URL(chat.getAttribute("href")!);
    expect(url.pathname).toBe("/5511977776666");
    expect(url.searchParams.get("text")).toMatch(/^Oi, Ana! .* Você vai\?$/);
  });

  it("sem telefone no cadastro: diz isso e leva à vaga", async () => {
    await show(
      staffing("fila-1"),
      supportCaseItem({ contractor: { contactName: null, phone: null } }),
    );
    expect(people()).toHaveLength(1);
    expect(people()[0]).toMatch(/^Empresa · Bar do Zé/);
    expect(people()[0]).toContain("Sem telefone no cadastro.");
    expect(inTools().queryByRole("link", { name: /Ligar|WhatsApp/ })).toBeNull();
    expect(inTools().getByRole("link", { name: "Abrir a vaga (abre em outra aba)" })).toHaveAttribute(
      "href",
      "/jobs?vaga=vac-1",
    );
  });

  it("número que o WhatsApp não aceita: só Ligar", async () => {
    await show(
      staffing("fila-1"),
      supportCaseItem({ contractor: { contactName: "Carla", phone: "33334444" } }),
    );
    expect(inTools().getByRole("link", { name: "Ligar para Carla" })).toBeInTheDocument();
    expect(inTools().queryByRole("link", { name: /WhatsApp/ })).toBeNull();
  });
});

describe("não chegou: o que a Fila mostra antes de decidir", () => {
  const known = () =>
    within(inTools().getByRole("list", { name: "O que já se sabe" }))
      .getAllByRole("listitem")
      .map((li) => li.textContent);
  const operations = {
    arrivalCheck: { answer: "NOT_ARRIVED", outcome: "CALLED" },
    principal: { candidacyId: "cand-1", name: "Ana Souza" },
    arrivalSignal: { text: "Chegou às 18h31, a 40 m (app)", status: "INSIDE" },
  };
  const FAILED = /Não conseguimos ler se o suplente foi chamado nem o sinal de chegada/;

  it("o suplente, o sinal de chegada do celular e a falta que já existe", async () => {
    vacancyOps.getVacancyOperations.mockResolvedValue(operations);
    await show(
      presence(),
      notArrivedCaseItem({
        notArrivedReview: notArrivedReview({
          infraction: {
            id: "inf-1",
            type: "NO_SHOW",
            status: "PENDING",
            pointsLost: 5,
            createdBy: "attendance_v2",
            fromThisReport: false,
          },
        }),
      }),
    );
    expect(vacancyOps.getVacancyOperations.mock.calls[0][0]).toBe("vac-na");
    await waitFor(() => expect(known().length).toBeGreaterThan(3));
    const lines = known();
    expect(lines).toContain("Suplente: foi chamado logo depois do “Não chegou”.");
    expect(lines).toContain("Sinal de chegada do app de Ana: Chegou às 18h31, a 40 m (app)");
    expect(lines.some((line) => /^Ana já tem uma falta deste serviço/.test(line!))).toBe(true);
    expect(tools()).not.toHaveTextContent(FAILED);
    // Aqui os botões da decisão têm outros nomes: a dica da Fila mandaria procurar o que não há.
    expect(tools()).not.toHaveTextContent("Decida a falta neste caso");
  });

  it("o detalhe da vaga não veio: diz que falta essa prova e onde ver", async () => {
    vacancyOps.getVacancyOperations.mockRejectedValue(httpError(500, "X"));
    await show(presence(), notArrivedCaseItem());
    await waitFor(() => expect(tools()).toHaveTextContent(FAILED));
    expect(known()[0]).toMatch(/^Freelancer: Ana Souza/);
    expect(inTools().getByRole("link", { name: "Abrir a vaga (abre em outra aba)" })).toHaveAttribute(
      "href",
      "/jobs?vaga=vac-na",
    );
  });

  it("com a chave desse detalhe desligada, só o que a Fila também mostra", async () => {
    await show(presence(), notArrivedCaseItem());
    expect(known().join(" ")).not.toMatch(/Suplente:|Sinal de chegada/);
    expect(tools()).not.toHaveTextContent(FAILED);
  });

  it("já decidido na Fila: como terminou, no lugar dos fatos", async () => {
    await show(
      presence(),
      notArrivedCaseItem({
        notArrivedReview: notArrivedReview({
          state: "DISMISSED",
          canDecide: false,
          closedBy: "SUPPORT",
          decidedBy: { adminId: "adm-2", name: "Fulana" },
        }),
      }),
    );
    expect(tools()).toHaveTextContent("Não foi falta, decidido por Fulana.");
    expect(inTools().queryByRole("list", { name: "O que já se sabe" })).toBeNull();
    expect(vacancyOps.getVacancyOperations).not.toHaveBeenCalled();
  });

  it("nos outros motivos não há essa lista, nem o pedido", async () => {
    await show(presence(), supportCaseItem({ reason: "NOT_STARTED" }));
    expect(inTools().queryByRole("list", { name: "O que já se sabe" })).toBeNull();
    expect(vacancyOps.getVacancyOperations).not.toHaveBeenCalled();
  });
});

describe("os quadros da Fila", () => {
  it.each([
    ["Chamar um suplente", "Chamar um suplente", "suplentes da vaga", prestartNoReplyCaseItem()],
    [INVITE, INVITE, "convite já aberto", supportCaseItem()],
    ["Convidar quem combina com a vaga", "Convidar quem combina com a vaga", "convite já aberto", supportCaseItem({ reason: "QUEUE_EMPTY" })],
    ["Ações da vaga", "Ações da vaga", "convite fechado", supportCaseItem({ reason: "NO_SHOW" })],
    ["Manter o freelancer", "Manter Ana na vaga?", "Confirmar: Ana vai", prestartNoReplyCaseItem()],
    [
      "Aprovar em nome da empresa",
      "Aprovar em nome da empresa",
      "vac-1/ped-1",
      supportCaseItem({ reason: "RESERVE_APPROVAL", reserveApproval: APPROVAL }),
    ],
  ])("%s abre o quadro que já existe", async (button, name, text, item) => {
    await show(staffing("fila-1"), item);
    press(button);
    expect(dialog(name)).toHaveTextContent(text);
  });

  it("quem veio convidar acha o convite antes do Ligar; quem veio chamar suplente, os suplentes", async () => {
    await show(staffing("fila-1"));
    press(INVITE);
    const order = (...texts: string[]) => {
      const text = document.querySelector('[role="dialog"]')!.textContent!;
      const at = texts.map((t) => text.indexOf(t));
      expect(at).not.toContain(-1);
      expect(at).toEqual([...at].sort((a, b) => a - b));
    };
    order("convite já aberto", "suplentes da vaga", "Ligar");
    cleanup();
    qc.clear();
    await show(staffing("fila-1"), prestartNoReplyCaseItem());
    press("Chamar um suplente");
    order("suplentes da vaga", "convite fechado", "Ligar");
  });

  it("as mensagens usam o prazo da Fila, lido só ao abrir", async () => {
    await show(staffing("fila-1"));
    expect(queue.listSupportCases).not.toHaveBeenCalled();
    queue.listSupportCases.mockResolvedValue(supportCaseList({ firstNewsMinutes: 45 }));
    press("Mensagens prontas");
    expect(await screen.findByText(/te atualizo em 45 minutos/)).toBeInTheDocument();
    expect(dialog("Mensagens prontas")).toHaveTextContent("Aqui é Bruna, do suporte");
  });

  it("sem a lista da Fila, as mensagens usam 30 minutos", async () => {
    await show(staffing("fila-1"));
    queue.listSupportCases.mockRejectedValue(httpError(500, "X"));
    press("Mensagens prontas");
    expect(await screen.findByText(/te atualizo em 30 minutos/)).toBeInTheDocument();
  });

  it("fechar relê o caso e a Fila, e devolve o foco ao botão", async () => {
    await show(staffing("fila-1"));
    const button = inTools().getByRole("button", { name: INVITE });
    button.focus();
    fireEvent.click(button);
    const before = [api.getCase.mock.calls.length, queue.getSupportCase.mock.calls.length];
    vi.setSystemTime(NOW.getTime() + 60_000);
    fireEvent.click(within(dialog(INVITE)).getByRole("button", { name: "Fechar janela" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button).toHaveFocus();
    await waitFor(() => {
      expect(api.getCase.mock.calls.length).toBeGreaterThan(before[0]);
      expect(queue.getSupportCase.mock.calls.length).toBeGreaterThan(before[1]);
    });
  });

  it.each([
    ["das ferramentas", () => press("Registrar contato"), false],
    // Com as ferramentas ainda carregando, o botão está do lado da empresa.
    ["da empresa", () => fireEvent.click(side("a empresa").getByRole("button")), true],
  ])("quadro %s: a pendência que fecha no meio não leva o que se escrevia", async (_, openIt, slow) => {
    await (slow ? showSlow(staffing("fila-1")) : show(staffing("fila-1")));
    openIt();
    const note = within(dialog("Registrar contato")).getByRole("textbox", { name: /Observação/ });
    note.focus();
    fireEvent.change(note, { target: { value: "Falei com o gerente" } });
    const closed = staffing("fila-1");
    closed.stages[0].signals[0].state = "CLOSED";
    api.getCase.mockResolvedValue(closed);
    await act(async () => {
      await qc.invalidateQueries({ queryKey: ["admin", "cases", "detail"] });
    });
    await waitFor(() => expect(screen.getByText(/^Resolvido/)).toBeInTheDocument());
    expect(note).toBeInTheDocument();
    expect(note).toHaveValue("Falei com o gerente");
    // O botão que abriu o quadro já não existe: o foco vai para o título do caso.
    fireEvent.click(within(dialog("Registrar contato")).getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });
});

describe("registrar contato grava na Fila", () => {
  it("pelas ferramentas, com quem for", async () => {
    await show(presence(), supportCaseItem({ reason: "NOT_STARTED" }));
    queue.recordSupportContact.mockResolvedValue(supportCaseDetail());
    press("Registrar contato");
    const frame = within(dialog("Registrar contato"));
    fireEvent.click(frame.getByRole("radio", { name: "Outra pessoa" }));
    fireEvent.change(frame.getByRole("textbox", { name: "Nome de quem atendeu" }), {
      target: { value: "Gerente" },
    });
    mark("Não atendeu");
    fireEvent.click(frame.getByRole("button", { name: "Registrar contato" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(queue.recordSupportContact).toHaveBeenCalledWith("fila-1", {
      kind: "OTHER",
      name: "Gerente",
      channel: "CALL",
      result: "NO_ANSWER",
    });
    expect(api.registerCaseContact).not.toHaveBeenCalled();
  });

  it("quem está em Quem chamar não se repete embaixo", async () => {
    await show(presence(), supportCaseItem({ reason: "NOT_STARTED" }));
    expect(inTools().getAllByRole("link", { name: /^Ligar/ })).toHaveLength(2);
    expect(screen.queryByRole("group", { name: /^Contato com/ })).toBeNull();
    // A vaga tem dois escolhidos: a Fila não diz de quem é o caso, e o telefone fica com o lado dele.
    cleanup();
    qc.clear();
    await show(presence(), {
      ...supportCaseItem({ reason: "NOT_STARTED" }),
      people: [ANA, { ...ANA, candidacyId: "cand-2", name: "Bia" }],
    } as Partial<SupportCaseItem>);
    expect(screen.queryByRole("group", { name: "Contato com a empresa" })).toBeNull();
    expect(side("o freelancer").getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Registrar contato",
    ]);
  });

  it("do lado do freelancer, ele já vem marcado; do lado da empresa, a empresa", async () => {
    // Dois escolhidos: o lado do freelancer continua com o botão.
    await show(presence(), {
      ...supportCaseItem({ reason: "NOT_STARTED" }),
      people: [ANA, { ...ANA, candidacyId: "cand-2", name: "Bia" }],
    } as Partial<SupportCaseItem>);
    queue.recordSupportContact.mockResolvedValue(supportCaseDetail());
    const button = side("o freelancer").getByRole("button");
    fireEvent.click(button);
    const frame = within(dialog("Registrar contato"));
    expect(frame.getByRole("radio", { name: "Ana Souza (escolhido)" })).toBeChecked();
    expect(frame.getByRole("radio", { name: "Empresa" })).not.toBeChecked();
    mark("Não vai", "WhatsApp");
    fireEvent.click(frame.getByRole("button", { name: "Registrar contato" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(queue.recordSupportContact).toHaveBeenCalledWith("fila-1", {
      kind: "PROVIDER",
      candidacyId: "cand-ana",
      channel: "WHATSAPP",
      result: "WONT_GO",
    });
    expect(button).toHaveFocus();
    cleanup();
    qc.clear();
    await showSlow(presence());
    fireEvent.click(side("a empresa").getByRole("button"));
    expect(
      within(dialog("Registrar contato")).getByRole("radio", { name: "Empresa" }),
    ).toBeChecked();
  });

  it("a empresa não vai: ela fala, não atende ou retorna; trocar de pessoa pede o resultado de novo", async () => {
    await show(presence(), supportCaseItem({ reason: "NOT_STARTED" }));
    press("Registrar contato");
    const frame = within(dialog("Registrar contato"));
    const answers = () =>
      within(frame.getByRole("radiogroup", { name: "Resultado" }))
        .getAllByRole("radio")
        .map((r) => r.textContent);
    const send = frame.getByRole("button", { name: "Registrar contato" });
    // Dois para chamar: nada vem marcado, e a tela diz o que falta.
    for (const option of frame.getAllByRole("radio")) expect(option).not.toBeChecked();
    expect(send).toBeDisabled();
    expect(send).toHaveAccessibleDescription("Falta marcar: com quem, como, o resultado.");
    fireEvent.click(frame.getByRole("radio", { name: "Ana Souza (escolhido)" }));
    expect(answers()).toEqual(["Vai", "Não vai", "Não atendeu", "Vai pensar", "Outro"]);
    mark("Não vai");
    expect(send).toBeEnabled();
    fireEvent.click(frame.getByRole("radio", { name: "Empresa" }));
    expect(answers()).toEqual(["Falou", "Não atendeu", "Vai retornar"]);
    expect(send).toBeDisabled();
    expect(send).toHaveAccessibleDescription("Falta marcar: o resultado.");
  });

  it.each([
    ["fora da lista da vaga", "Outra Pessoa", [ANA, { ...ANA, candidacyId: "cand-2", name: "Bia" }]],
    ["com o nome de outra pessoa da vaga", "Ana Souza", [ANA, { ...ANA, candidacyId: "cand-2" }]],
  ])("freelancer %s: ninguém vem marcado, e nada sai sem escolher", async (_, name, people) => {
    await show(caseDetail({ case: { person: { providerGlobalId: "p-9", name } } }), {
      ...supportCaseItem({ reason: "NOT_STARTED" }),
      people,
    } as Partial<SupportCaseItem>);
    fireEvent.click(side("o freelancer").getByRole("button"));
    const frame = within(dialog("Registrar contato"));
    const who = within(frame.getByRole("radiogroup", { name: "Com quem?" }));
    for (const option of who.getAllByRole("radio")) expect(option).not.toBeChecked();
    mark("Não atendeu");
    expect(frame.getByText("Falta marcar: com quem.")).toBeInTheDocument();
    expect(frame.getByRole("button", { name: "Registrar contato" })).toBeDisabled();
    fireEvent.click(who.getByRole("radio", { name: "Empresa" }));
    expect(frame.getByRole("button", { name: "Registrar contato" })).toBeEnabled();
  });

  it("as ferramentas chegam com o quadro aberto: o que se escrevia fica", async () => {
    const arrive = await showSlow(staffing("fila-1"));
    fireEvent.click(side("a empresa").getByRole("button"));
    const note = within(dialog("Registrar contato")).getByRole("textbox", { name: /Observação/ });
    fireEvent.change(note, { target: { value: "Falei com o gerente" } });
    await arrive();
    expect(await screen.findByRole("list", { name: "Quem chamar" })).toBeInTheDocument();
    // O telefone foi para "Quem chamar", e o botão que abriu o quadro saiu com ele.
    expect(screen.queryByRole("group", { name: "Contato com a empresa" })).toBeNull();
    expect(note).toBeInTheDocument();
    expect(note).toHaveValue("Falei com o gerente");
    fireEvent.click(within(dialog("Registrar contato")).getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });

  it("dois alarmes na mesma vaga: cada um com as suas ferramentas e o seu contato", async () => {
    await show(staffing("al-1", "al-2"));
    queue.recordSupportContact.mockResolvedValue(supportCaseDetail());
    const second = within(inTools().getByRole("group", { name: "Alarme al-2" }));
    expect(inTools().getByRole("group", { name: "Alarme al-1" })).toBeInTheDocument();
    fireEvent.click(second.getByRole("button", { name: "Registrar contato" }));
    mark("Falou");
    fireEvent.click(
      within(dialog("Registrar contato")).getByRole("button", { name: "Registrar contato" }),
    );
    await waitFor(() => expect(queue.recordSupportContact).toHaveBeenCalled());
    expect(queue.recordSupportContact.mock.calls[0][0]).toBe("al-2");
  });
});

describe("qual pendência recebe o contato rápido", () => {
  const ONE = ["Registrar contato"];
  const labels = (who: "a empresa" | "o freelancer") =>
    side(who).getAllByRole("button").map((b) => b.textContent);
  /** Cada alarme responde do seu jeito. */
  const showWith = async (data: CaseDetail, answers: Record<string, () => Promise<unknown>>) => {
    api.getCase.mockResolvedValue(data);
    queue.getSupportCase.mockImplementation((id: string) => answers[id]());
    await open();
  };
  const active = (id: string) => async () => supportCaseDetail({ people: [ANA], id });

  it.each<[string, () => Promise<unknown>]>([
    [
      "já fechou na Fila",
      async () => supportCaseDetail({ id: "al-1", status: "SAVED", closeReason: "SYSTEM_RESOLVED" }),
    ],
    ["não carregou", async () => Promise.reject(httpError(500, "X"))],
  ])("o primeiro alarme %s: vale o seguinte, que ainda está aberto", async (_, first) => {
    // O segundo ainda não respondeu: o contato da empresa está do lado dela, e já vai para ele.
    await showWith(staffing("al-1", "al-2"), { "al-1": first, "al-2": () => new Promise(() => {}) });
    queue.recordSupportContact.mockResolvedValue(supportCaseDetail());
    expect(labels("a empresa")).toEqual(ONE);
    fireEvent.click(side("a empresa").getByRole("button"));
    mark("Falou");
    fireEvent.click(
      within(dialog("Registrar contato")).getByRole("button", { name: "Registrar contato" }),
    );
    await waitFor(() => expect(queue.recordSupportContact).toHaveBeenCalled());
    expect(queue.recordSupportContact.mock.calls[0][0]).toBe("al-2");
  });

  it("a Fila não responde: os botões rápidos voltam, e o contato fica no caso", async () => {
    await showWith(presence(), { "fila-1": async () => Promise.reject(httpError(500, "X")) });
    expect(labels("a empresa")).toEqual(QUICK);
    expect(labels("o freelancer")).toEqual(QUICK);
    api.registerCaseContact.mockResolvedValue(presence());
    fireEvent.click(side("a empresa").getByRole("button", { name: "Não atendeu" }));
    await waitFor(() =>
      expect(api.registerCaseContact).toHaveBeenCalledWith("caso-1", {
        with: "COMPANY",
        channel: "CALL",
        result: "NO_ANSWER",
      }),
    );
  });

  it("carregando, o contato já vai para a Fila; com a releitura falhando, ele fica em Quem chamar", async () => {
    await showWith(presence(), { "fila-1": () => new Promise(() => {}) });
    expect(labels("a empresa")).toEqual(ONE);
    cleanup();
    qc.clear();
    await showWith(presence(), { "fila-1": active("fila-1") });
    queue.getSupportCase.mockRejectedValue(httpError(500, "X"));
    const before = queue.getSupportCase.mock.calls.length;
    await act(async () => {
      await qc.invalidateQueries({ queryKey: ["admin", "support-cases"] });
    });
    expect(queue.getSupportCase.mock.calls.length).toBeGreaterThan(before);
    expect(screen.queryByRole("group", { name: "Contato com a empresa" })).toBeNull();
    expect(inTools().getByRole("button", { name: "Registrar contato" })).toBeInTheDocument();
  });
});

describe("o contato gravado na Fila dá dono ao caso também na Central", () => {
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  const PATHS: [string, (data: CaseDetail) => Promise<void>][] = [
    [
      "pelas ferramentas",
      async (data) => {
        await show(data);
        press("Registrar contato");
        mark("Falou");
      },
    ],
    [
      "pelo botão de um lado",
      async (data) => {
        const arrive = await showSlow(data);
        fireEvent.click(side("a empresa").getByRole("button"));
        mark("Falou");
        await arrive();
      },
    ],
  ];
  const inDialog = (name: string) =>
    fireEvent.click(within(dialog("Registrar contato")).getByRole("button", { name }));
  const owned = (adminId: string, name: string) =>
    presence({ case: { person: { providerGlobalId: "p-1", name: "Ana Souza" }, owner: { adminId, name } } });

  beforeEach(() => {
    queue.recordSupportContact.mockResolvedValue(supportCaseDetail());
    api.assumeCase.mockResolvedValue(owned("adm-1", "Bruna Lima"));
  });

  it.each(PATHS)("%s, caso sem dono: fica com quem ligou", async (_, openIt) => {
    await openIt(presence());
    inDialog("Registrar contato");
    expect(await screen.findByText(/Com você/)).toBeInTheDocument();
    expect(queue.recordSupportContact).toHaveBeenCalledTimes(1);
    expect(api.assumeCase.mock.calls).toEqual([["caso-1", false]]);
  });

  it.each(PATHS)("%s, caso com dono: a Central não muda", async (_, openIt) => {
    await openIt(owned("adm-2", "Fulana"));
    inDialog("Registrar contato");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await settle();
    expect(queue.recordSupportContact).toHaveBeenCalledTimes(1);
    expect(api.assumeCase).not.toHaveBeenCalled();
  });

  it.each(PATHS)("%s, cancelar ou a Fila recusar: ninguém pega o caso", async (_, openIt) => {
    await openIt(presence());
    queue.recordSupportContact.mockRejectedValue(httpError(500, "X"));
    inDialog("Registrar contato");
    await waitFor(() => expect(queue.recordSupportContact).toHaveBeenCalled());
    await settle();
    inDialog("Cancelar");
    await settle();
    expect(api.assumeCase).not.toHaveBeenCalled();
  });

  it("a Central falhou: o contato fica gravado, e Pegar para mim continua na tela", async () => {
    await show(presence());
    api.assumeCase.mockRejectedValue(httpError(500, "X"));
    press("Registrar contato");
    mark("Falou");
    inDialog("Registrar contato");
    await waitFor(() => expect(api.assumeCase).toHaveBeenCalledTimes(1));
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Pegar para mim" })).toBeEnabled();
  });
});

describe("quando as ferramentas não aparecem", () => {
  const expectQuick = (who: "a empresa" | "o freelancer") =>
    expect(side(who).getAllByRole("button").map((b) => b.textContent)).toEqual(QUICK);

  it("sem JOBS: nada das ferramentas, nenhum pedido à Fila, e o contato é o do caso", async () => {
    auth.permissions = ["FREELANCERS", "FINANCE"];
    await show(presence());
    expect(tools()).toBeNull();
    expect(queue.getSupportCase).not.toHaveBeenCalled();
    expectQuick("a empresa");
    expectQuick("o freelancer");
  });

  it.each([
    ["a pendência é de outra tela", caseSignal({ source: "ATTENDANCE_FLOW" })],
    ["a pendência da Fila já fechou", caseSignal({ state: "CLOSED" })],
  ])("%s", async (_, signal) => {
    await show(presence({ stages: [caseStage({ signals: [signal] })] }));
    expect(tools()).toBeNull();
    expect(queue.getSupportCase).not.toHaveBeenCalled();
    expectQuick("a empresa");
  });
});

describe("espera e erro", () => {
  it("carregando: um esqueleto, sem travar o resto do caso", async () => {
    api.getCase.mockResolvedValue(presence());
    queue.getSupportCase.mockReturnValue(new Promise(() => {}));
    await open();
    expect(inTools().getByLabelText("Carregando as ferramentas da vaga")).toBeInTheDocument();
    expect(inTools().queryByRole("button")).toBeNull();
    expect(queue.getSupportCase).toHaveBeenCalledTimes(1);
  });

  it("erro: a frase, Tentar de novo e a tela de antes", async () => {
    api.getCase.mockResolvedValue(presence());
    queue.getSupportCase.mockRejectedValue(httpError(500, "X"));
    await open();
    expect(tools()).toHaveTextContent("Não conseguimos carregar as ferramentas desta vaga.");
    expect(inTools().getByRole("link", { name: "Abrir na tela de antes (abre em outra aba)" })).toHaveAttribute(
      "href",
      "/fila-do-suporte?caso=fila-1",
    );
    queue.getSupportCase.mockResolvedValue(supportCaseDetail({ people: [ANA] }));
    press("Tentar de novo");
    expect(await inTools().findByRole("button", { name: INVITE })).toBeInTheDocument();
  });

  it("a releitura que falha mantém o que já estava na tela", async () => {
    await show(staffing("fila-1"));
    queue.getSupportCase.mockRejectedValue(httpError(500, "X"));
    vi.setSystemTime(NOW.getTime() + 60_000);
    const before = queue.getSupportCase.mock.calls.length;
    await act(async () => {
      await qc.invalidateQueries({ queryKey: ["admin", "cases", "detail"] });
    });
    await waitFor(() => expect(queue.getSupportCase.mock.calls.length).toBeGreaterThan(before));
    expect(inTools().getByRole("button", { name: INVITE })).toBeInTheDocument();
  });

  it("a Fila já fechou e a Central ainda não viu: diz isso, e o contato volta a ser o do caso", async () => {
    await show(presence(), supportCaseItem({ status: "SAVED", closeReason: "SYSTEM_RESOLVED" }));
    expect(tools()).toHaveTextContent(
      "Esta parte já foi fechada. Este caso se atualiza aqui em cerca de 2 minutos.",
    );
    expect(inTools().queryByRole("button")).toBeNull();
    expect(inTools().queryByRole("list")).toBeNull();
    expect(side("a empresa").getAllByRole("button")).toHaveLength(3);
  });

  it("Fila desligada: diz isso, sem Tentar de novo, e o contato volta a ser o do caso", async () => {
    api.getCase.mockResolvedValue(presence());
    queue.getSupportCase.mockRejectedValue(httpError(404, "FEATURE_DISABLED"));
    await open();
    expect(tools()).toHaveTextContent("As ferramentas da vaga estão desligadas.");
    expect(inTools().queryByRole("button")).toBeNull();
    expect(side("a empresa").getAllByRole("button")).toHaveLength(3);
  });
});
