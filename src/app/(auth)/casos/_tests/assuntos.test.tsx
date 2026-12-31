import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  CASE_SUBJECT_NUMBERS,
  caseCounts,
  caseItem,
  casePage,
} from "@/modules/admin/application/cases.test-fixtures";

const api = vi.hoisted(() => ({ listCases: vi.fn(), getCaseCounts: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/cases-api", () => ({ ...api, CASE_PAGE_SIZE: 50 }));
// O lote tem teste próprio (`lote.test.tsx`): aqui a rota dele não responde.
vi.mock("@/modules/admin/infrastructure/case-batch-api", () => ({
  getCaseBatchOptions: vi.fn().mockRejectedValue(new Error("desligado")),
}));
vi.mock("@/modules/admin/infrastructure/suspensions-api", () => ({
  listSuspensions: () => Promise.resolve({ items: [], legalNotice: "" }),
}));

/** Um endereço de mentira que re-renderiza quando muda, como o do Next. */
const nav = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  return {
    url: "/casos",
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    go(url: string) {
      this.url = url;
      listeners.forEach((l) => l());
    },
  };
});
const useUrl = () =>
  useSyncExternalStore(
    nav.subscribe,
    () => nav.url,
    () => nav.url,
  );
vi.mock("next/navigation", () => ({
  usePathname: () => useUrl().split("?")[0],
  useSearchParams: () => new URLSearchParams(useUrl().split("?")[1] ?? ""),
  useSelectedLayoutSegment: () => null,
}));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ user: { id: "adm-1", name: "Bruna" }, hasPermission: () => true }),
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

/** Abre a tela no endereço e espera a lista e os números chegarem. */
async function open(url = "/casos") {
  nav.url = url;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CasesLayout>
        <p>coluna do caso</p>
      </CasesLayout>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.queryByLabelText("Carregando os casos")).toBeNull());
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
}
const lastFilters = () => api.listCases.mock.calls.at(-1)![0].filters;
const group = (name: string) => screen.getByRole("group", { name });
const names = (name: string) =>
  within(group(name))
    .getAllByRole("button")
    .map((b) => b.textContent);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const empty = () => void api.listCases.mockResolvedValue(casePage([], { total: 0 }));

beforeEach(() => {
  vi.spyOn(window.history, "replaceState").mockImplementation((_state, _title, url) =>
    nav.go(String(url)),
  );
  api.listCases.mockReset().mockResolvedValue(casePage([caseItem()], { total: 15 }));
  api.getCaseCounts.mockReset().mockResolvedValue(caseCounts(CASE_SUBJECT_NUMBERS));
});

describe("assuntos", () => {
  it("ficam à vista sem abrir nada, na ordem fixa, com o número e os urgentes", async () => {
    await open();
    expect(names("Assunto")).toEqual([
      "Todos 15",
      "Sem gente 1, 1 urgente",
      "Presença 4, 2 urgentes",
      "Punição 7, 1 urgente",
      "Dinheiro 2",
      "Conversas 1",
    ]);
    // Todo número da tela diz o que é.
    expect(screen.getByText(/^Urgente: é para agora ou passou do prazo/)).toBeInTheDocument();
    // Fora do quadro "Buscar e filtrar", que no celular começa fechado, e acima dele.
    const filter = screen.getByRole("button", { name: "Buscar e filtrar" });
    expect(group("Assunto").closest(".hidden")).toBeNull();
    expect(
      group("Assunto").compareDocumentPosition(filter) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Duas colunas no celular, sem rolagem para o lado.
    expect(group("Assunto")).toHaveClass("grid-cols-2", "sm:flex", "sm:flex-wrap");
    expect(screen.getByRole("button", { name: "Todos 15" })).toHaveAttribute("aria-pressed", "true");
  });

  it("escolher um assunto filtra a lista e não conta como filtro", async () => {
    await open();
    // O leitor de tela lê assunto, número e urgentes, com a pausa entre os dois números.
    press(/^Punição 7\s?, 1 urgente$/);
    await waitFor(() => expect(lastFilters().group).toBe("PENALTY"));
    expect(nav.url).toBe("/casos?assunto=punicao");
    expect(screen.getByRole("button", { name: /^Punição/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Buscar e filtrar" })).toBeInTheDocument();
    press("Todos 15");
    await waitFor(() => expect(lastFilters().group).toBeNull());
  });

  it("só aparecem os que a pessoa vê; um link para outro não diz que está tudo resolvido", async () => {
    api.getCaseCounts.mockResolvedValue(
      caseCounts({ ...CASE_SUBJECT_NUMBERS, visibleGroups: ["CONVERSATION", "STAFFING", "PRESENCE"] }),
    );
    empty();
    await open("/casos?assunto=punicao");
    expect(names("Assunto")).toEqual([
      "Todos 15",
      "Sem gente 1, 1 urgente",
      "Presença 4, 2 urgentes",
      "Conversas 1",
    ]);
    expect(screen.queryByRole("group", { name: "Pergunta" })).toBeNull();
    expect(screen.getByText("Você não tem acesso aos casos de Punição.")).toBeInTheDocument();
    expect(screen.queryByText(/Nada para resolver/)).toBeNull();
    press("Ver todos os casos");
    expect(nav.url).toBe("/casos");
  });

  it("sem os números não mostra 0 em lugar nenhum", async () => {
    api.getCaseCounts.mockRejectedValue(new Error("caiu"));
    await open("/casos?assunto=dinheiro");
    expect(names("Assunto")).toEqual([
      "Todos",
      "Sem gente",
      "Presença",
      "Punição",
      "Dinheiro",
      "Conversas",
    ]);
    expect(names("Pergunta")).toEqual(["Saque com falha", "Nota recusada", "Devolução parada"]);
  });

  // Com o assunto aberto, "Para resolver 15" contava a aba inteira ao lado de uma lista de 4.
  it("a situação mostra o número do assunto aberto, e os assuntos o da situação aberta", async () => {
    await open("/casos?assunto=presenca");
    expect(names("Situação dos casos")).toEqual([
      "Para resolver 4",
      "Esperando resposta 2",
      "Sistema cuidando 0",
      "Resolvidos",
    ]);
    press("Esperando resposta 2");
    await waitFor(() => expect(lastFilters().tab).toBe("WAITING"));
    // Sem os urgentes: eles são os de "Para resolver".
    expect(names("Assunto")).toEqual([
      "Todos 2",
      "Sem gente 0",
      "Presença 2",
      "Punição 0",
      "Dinheiro 0",
      "Conversas 0",
    ]);
  });

  it("numa pergunta, só Para resolver tem número: a API não conta as outras por pergunta", async () => {
    await open("/casos?assunto=presenca&pergunta=reclamacao");
    expect(names("Situação dos casos")).toEqual([
      "Para resolver 1",
      "Esperando resposta",
      "Sistema cuidando",
      "Resolvidos",
    ]);
  });

  it("com a API de antes, a situação de um assunto fica sem o número que ela não manda", async () => {
    api.getCaseCounts.mockResolvedValue(caseCounts());
    await open("/casos?assunto=presenca");
    expect(names("Situação dos casos")).toEqual([
      "Para resolver 4",
      "Esperando resposta",
      "Sistema cuidando",
      "Resolvidos",
    ]);
  });

  it("em Resolvidos, e na busca, ficam sem número: a conta é de outra lista", async () => {
    await open("/casos?situacao=resolvidos");
    expect(names("Assunto")).toContain("Punição");
    press(/^Punição/);
    // Resolvido não entra na conta: a pergunta com 0 para resolver também aparece.
    expect(names("Pergunta")).toEqual([
      "O freelancer discorda",
      "O que fazer com a falta?",
      "Suspenso, falta conversar",
    ]);
  });

  it("na busca, assuntos e perguntas ficam parados no lugar e desligados", async () => {
    await open("/casos?assunto=presenca");
    fireEvent.change(screen.getByLabelText("Buscar pessoa, empresa ou telefone"), {
      target: { value: "ana" },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Presença" })).toBeDisabled());
    expect(names("Pergunta")).toEqual(["Faltou ou não?", "A empresa reclamou"]);
    expect(screen.getByRole("button", { name: "Faltou ou não?" })).toBeDisabled();
  });
});

describe("perguntas do assunto aberto", () => {
  it.each([
    ["sem-gente", "Vagas que ainda precisam de alguém."],
    ["conversas", "Pedidos de ajuda de empresas e freelancers."],
  ])("%s só tem a frase", async (slug, text) => {
    await open(`/casos?assunto=${slug}`);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Pergunta" })).toBeNull();
  });

  it("sem assunto aberto não há frase nem pergunta", async () => {
    await open();
    expect(screen.queryByRole("group", { name: "Pergunta" })).toBeNull();
    expect(screen.queryByText(/Faltas a decidir/)).toBeNull();
  });

  it("a frase, as perguntas com número; a de 0 some; escolher filtra a lista e os casos novos", async () => {
    await open("/casos?assunto=presenca");
    expect(screen.getByText("Serviços em que falta saber se a pessoa foi.")).toBeInTheDocument();
    expect(names("Pergunta")).toEqual(["Faltou ou não? 3", "A empresa reclamou 1"]);

    api.getCaseCounts.mockResolvedValue(caseCounts({ ...CASE_SUBJECT_NUMBERS, newSince: 2 }));
    press("A empresa reclamou 1");
    await waitFor(() => expect(lastFilters().topic).toBe("COMPANY_COMPLAINT"));
    expect(nav.url).toBe("/casos?assunto=presenca&pergunta=reclamacao");
    expect(await screen.findByRole("button", { name: "2 casos novos. Mostrar" })).toBeInTheDocument();
    expect(api.getCaseCounts.mock.calls.at(-1)![0]).toMatchObject({
      group: "PRESENCE",
      topic: "COMPANY_COMPLAINT",
    });
    const chosen = screen.getByRole("button", { name: "A empresa reclamou 1" });
    expect(chosen).toHaveAttribute("aria-pressed", "true");

    // Tocar de novo volta ao assunto inteiro.
    fireEvent.click(chosen);
    await waitFor(() => expect(lastFilters()).toMatchObject({ group: "PRESENCE", topic: null }));
  });

  it("a de 0 casos continua à vista quando é a escolhida, e trocar de assunto limpa", async () => {
    await open("/casos?assunto=presenca&pergunta=sem-fechar");
    expect(names("Pergunta")).toEqual([
      "Faltou ou não? 3",
      "A empresa reclamou 1",
      "Serviço sem fechar 0",
    ]);
    press(/^Punição/);
    await waitFor(() => expect(lastFilters()).toMatchObject({ group: "PENALTY", topic: null }));
    expect(screen.getByText("Faltas a decidir, contestações e suspensões.")).toBeInTheDocument();
  });

  it("no celular e na coluna do computador a pergunta é uma lista de escolher, numa linha só", async () => {
    await open("/casos?assunto=presenca");
    const select = screen.getByLabelText<HTMLSelectElement>("Pergunta", { selector: "select" });
    expect([...select.options].map((o) => o.textContent)).toEqual([
      "Tudo em Presença",
      "Faltou ou não? 3",
      "A empresa reclamou 1",
    ]);
    fireEvent.change(select, { target: { value: "COMPANY_COMPLAINT" } });
    await waitFor(() => expect(lastFilters().topic).toBe("COMPANY_COMPLAINT"));
    expect(nav.url).toBe("/casos?assunto=presenca&pergunta=reclamacao");
    fireEvent.change(select, { target: { value: "" } });
    await waitFor(() => expect(lastFilters()).toMatchObject({ group: "PRESENCE", topic: null }));
  });

  it("uma pergunta só com caso não vira botão: é o assunto inteiro", async () => {
    await open("/casos?assunto=dinheiro");
    expect(
      screen.getByText("Saques, notas e devoluções que não terminaram."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Pergunta" })).toBeNull();
  });

  it("API de antes não sabe filtrar por pergunta: não oferece", async () => {
    api.getCaseCounts.mockResolvedValue(caseCounts());
    await open("/casos?assunto=punicao");
    expect(names("Assunto")).toContain("Punição 7");
    expect(screen.queryByText(/^Urgente:/)).toBeNull();
    expect(screen.getByText("Faltas a decidir, contestações e suspensões.")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Pergunta" })).toBeNull();
  });
});

describe("vazios do assunto e da pergunta", () => {
  beforeEach(empty);

  it("no assunto", async () => {
    await open("/casos?assunto=dinheiro");
    expect(screen.getByText("Nada para resolver em Dinheiro.")).toBeInTheDocument();
    press("Ver todos os casos");
    expect(nav.url).toBe("/casos");
  });

  it("no assunto, fora de Para resolver, não promete que não há nada a fazer", async () => {
    await open("/casos?situacao=esperando&assunto=dinheiro");
    expect(screen.getByText("Nenhum caso em Dinheiro nesta situação.")).toBeInTheDocument();
    press("Ver todos os casos");
    expect(nav.url).toBe("/casos?situacao=esperando");
  });

  it("na pergunta", async () => {
    await open("/casos?assunto=punicao&pergunta=conversa");
    expect(screen.getByText("Nenhum caso nesta pergunta.")).toBeInTheDocument();
    press("Ver tudo de Punição");
    expect(nav.url).toBe("/casos?assunto=punicao");
  });

  it("com outro filtro ligado, a culpa é do filtro; limpar mantém o assunto e a pergunta", async () => {
    await open("/casos?assunto=punicao&pergunta=conversa&dono=eu");
    expect(screen.getByText("Nenhum caso com esses filtros.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Buscar e filtrar (1)" })).toBeInTheDocument();
    press("Limpar filtros");
    expect(nav.url).toBe("/casos?assunto=punicao&pergunta=conversa");
  });

  it("trocar de um assunto vazio não diz que o outro está vazio antes de a resposta chegar", async () => {
    await open("/casos?assunto=dinheiro");
    api.listCases.mockReturnValue(new Promise(() => {}));
    press(/^Punição/);
    expect(screen.queryByText(/Nada para resolver/)).toBeNull();
    expect(screen.getByLabelText("Carregando os casos")).toBeInTheDocument();
  });
});

describe("situação", () => {
  it("no celular é uma lista de escolher, com o número no texto; os botões ficam para telas maiores", async () => {
    await open("/casos?assunto=presenca");
    const select = screen.getByRole("combobox", { name: "Situação" });
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Para resolver 4",
      "Esperando resposta 2",
      "Sistema cuidando 0",
      "Resolvidos",
    ]);
    expect(select).toHaveValue("TO_DO");
    // Menor que 16 px, o Safari do iPhone dá zoom ao focar o campo.
    expect(select).toHaveClass("text-base");
    // Numa linha só com o botão curto ("Buscar"), que não corta o número em 360 px. Na coluna estreita
    // de 1280 px volta a lista de escolher.
    const box = select.parentElement!;
    expect(box).toHaveClass("min-w-0", "flex-1", "sm:hidden", "xl:block");
    const button = screen.getByRole("button", { name: "Buscar e filtrar" });
    expect(box.parentElement).toBe(button.parentElement);
    expect(button).toHaveTextContent(/^Buscar/);
    const buttons = group("Situação dos casos");
    expect(buttons).toHaveClass("hidden", "sm:grid", "xl:hidden");
    expect(buttons).not.toHaveClass("overflow-x-auto");

    fireEvent.change(select, { target: { value: "CLOSED" } });
    await waitFor(() => expect(lastFilters()).toMatchObject({ tab: "CLOSED", group: "PRESENCE" }));
    expect(nav.url).toBe("/casos?situacao=resolvidos&assunto=presenca");
  });

  it("sem os números, só o nome; nos Antigos e na busca, não se escolhe", async () => {
    api.getCaseCounts.mockRejectedValue(new Error("caiu"));
    await open();
    const select = screen.getByRole("combobox", { name: "Situação" });
    expect(within(select).getByRole("option", { name: "Para resolver" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Buscar pessoa, empresa ou telefone"), {
      target: { value: "ana" },
    });
    await waitFor(() => expect(select).toBeDisabled());
    act(() => nav.go("/casos?antigos=1"));
    expect(screen.queryByRole("combobox", { name: "Situação" })).toBeNull();
  });
});
