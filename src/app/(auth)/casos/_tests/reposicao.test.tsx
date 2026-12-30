import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

// Como a API manda: três respostas presas ao alarme mais antigo, sem valor, e só "Ninguém
// assumiu" pede texto (a Fila recusa "não conseguimos" sem motivo).
const answer = (choice: string, label: string, needsNote = false) =>
  caseChoice({
    choice,
    signalId: "al-1",
    label,
    confirmLabel: label,
    needsNote,
    amountInCents: null,
    effects: {
      money: "Nada muda no dinheiro.",
      penalty: "Nenhuma.",
      notice: "Nenhum aviso sai. A vaga não muda: só se fecham os alarmes de falta de gente dela.",
      undo: "Dá para reabrir o caso na Central.",
    },
  });
const trio = [
  answer("STAFFING_SOLVED", "Alguém assumiu a vaga"),
  answer("STAFFING_NOT_SOLVED", "Ninguém assumiu", true),
  answer("STAFFING_COMPANY_CANCELLED", "A empresa cancelou"),
];
const alarm = (id: string) =>
  caseSignal({
    id,
    source: "QUEUE_STAFFING",
    sourceId: `fila-${id}`,
    label: `Alarme ${id}`,
    today: { label: "Fila do suporte", path: `/fila-do-suporte?caso=fila-${id}`, warning: null },
  });
const stage = (over: Parameters<typeof caseStage>[0] = {}) =>
  caseStage({ stage: "STAFFING", choices: trio, signals: [alarm("al-1")], ...over });
const VACANCY = { label: "Abrir a vaga", path: "/jobs?vaga=vaga-9" };
const detail = (over: Parameters<typeof caseDetail>[0] = {}) =>
  caseDetail({
    case: {
      kind: "STAFFING",
      stage: "STAFFING",
      person: null,
      contacts: { person: null, company: { name: "Bar Exemplo", phone: "11933334444" } },
    },
    stages: [stage()],
    links: [VACANCY],
    ...over,
  });
const answered = {
  outcome: {
    result: "CONFIRMED",
    replayed: false,
    effects: [{ ok: true, text: "Os alarmes de falta de gente desta vaga foram fechados." }],
    message: "Os alarmes de falta de gente desta vaga foram fechados.",
  },
  detail: null,
};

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
const noteBox = () => screen.queryByRole("textbox", { name: "O que você conferiu?" });
const write = (value: string) => fireEvent.change(noteBox()!, { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
/** O link de dentro da etapa. O cabeçalho do caso tem outro igual. */
const callLink = () =>
  within(document.querySelector<HTMLElement>('[id^="etapa-"]')!.closest("section")!).queryByRole(
    "link",
    { name: "Abrir a vaga (abre em outra aba)" },
  );
const todayLinks = () => screen.queryAllByRole("link", { name: /Decidir (em|lá)/ });
const WATCHING =
  "O sistema está procurando alguém. O caso volta para você se faltar pouco para começar e a vaga continuar vazia.";

beforeEach(() => {
  qc = new QueryClient();
  Object.values(api).forEach((fn) => fn.mockReset());
  api.decideCase.mockResolvedValue(answered);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("falta de gente (fatia 6b)", () => {
  it.each(["Alguém assumiu a vaga", "A empresa cancelou"])(
    '"%s" não tem campo de texto e envia note vazio',
    async (label) => {
      await show();
      expect(screen.getByRole("group", { name: "A vaga foi resolvida?" })).toBeInTheDocument();
      fireEvent.click(radio(label));
      expect(noteBox()).toBeNull();
      click(label);
      await waitFor(() => expect(api.decideCase).toHaveBeenCalledTimes(1));
      expect(api.decideCase.mock.calls[0][1]).toMatchObject({
        stage: "STAFFING",
        signalId: "al-1",
        note: "",
      });
      expect(
        await screen.findByText("Os alarmes de falta de gente desta vaga foram fechados."),
      ).toBeInTheDocument();
    },
  );

  it('"Ninguém assumiu" pede de 10 a 500 letras', async () => {
    await show();
    fireEvent.click(radio("Ninguém assumiu"));
    write("curto");
    click("Ninguém assumiu");
    expect(
      screen.getByText("Escreva pelo menos 10 letras. Faltam 5."),
    ).toBeInTheDocument();
    write("a".repeat(501));
    click("Ninguém assumiu");
    expect(screen.getByText("Aqui o texto vai até 500 letras. Encurte.")).toBeInTheDocument();
    expect(api.decideCase).not.toHaveBeenCalled();
    write("Liguei para todos.");
    click("Ninguém assumiu");
    await waitFor(() => expect(api.decideCase.mock.calls[0][1].note).toBe("Liguei para todos."));
  });

  it("trocar para uma resposta sem texto esconde o campo; voltar traz o que foi escrito", async () => {
    await show();
    fireEvent.click(radio("Ninguém assumiu"));
    write("Liguei para todos.");
    fireEvent.click(radio("Alguém assumiu a vaga"));
    expect(noteBox()).toBeNull();
    fireEvent.click(radio("Ninguém assumiu"));
    expect(noteBox()).toHaveValue("Liguei para todos.");
    fireEvent.click(radio("A empresa cancelou"));
    click("A empresa cancelou");
    await waitFor(() => expect(api.decideCase.mock.calls[0][1].note).toBe(""));
  });

  it("o link da vaga vem acima da pergunta, em outra aba", async () => {
    await show();
    const link = callLink()!;
    expect(link).toHaveAttribute("href", "/jobs?vaga=vaga-9");
    expect(link).toHaveAttribute("target", "_blank");
    expect(
      link.compareDocumentPosition(screen.getByRole("group", { name: "A vaga foi resolvida?" })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('"A empresa cancelou" diz que a vaga continua aberta, com o link para cancelar', async () => {
    const open = "Nenhum aviso sai. A vaga continua aberta. Para cancelar, abra a vaga.";
    const choices = trio.map((c) =>
      c.choice === "STAFFING_COMPANY_CANCELLED" ? { ...c, effects: { ...c.effects, notice: open } } : c,
    );
    await show(detail({ stages: [stage({ choices })] }));
    // Antes de escolher: a frase ficava escondida atrás do botão fixo do celular.
    expect(radio("A empresa cancelou")).toHaveAccessibleDescription(open);
    expect(
      screen.getByRole("link", { name: "Abrir a vaga para cancelar (abre em outra aba)" }),
    ).toHaveAttribute("href", "/jobs?vaga=vaga-9");
    fireEvent.click(radio("A empresa cancelou"));
    expect(screen.getAllByText(open)).toHaveLength(1);
  });

  it("o freelancer não disse se vai: a pergunta é se ele vai", async () => {
    const choices = [{ ...trio[0], label: "Ele vai", confirmLabel: "Ele vai" }, ...trio.slice(1)];
    await show(detail({ stages: [stage({ choices })] }));
    expect(screen.getByRole("group", { name: "Ele vai trabalhar?" })).toBeInTheDocument();
  });

  it("sem a vaga em links, não há link", async () => {
    await show(detail({ links: [] }));
    expect(callLink()).toBeNull();
  });

  it.each([
    ["etapa resolvida", stage({ state: "DONE", signals: [{ ...alarm("al-1"), state: "CLOSED" }], choices: [] })],
    ["outra etapa", caseStage()],
  ])("%s: não há link da vaga", async (_, only) => {
    await show(detail({ stages: [only] }));
    expect(callLink()).toBeNull();
  });

  it("dois alarmes na vaga: a resposta vale para os dois, sem atalho sobrando", async () => {
    await show(detail({ stages: [stage({ signals: [alarm("al-1"), alarm("al-2")] })] }));
    const staffing = within(screen.getByRole("region", { name: "Sem gente" }));
    expect(staffing.getByText(/Alarme al-2/)).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(todayLinks()).toHaveLength(0);
  });

  it("travada com saída e dois alarmes: cada alarme mantém o seu link para a Fila", async () => {
    const path = "/fila-do-suporte?caso=fila-al-1";
    const choices = trio.map((c) => ({
      ...c,
      enabled: false,
      disabledReason: "Por aqui ainda não dá para fechar o alarme.",
      disabledPath: path,
    }));
    await show(detail({ stages: [stage({ choices, signals: [alarm("al-1"), alarm("al-2")] })] }));
    const links = screen.getAllByRole("link", { name: /Decidir em Fila do suporte/ });
    expect(links.map((l) => l.getAttribute("href")).sort()).toEqual([
      path,
      "/fila-do-suporte?caso=fila-al-2",
    ]);
  });

  it("sistema cuidando: a frase, sem formulário; a Fila e o suplente continuam à mão", async () => {
    await show(detail({ stages: [stage({ state: "WATCHING" })] }));
    expect(screen.getByText(WATCHING)).toBeInTheDocument();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(noteBox()).toBeNull();
    expect(screen.getByRole("link", { name: /Decidir em Fila do suporte/ })).toBeInTheDocument();
    expect(callLink()).toBeInTheDocument();
  });

  it("chamando uma pessoa, a frase do sistema não aparece", async () => {
    await show();
    expect(screen.queryByText(WATCHING)).toBeNull();
  });

  it("Fila desligada: três travadas com o motivo, sem atalho para decidir", async () => {
    const off = "A Fila do suporte está desligada. Por aqui não dá para fechar o alarme.";
    const choices = trio.map((c) => ({ ...c, enabled: false, disabledReason: off }));
    await show(detail({ stages: [stage({ choices })] }));
    expect(screen.getAllByText(off)).toHaveLength(3);
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(todayLinks()).toHaveLength(0);
  });

  it("vaga sem ninguém: dá para registrar o contato com a empresa, e ele vai para a Fila", async () => {
    await show();
    const company = within(screen.getByRole("group", { name: "Contato com a empresa" }));
    expect(company.getByRole("link", { name: /^Ligar/ })).toBeInTheDocument();
    expect(company.getAllByRole("button").map((b) => b.textContent)).toEqual(["Registrar contato"]);
  });
});
