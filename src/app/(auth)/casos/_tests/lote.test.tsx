import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CASE_SUBJECT_NUMBERS,
  caseCounts,
  casePage,
} from "@/modules/admin/application/cases.test-fixtures";

// O lote passa pelo cliente de verdade: endereço, campos e leitura da resposta entram no teste.
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), base: [] as string[] }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: (base: string) => {
    http.base.push(base);
    return http;
  },
}));
const api = vi.hoisted(() => ({ listCases: vi.fn(), getCaseCounts: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/cases-api", () => ({ ...api, CASE_PAGE_SIZE: 50 }));
const suspensions = vi.hoisted(() => ({ listSuspensions: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/suspensions-api", () => suspensions);

const nav = vi.hoisted(() => ({ url: "/casos/lote" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.url.split("?")[0],
  useSearchParams: () => new URLSearchParams(nav.url.split("?")[1] ?? ""),
  useSelectedLayoutSegment: () => nav.url.split("?")[0].split("/")[2] ?? null,
  useRouter: () => ({ replace: vi.fn() }),
}));
const auth = vi.hoisted(() => ({ permissions: [] as string[] }));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({
    user: { id: "adm-1", name: "Bruna" },
    hasPermission: (p: string) => auth.permissions.includes(p),
  }),
}));
vi.mock("@/modules/auth/application/use-any-area-guard", () => ({
  useAnyAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/admin/application/use-support-requests", () => ({
  useSupportRequestsEnabled: () => ({ enabled: false, isLoading: false }),
}));
vi.mock("@/modules/admin/application/use-cities-catalog", () => ({
  useCitiesCatalog: () => ({ data: [] }),
}));

import CasesLayout from "../layout";
import CaseBatchPage from "../lote/page";

const httpError = (status: number, code = "X", message = "Frase da API.") =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message } },
  });

const item = (n: number, over: Record<string, unknown> = {}) => ({
  caseId: `caso-${n}`,
  version: n + 1,
  signalId: `sig-${n}`,
  personName: `Pessoa ${n}`,
  companyName: "Bar Exemplo",
  vacancyTitle: "Garçom",
  whenLabel: "27/12, 18h",
  waited: "O prazo acabou há 5 dias",
  ...over,
});
const items = (count: number) => Array.from({ length: count }, (_, i) => item(i + 1));
const choice = (name: string, label: string, notice: string, undo: string) => ({
  choice: name,
  label,
  confirmLabel: label,
  effects: { money: "Nada muda no dinheiro.", penalty: `Punição de ${label}.`, notice, undo },
});
const POINTS = choice("POINTS_ONLY", "Só os pontos", "Nenhum aviso sai agora.", "Sim, em Desfazer.");
const WARNING = choice(
  "WARNING",
  "Advertência",
  "O freelancer recebe aviso no app e também pode receber por WhatsApp e e-mail.",
  "Sim, em Desfazer.",
);
const LIFT = choice(
  "LIFT_SUSPENSION",
  "Tirar a suspensão",
  "O freelancer recebe aviso no app, se não houver outra suspensão valendo.",
  "Suspender de novo é outra decisão.",
);
const answer = (list: unknown[], over: Record<string, unknown> = {}) => ({
  data: {
    data: {
      kind: "NO_CONTEST",
      total: list.length,
      items: list,
      choices: [POINTS, WARNING],
      ...over,
    },
  },
});
const talk = (list: unknown[]) => answer(list, { kind: "TALK_WAITED", choices: [LIFT] });

type Sent = { caseId: string; expectedVersion: number; signalId: string; clientDecisionId: string };
const sentItems = (call: number) => http.post.mock.calls[call][1].items as Sent[];
const results = (list: Sent[], over: Record<string, object> = {}) => ({
  data: {
    data: {
      results: list.map(({ caseId }) => ({
        caseId,
        ok: true,
        code: null,
        message: "A decisão ficou registrada em Ocorrências.",
        ...over[caseId],
      })),
    },
  },
});
const allOk = async (_path: string, body: { items: Sent[] }) => results(body.items);

let qc: QueryClient;
/** Espera o que já respondeu chegar à tela. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));
const page = () => (
  <QueryClientProvider client={qc}>
    <CaseBatchPage />
  </QueryClientProvider>
);
async function open(url = "/casos/lote?tipo=sem-contestacao") {
  nav.url = url;
  const view = render(page());
  await settle();
  return view;
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => fireEvent.click(button(name));
const boxes = () => screen.getAllByRole<HTMLInputElement>("checkbox");
const mark = (...positions: number[]) => positions.forEach((p) => fireEvent.click(boxes()[p]));
const pick = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
const write = (text: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: "O que você conferiu?" }), {
    target: { value: text },
  });
const NOTE = "Ninguém respondeu no prazo.";
/** Marca todos, escolhe advertência, escreve a nota e envia. */
async function sendAll(count: number) {
  press("Marcar todos desta lista");
  pick("Advertência");
  write(NOTE);
  press(count === 1 ? "Dar advertência para 1 pessoa" : `Dar advertência para ${count} pessoas`);
  await settle();
}
const line = (n: number) =>
  within(screen.getByRole("list", { name: "Resultado" }))
    .getAllByRole("listitem")
    .find((li) => li.textContent!.startsWith(`Pessoa ${n} `))!;
const setOnline = (value: boolean) =>
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(value);
/** Sem internet também para as leituras, que ficam em pausa até ela voltar. */
const connection = (value: boolean) =>
  act(async () => {
    setOnline(value);
    onlineManager.setOnline(value);
  });

beforeEach(() => {
  qc = new QueryClient();
  auth.permissions = ["JOBS", "FREELANCERS"];
  http.get.mockReset().mockResolvedValue(answer(items(3)));
  http.post.mockReset().mockImplementation(allOk);
  api.listCases.mockReset().mockResolvedValue(casePage());
  api.getCaseCounts.mockReset().mockResolvedValue(caseCounts(CASE_SUBJECT_NUMBERS));
  suspensions.listSuspensions.mockReset().mockResolvedValue({ items: [], legalNotice: "" });
});
afterEach(async () => {
  await connection(true);
  vi.restoreAllMocks();
});

describe("a lista", () => {
  it("abre com nada marcado e sem escolha; o botão não envia", async () => {
    await open();
    expect(http.base).toContain("/v1/bars-restaurants/admin/cases-batch");
    expect(http.get.mock.calls).toEqual([
      ["/options", { params: { kind: "NO_CONTEST" }, signal: expect.any(AbortSignal) }],
    ]);
    expect(boxes()).toHaveLength(3);
    expect(boxes().some((box) => box.checked)).toBe(false);
    for (const radio of screen.getAllByRole("radio")) expect(radio).not.toBeChecked();
    expect(button("Marque quem entra")).toBeDisabled();
    expect(screen.getByText("0 de 3 marcados")).toBeInTheDocument();
  });

  it("cada linha diz quem, onde, quando e há quanto tempo, e abre o caso em outra aba", async () => {
    await open();
    const row = boxes()[0].closest("li")!;
    expect(row).toHaveTextContent("Pessoa 1");
    expect(row).toHaveTextContent("Bar Exemplo · Garçom · 27/12, 18h");
    expect(row).toHaveTextContent("O prazo acabou há 5 dias");
    const link = within(row).getByRole("link", { name: /Abrir o caso de Pessoa 1/ });
    expect(link).toHaveAttribute("href", "/casos/caso-1");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("marcar todos marca só os desta lista, e o mesmo botão desmarca", async () => {
    await open();
    press("Marcar todos desta lista");
    expect(boxes().every((box) => box.checked)).toBe(true);
    expect(screen.getByText("3 de 3 marcados")).toBeInTheDocument();
    press("Desmarcar todos");
    expect(boxes().some((box) => box.checked)).toBe(false);
  });

  it("quando há mais do que a lista mostra, diz quantos são", async () => {
    http.get.mockResolvedValue(answer(items(3), { total: 60 }));
    await open();
    expect(screen.getByText(/Mostrando os 3 mais antigos de 60\./)).toBeInTheDocument();
  });

  it("a API lê no máximo 100: com 100, o total é '100 ou mais'", async () => {
    http.get.mockResolvedValue(answer(items(3), { total: 100 }));
    await open();
    expect(screen.getByText(/Mostrando os 3 mais antigos de 100 ou mais\./)).toBeInTheDocument();
  });

  // Nas faltas, a API corta em 100 e só depois tira as que ainda estão no prazo: o total cai.
  it.each([
    ["a API diz que há mais", { total: 97, hasMore: true }, "97 ou mais"],
    ["a API diz que são só esses", { total: 100, hasMore: false }, "100"],
  ])("%s: vale o que ela diz, e não a conta com 100", async (_name, over, total) => {
    http.get.mockResolvedValue(answer(items(3), over));
    await open();
    expect(screen.getByText(new RegExp(`Mostrando os 3 mais antigos de ${total}\\.`))).toBeInTheDocument();
  });

  it("linha que não dá para ler não some calada", async () => {
    http.get.mockResolvedValue(answer([item(1), { caseId: "caso-2" }]));
    await open();
    expect(boxes()).toHaveLength(1);
    expect(screen.getByText(/1 caso não pôde ser mostrado/)).toBeInTheDocument();
  });

  it.each([
    ["sem-contestacao", answer([]), "Nenhuma falta sem contestação para resolver em lote."],
    ["conversa", talk([]), "Nenhum suspenso esperando conversa para resolver em lote."],
  ])("vazia em %s: não diz que não há nenhum, e conta quem fica de fora", async (slug, body, text) => {
    http.get.mockResolvedValue(body);
    await open(`/casos/lote?tipo=${slug}`);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(
      screen.getByText(
        /Ficam de fora os casos que estão com outra pessoa e os que têm outra pendência aberta, como presença, dinheiro ou contestação\.$/,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("suspensos: explica por que o número pode ser maior que o da pergunta da lista", async () => {
    http.get.mockResolvedValue(talk(items(2)));
    await open("/casos/lote?tipo=conversa");
    expect(
      screen.getByText(/pode ser maior que o de “Suspenso, falta conversar”/),
    ).toBeInTheDocument();
  });

  it("carregando: o molde, sem nenhum número", async () => {
    http.get.mockReturnValue(new Promise(() => {}));
    await open();
    expect(screen.getByLabelText("Carregando os casos")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("não carregou: diz, e tentar de novo traz a lista", async () => {
    http.get.mockRejectedValueOnce(new AxiosError("caiu"));
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent("Não conseguimos carregar a lista.");
    press("Tentar de novo");
    await settle();
    expect(boxes()).toHaveLength(3);
  });

  it("aberta sem internet: diz que é a internet", async () => {
    await connection(false);
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Você está sem internet. Não conseguimos carregar a lista.",
    );
    expect(http.get).not.toHaveBeenCalled();
  });

  it.each([
    ["desligado na API (404)", 404],
    ["sem permissão na API (403)", 403],
  ])("%s: diz que não está disponível e volta para Casos", async (_name, status) => {
    http.get.mockRejectedValue(httpError(status, "FEATURE_DISABLED"));
    await open();
    expect(
      screen.getByText("Resolver vários de uma vez não está disponível para você agora."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voltar para Casos" })).toHaveAttribute("href", "/casos");
  });

  it("sem a área Freelancers, o mesmo aviso, sem pedir nada à API", async () => {
    auth.permissions = ["JOBS", "FINANCE"];
    await open();
    expect(screen.getByText(/não está disponível para você agora/)).toBeInTheDocument();
    expect(http.get).not.toHaveBeenCalled();
  });
});

describe("os dois lotes", () => {
  it("troca por link, guarda os filtros da lista e volta para eles", async () => {
    await open("/casos/lote?assunto=punicao&tipo=sem-contestacao");
    const current = screen.getByRole("link", { name: "Faltas que ninguém contestou" });
    expect(current).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Suspensos esperando conversa" })).toHaveAttribute(
      "href",
      "/casos/lote?assunto=punicao&tipo=conversa",
    );
    expect(screen.getByRole("link", { name: "Voltar para a lista" })).toHaveAttribute(
      "href",
      "/casos?assunto=punicao",
    );
  });

  it("mexer nos filtros ao lado tira o tipo do endereço, e o lote aberto e as marcas ficam", async () => {
    http.get.mockResolvedValue(talk(items(2)));
    const view = await open("/casos/lote?assunto=punicao&tipo=conversa");
    mark(0);
    nav.url = "/casos/lote?assunto=presenca";
    view.rerender(page());
    await settle();
    expect(screen.getByText("1 de 2 marcados")).toBeInTheDocument();
    expect(button("Tirar a suspensão de 1 pessoa")).toBeInTheDocument();
  });

  it("suspensos: uma escolha só, já valendo, com os 3 dias no pedido", async () => {
    http.get.mockResolvedValue(talk(items(2)));
    await open("/casos/lote?tipo=conversa");
    expect(http.get.mock.calls[0][1].params).toEqual({ kind: "TALK_WAITED", days: 3 });
    expect(screen.queryByRole("radio")).toBeNull();
    press("Marcar todos desta lista");
    expect(
      screen.getByText(
        "2 pessoas voltam a se candidatar agora, se não tiverem outra suspensão valendo. Para voltar atrás, só suspendendo de novo.",
      ),
    ).toBeInTheDocument();
    write(NOTE);
    press("Tirar a suspensão de 2 pessoas");
    await settle();
    expect(http.post.mock.calls[0]).toEqual([
      "/decisions",
      {
        kind: "TALK_WAITED",
        days: 3,
        choice: "LIFT_SUSPENSION",
        note: NOTE,
        items: [
          { caseId: "caso-1", expectedVersion: 2, signalId: "sig-1", clientDecisionId: expect.any(String) },
          { caseId: "caso-2", expectedVersion: 3, signalId: "sig-2", clientDecisionId: expect.any(String) },
        ],
      },
      { timeout: 60_000 },
    ]);
  });

  it("suspensos: diz quantas suspensões saíram, e que o caso continua se a falta espera decisão", async () => {
    http.get.mockResolvedValue(talk(items(2)));
    http.post.mockImplementationOnce(async (_path: string, body: { items: Sent[] }) =>
      results(body.items, {
        "caso-2": { ok: false, code: "BATCH_ITEM_FAILED", message: "Tente de novo." },
      }),
    );
    await open("/casos/lote?tipo=conversa");
    press("Marcar todos desta lista");
    write(NOTE);
    press("Tirar a suspensão de 2 pessoas");
    await settle();
    const stays = "Se a falta ainda não foi decidida, o caso continua em Punição.";
    expect(screen.getByRole("heading", { name: "1 de 2 suspensões tiradas." })).toHaveFocus();
    expect(screen.getByText(stays)).toBeInTheDocument();
    press("Tentar de novo os que falharam");
    await settle();
    expect(screen.getByRole("heading", { name: "Pronto: 2 suspensões tiradas." })).toBeInTheDocument();
    expect(screen.getByText(stays)).toBeInTheDocument();
  });

  it("nenhuma suspensão tirada: não fala do caso que continua", async () => {
    http.get.mockResolvedValue(talk(items(1)));
    http.post.mockRejectedValueOnce(httpError(429));
    await open("/casos/lote?tipo=conversa");
    mark(0);
    write(NOTE);
    press("Tirar a suspensão de 1 pessoa");
    await settle();
    expect(screen.getByRole("heading", { name: "0 de 1 suspensão tirada." })).toBeInTheDocument();
    expect(screen.queryByText(/o caso continua em Punição/)).toBeNull();
  });

  it("faltas: diz quantas foram decididas", async () => {
    http.get.mockResolvedValue(answer(items(1)));
    await open();
    await sendAll(1);
    expect(screen.getByRole("heading", { name: "Pronto: 1 falta decidida." })).toBeInTheDocument();
    expect(screen.queryByText(/o caso continua em Punição/)).toBeNull();
  });
});

describe("antes do botão", () => {
  it("o botão diz o verbo e o número, e a escolha diz o que acontece com os avisos", async () => {
    await open();
    mark(0, 2);
    expect(button("Escolha o que fazer")).toBeDisabled();

    pick("Advertência");
    expect(button("Dar advertência para 2 pessoas")).toBeEnabled();
    expect(
      screen.getByText(
        "2 pessoas recebem um aviso no app agora. Dá para desfazer uma por uma, dentro do caso.",
      ),
    ).toBeInTheDocument();
    // O aviso pode sair também por WhatsApp e e-mail: quem sabe é a API.
    expect(screen.getByText(/também pode receber por WhatsApp e e-mail/)).toBeInTheDocument();

    pick("Só os pontos");
    expect(button("Deixar só os pontos para 2 pessoas")).toBeEnabled();
    expect(
      screen.getByText("Ninguém é suspenso nem avisado. Os pontos já tirados continuam."),
    ).toBeInTheDocument();

    mark(2);
    expect(button("Deixar só os pontos para 1 pessoa")).toBeEnabled();
  });

  it("duas faltas com o mesmo nome podem ser da mesma pessoa: a conta é de casos", async () => {
    http.get.mockResolvedValue(answer([item(1), item(2, { personName: "Pessoa 1" })]));
    await open();
    press("Marcar todos desta lista");
    pick("Advertência");
    expect(button("Dar advertência em 2 casos")).toBeEnabled();
    expect(screen.getByText(/São 2 casos, e cada um manda um aviso no app agora\./)).toBeInTheDocument();
  });

  it("suspensos com o mesmo nome: também conta casos; um só, sem nome, é uma pessoa", async () => {
    http.get.mockResolvedValue(
      talk([item(1, { personName: null }), item(2), item(3, { personName: "Pessoa 2" })]),
    );
    await open("/casos/lote?tipo=conversa");
    mark(0);
    expect(boxes()[0].closest("li")).toHaveTextContent("Ninguém identificado");
    expect(button("Tirar a suspensão de 1 pessoa")).toBeEnabled();
    expect(screen.getByText(/^1 pessoa volta a se candidatar agora, se não tiver outra/)).toBeInTheDocument();
    mark(0, 1, 2);
    expect(button("Tirar a suspensão em 2 casos")).toBeEnabled();
    expect(screen.getByText(/^São 2 casos\. As pessoas deles voltam a se candidatar agora/)).toBeInTheDocument();
  });

  it("nota curta não envia: o erro fica no campo, com o foco", async () => {
    await open();
    mark(0);
    pick("Advertência");
    write("  curta   ");
    press("Dar advertência para 1 pessoa");
    expect(http.post).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Escreva pelo menos 10 letras. Faltam 5.",
    );
    expect(screen.getByRole("textbox")).toHaveFocus();
  });

  it("se só a advertência der para ler, ela não fica escolhida sozinha", async () => {
    http.get.mockResolvedValue(answer(items(1), { choices: [{ ...POINTS, label: "" }, WARNING] }));
    await open();
    mark(0);
    expect(screen.getByRole("radio", { name: "Advertência" })).not.toBeChecked();
    expect(button("Escolha o que fazer")).toBeDisabled();
  });

  it("escolha que esta tela não conhece não é oferecida", async () => {
    const suspend = choice("SUSPEND", "Suspender", "Avisa.", "Não.");
    http.get.mockResolvedValue(answer(items(1), { choices: [POINTS, WARNING, suspend] }));
    await open();
    expect(screen.getAllByRole("radio")).toHaveLength(2);
  });
});

describe("o envio", () => {
  it("vai em blocos de 5, um depois do outro, e diz quantos já foram", async () => {
    http.get.mockResolvedValue(answer(items(12)));
    const release: (() => void)[] = [];
    http.post.mockImplementation(
      (_path: string, body: { items: Sent[] }) =>
        new Promise((resolve) => release.push(() => resolve(results(body.items)))),
    );
    await open();
    await sendAll(12);
    const progress = () => document.querySelector('[aria-live="polite"]')!.textContent;
    expect(progress()).toContain("0 de 12");
    expect(http.post).toHaveBeenCalledTimes(1);
    release[0]();
    await settle();
    expect(progress()).toContain("5 de 12");
    expect(http.post).toHaveBeenCalledTimes(2);
    release[1]();
    await settle();
    expect(progress()).toContain("10 de 12");
    release[2]();
    await settle();

    expect([0, 1, 2].map((call) => sentItems(call).length)).toEqual([5, 5, 2]);
    const ids = [0, 1, 2].flatMap((call) => sentItems(call).map((i) => i.clientDecisionId));
    expect(new Set(ids).size).toBe(12);
    // Em faltas os dias não valem: não vão no pedido.
    expect(http.post.mock.calls[0][1]).toEqual({
      kind: "NO_CONTEST",
      choice: "WARNING",
      note: NOTE,
      items: expect.any(Array),
    });
    expect(screen.getByRole("heading", { name: "Pronto: 12 faltas decididas." })).toHaveFocus();
    expect(line(12)).toHaveTextContent("A decisão ficou registrada em Ocorrências.");
    expect(screen.queryByRole("button", { name: /Tentar de novo/ })).toBeNull();
  });

  it("dois toques seguidos mandam uma vez só", async () => {
    await open();
    mark(0);
    pick("Advertência");
    write(NOTE);
    const go = button("Dar advertência para 1 pessoa");
    act(() => {
      go.click();
      go.click();
    });
    await settle();
    expect(http.post).toHaveBeenCalledTimes(1);
  });

  it("ao terminar, relê os números, a lista e as telas de Punição; a do lote volta nova, sem marcas", async () => {
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    await open();
    await sendAll(3);
    expect(invalidate.mock.calls.map(([f]) => f?.queryKey)).toEqual([
      ["admin", "cases", "counts"],
      ["admin", "cases", "list"],
      ["admin", "suspensions"],
      ["admin", "occurrences"],
    ]);
    http.get.mockResolvedValue(answer([item(9)]));
    press("Ver o que falta");
    await settle();
    expect(boxes()).toHaveLength(1);
    expect(boxes()[0]).not.toBeChecked();
  });

  it("falha parcial: as falhas ficam com o motivo, e repetir usa o mesmo código, só nelas", async () => {
    http.post.mockImplementationOnce(async (_path: string, body: { items: Sent[] }) =>
      results(body.items, {
        "caso-1": {
          ok: false,
          code: "BATCH_ITEM_FAILED",
          message: "Não deu para decidir este caso agora. Tente de novo.",
        },
        "caso-3": {
          ok: false,
          code: "BATCH_NOT_ELIGIBLE",
          message: "Este caso mudou. Abra e decida um a um.",
        },
      }),
    );
    await open();
    await sendAll(3);
    expect(screen.getByRole("heading", { name: "1 de 3 faltas decididas." })).toBeInTheDocument();
    expect(line(1)).toHaveTextContent("Não deu para decidir este caso agora. Tente de novo.");
    expect(line(3)).toHaveTextContent("Este caso mudou. Abra e decida um a um.");
    expect(within(line(3)).getByRole("link", { name: /Abrir o caso de Pessoa 3/ })).toHaveAttribute(
      "href",
      "/casos/caso-3",
    );
    // Antes de confirmar a tela promete desfazer dentro do caso: o que deu certo também tem o link.
    expect(within(line(2)).getByRole("link", { name: /Abrir o caso de Pessoa 2/ })).toHaveAttribute(
      "href",
      "/casos/caso-2",
    );
    const [first] = sentItems(0);

    press("Tentar de novo os que falharam");
    await settle();
    // O que mudou não vai de novo: a versão é a mesma, e a resposta também seria.
    expect(sentItems(1)).toEqual([first]);
    expect(http.post.mock.calls[1][1]).toMatchObject({ choice: "WARNING", note: NOTE });
    expect(screen.getByRole("heading", { name: "2 de 3 faltas decididas." })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Tentar de novo/ })).toBeNull();
  });

  it.each([
    ["PENDING_EFFECT", true],
    ["CASE_DECISION_IN_PROGRESS", true],
    ["CASE_CHANGED", false],
    ["CASE_OWNER_REFUSED", false],
    ["CODIGO_NOVO", false],
  ])("%s: mostra a frase da API; dá para repetir: %s", async (code, again) => {
    http.post.mockImplementationOnce(async (_path: string, body: { items: Sent[] }) =>
      results(body.items, { "caso-1": { ok: false, code, message: "Frase da API." } }),
    );
    await open();
    await sendAll(3);
    expect(line(1)).toHaveTextContent("Frase da API.");
    // O que não deu certo vem primeiro, com o caminho para o caso.
    expect(screen.getByRole("list", { name: "Resultado" }).firstElementChild).toBe(line(1));
    expect(within(line(1)).getByRole("link", { name: /Abrir o caso/ })).toBeInTheDocument();
    expect(!!screen.queryByRole("button", { name: "Tentar de novo os que falharam" })).toBe(again);
  });

  it("sem resposta: não diz que falhou, para ali, e repetir manda o mesmo código", async () => {
    http.get.mockResolvedValue(answer(items(7)));
    http.post.mockRejectedValueOnce(new AxiosError("caiu"));
    await open();
    await sendAll(7);
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(line(1)).toHaveTextContent(/Não sabemos se valeu/);
    expect(line(6)).toHaveTextContent("Este não foi decidido.");
    const before = sentItems(0);

    press("Tentar de novo os que falharam");
    await settle();
    expect(sentItems(1)).toEqual(before);
    expect(sentItems(2).map((i) => i.caseId)).toEqual(["caso-6", "caso-7"]);
    expect(screen.getByRole("heading", { name: "Pronto: 7 faltas decididas." })).toBeInTheDocument();
  });

  it("resposta sem um dos casos, ou ilegível: aquele fica sem se saber", async () => {
    http.post.mockImplementationOnce(async (_path: string, body: { items: Sent[] }) =>
      results(body.items.slice(0, 1)),
    );
    await open();
    await sendAll(3);
    expect(line(1)).toHaveTextContent("A decisão ficou registrada");
    expect(line(2)).toHaveTextContent(/Não sabemos se valeu/);

    http.post.mockResolvedValueOnce({ data: "<html>" });
    press("Tentar de novo os que falharam");
    await settle();
    expect(line(2)).toHaveTextContent(/Não sabemos se valeu/);
  });

  it("duas pendências do mesmo caso: cada linha com a resposta dela", async () => {
    http.get.mockResolvedValue(answer([item(1), item(2, { caseId: "caso-1" })]));
    http.post.mockImplementationOnce(async () => ({
      data: {
        data: {
          results: [
            { caseId: "caso-1", ok: true, code: null, message: "Registrada." },
            { caseId: "caso-1", ok: false, code: "CASE_CHANGED", message: "O caso mudou." },
          ],
        },
      },
    }));
    await open();
    await sendAll(2);
    expect(line(1)).toHaveTextContent("Registrada.");
    expect(line(2)).toHaveTextContent("O caso mudou.");
  });

  it("sem internet nada sai, e o que estava em dúvida continua em dúvida", async () => {
    http.post.mockRejectedValueOnce(httpError(502));
    await open();
    await sendAll(1 + 2);
    setOnline(false);
    press("Tentar de novo os que falharam");
    await settle();
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(line(1)).toHaveTextContent(/Não sabemos se valeu/);
    expect(screen.getByRole("alert")).toHaveTextContent("Você está sem internet.");
  });

  it.each([
    [401, "Sua sessão acabou."],
    [404, "Resolver vários de uma vez não está disponível para você agora."],
    [429, "Não deu para enviar agora."],
  ])("a API recusa o bloco inteiro (%s): para, e diz que nada saiu", async (status, text) => {
    http.get.mockResolvedValue(answer(items(6)));
    http.post.mockRejectedValueOnce(httpError(status, "X", "Too Many Requests"));
    await open();
    await sendAll(6);
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(screen.queryByText(/Too Many Requests/)).toBeNull();
    for (const n of [1, 6]) expect(line(n)).toHaveTextContent("Este não foi decidido.");
    expect(screen.getByRole("heading", { name: "0 de 6 faltas decididas." })).toBeInTheDocument();
  });

  it("a internet caiu no meio: 'Ver o que falta' não mostra a lista velha como se fosse nova", async () => {
    http.get.mockResolvedValue(answer(items(7)));
    http.post.mockImplementationOnce(async (_path: string, body: { items: Sent[] }) => {
      await connection(false);
      return results(body.items);
    });
    await open();
    await sendAll(7);
    expect(screen.getByRole("alert")).toHaveTextContent("Você está sem internet. Paramos aqui.");

    press("Ver o que falta");
    await settle();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Você está sem internet. Não conseguimos carregar a lista.",
    );
    press("Tentar de novo");
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("Você está sem internet.");
    expect(http.get).toHaveBeenCalledTimes(1);

    // A internet voltou: a leitura em pausa anda sozinha, e só ficam os que faltam.
    http.get.mockResolvedValue(answer([item(6), item(7)]));
    await connection(true);
    await settle();
    expect(http.get).toHaveBeenCalledTimes(2);
    expect(boxes()).toHaveLength(2);
  });

  // Uma leitura com a sessão vencida apaga a sessão e leva ao login (`authed-client.ts`).
  it("sessão vencida no meio: nada é lido, e o resultado fica na tela", async () => {
    http.get.mockResolvedValue(answer(items(12)));
    http.post.mockImplementationOnce(allOk).mockRejectedValueOnce(httpError(401));
    nav.url = "/casos/lote?assunto=punicao&tipo=sem-contestacao";
    render(
      <QueryClientProvider client={qc}>
        <CasesLayout>
          <CaseBatchPage />
        </CasesLayout>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(suspensions.listSuspensions).toHaveBeenCalled());
    await settle();
    const reads = () =>
      [http.get, api.listCases, api.getCaseCounts, suspensions.listSuspensions].map(
        (read) => read.mock.calls.length,
      );
    const before = reads();
    await sendAll(12);
    expect(http.post).toHaveBeenCalledTimes(2);
    expect(reads()).toEqual(before);
    expect(screen.getByRole("alert")).toHaveTextContent(
      /^Sua sessão acabou\. Entre de novo e abra o lote: o que já valeu não aparece mais na lista\.$/,
    );
    expect(line(5)).toHaveTextContent("A decisão ficou registrada em Ocorrências.");
    for (const n of [6, 12]) expect(line(n)).toHaveTextContent("Este não foi decidido.");
  });

  it("quem sai da tela no meio não deixa o resto sendo decidido sozinho", async () => {
    http.get.mockResolvedValue(answer(items(8)));
    let release = () => {};
    http.post.mockImplementation(
      (_path: string, body: { items: Sent[] }) =>
        new Promise((resolve) => (release = () => resolve(results(body.items)))),
    );
    const view = await open();
    await sendAll(8);
    expect(screen.getByText(/Se sair agora, os que faltam não são enviados\./)).toBeInTheDocument();
    view.unmount();
    release();
    await settle();
    expect(http.post).toHaveBeenCalledTimes(1);
  });
});

describe("o link em Punição", () => {
  const link = () => screen.queryByRole("link", { name: "Resolver vários de uma vez" });
  const list = () => (
    <QueryClientProvider client={qc}>
      <CasesLayout>
        <p>coluna do caso</p>
      </CasesLayout>
    </QueryClientProvider>
  );
  async function openList(url: string) {
    nav.url = url;
    const view = render(list());
    await waitFor(() => expect(screen.queryByLabelText("Carregando os casos")).toBeNull());
    await settle();
    return view;
  }

  it("aparece quando a rota responde, e guarda os filtros da lista", async () => {
    await openList("/casos?assunto=punicao&dono=ninguem");
    expect(link()).toHaveAttribute(
      "href",
      "/casos/lote?assunto=punicao&dono=ninguem&tipo=sem-contestacao",
    );
  });

  it("em 'Suspenso, falta conversar', abre direto o lote dos suspensos", async () => {
    await openList("/casos?assunto=punicao&pergunta=conversa");
    expect(link()).toHaveAttribute(
      "href",
      "/casos/lote?assunto=punicao&pergunta=conversa&tipo=conversa",
    );
  });

  // Abaixo de 1280 px o lote cobre a lista: na volta, o foco não pode ir para o começo da página.
  it.each([
    ["de Punição: o foco volta para o link", "assunto=punicao", link],
    ["de outro assunto, sem o link: vai para o título", "assunto=presenca", () => screen.getByRole("heading", { name: "Casos" })],
  ])("voltar do lote para a lista %s", async (_name, filters, target) => {
    const view = await openList(`/casos/lote?${filters}&tipo=sem-contestacao`);
    expect(target()).not.toHaveFocus();
    nav.url = `/casos?${filters}`;
    view.rerender(list());
    expect(target()).toHaveFocus();
  });

  it.each([
    ["404", httpError(404, "FEATURE_DISABLED")],
    ["403", httpError(403)],
    ["sem resposta", new AxiosError("caiu")],
  ])("%s esconde o link, e pede uma vez só", async (_name, error) => {
    http.get.mockRejectedValue(error);
    await openList("/casos?assunto=punicao");
    expect(screen.getByRole("link", { name: "Ver quem está suspenso" })).toBeInTheDocument();
    expect(link()).toBeNull();
    expect(http.get).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["sem Freelancers", ["JOBS", "FINANCE"], "/casos?assunto=punicao"],
    ["em outro assunto", ["JOBS", "FREELANCERS"], "/casos?assunto=presenca"],
  ])("%s não aparece, e nada é pedido à API", async (_name, permissions, url) => {
    auth.permissions = permissions;
    await openList(url);
    expect(link()).toBeNull();
    expect(http.get).not.toHaveBeenCalled();
  });
});
