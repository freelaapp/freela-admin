import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import {
  CASE_SUBJECT_NUMBERS,
  caseCounts,
  caseItem,
  casePage,
} from "@/modules/admin/application/cases.test-fixtures";

const api = vi.hoisted(() => ({ listCases: vi.fn(), getCaseCounts: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/cases-api", () => ({ ...api, CASE_PAGE_SIZE: 50 }));

/** Um endereço de mentira que re-renderiza quando muda, como o do Next. */
const nav = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state: {
    url: string;
    segment: string | null;
    subscribe: (listener: () => void) => () => void;
    go: (url: string, segment?: string | null) => void;
  } = {
    url: "/casos",
    segment: null as string | null,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    go: (url: string, segment: string | null = state.segment) => {
      state.url = url;
      state.segment = segment;
      listeners.forEach((l) => l());
    },
  };
  return state;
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
  useSelectedLayoutSegment: () => {
    useUrl();
    return nav.segment;
  },
  useRouter: () => ({ push: (url: string) => nav.go(url) }),
}));
const auth = vi.hoisted(() => ({
  permissions: ["JOBS", "FREELANCERS", "FINANCE"],
  requests: false,
}));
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
  useSupportRequestsEnabled: (enabled: boolean) => ({
    enabled: enabled && auth.requests,
    isLoading: false,
  }),
}));
vi.mock("@/modules/admin/application/use-cities-catalog", () => ({
  useCitiesCatalog: () => ({ data: [{ name: "Campinas", uf: "SP" }] }),
}));

import CasesLayout from "../layout";
import CasesPage from "../page";
import { useNoteDrafts } from "../_components/note-drafts";

const httpError = (status: number, code?: string) =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: code ? { error: { code, message: "x" } } : {},
  });

function renderScreen() {
  const qc = new QueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <CasesLayout>
        <CasesPage />
      </CasesLayout>
    </QueryClientProvider>,
  );
}

/** O filtro troca o endereço pelo histórico: sem internet, o roteador não responderia. */
beforeEach(() => {
  vi.spyOn(window.history, "replaceState").mockImplementation((_state, _title, url) =>
    nav.go(String(url)),
  );
});
function onLine(value: boolean) {
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(value);
  window.dispatchEvent(new Event(value ? "online" : "offline"));
}

const lastList = () => api.listCases.mock.calls.at(-1)![0];
const row = (title: string) => screen.getByRole("link", { name: new RegExp(title) });
const openFilters = () =>
  fireEvent.click(screen.getByRole("button", { name: /^Buscar e filtrar/ }));
const list = () => screen.getByRole("region", { name: "Lista de casos" });
const open = () => screen.getByRole("region", { name: "Caso aberto" });

beforeEach(() => {
  nav.url = "/casos";
  nav.segment = null;
  auth.permissions = ["JOBS", "FREELANCERS", "FINANCE"];
  auth.requests = false;
  api.listCases.mockReset().mockResolvedValue(casePage([caseItem()], { total: 115 }));
  api.getCaseCounts.mockReset().mockResolvedValue(caseCounts());
});
afterEach(() => {
  act(() => onLine(true));
  cleanup();
  vi.useRealTimers();
  focusManager.setFocused(undefined);
});

describe("lista de casos (fatia 3b)", () => {
  it("mostra o carregando e depois a lista, com os números e a conta deles", async () => {
    renderScreen();
    expect(screen.getByLabelText("Carregando os casos")).toHaveAttribute("aria-busy", "true");

    await screen.findByRole("link", { name: /Faltou ou não\?/ });
    expect(screen.getByRole("heading", { level: 1, name: "Casos" })).toBeInTheDocument();
    expect(screen.getByText("Mostrando 1 de 115 casos")).toBeInTheDocument();
    // A aba do navegador diz onde a pessoa está.
    expect(document.title).toBe("Casos");
    expect(await screen.findByText(/1 é para agora · 3 passaram do prazo/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "O sistema resolveu 4 hoje" })).toHaveAttribute(
      "href",
      "/casos?situacao=resolvidos&por=sistema",
    );
    expect(screen.getByRole("button", { name: "Para resolver 15" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Resolvidos" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Punição 7" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sem responsável 9" })).not.toBeInTheDocument();
    openFilters();
    expect(screen.getByRole("button", { name: "Sem responsável 9" })).toBeInTheDocument();
    expect(screen.getByText(/Fonte: central de casos/)).toBeInTheDocument();
    // Tudo o que não é caso cabe numa linha: a conta, a hora e o que o sistema fez abrem dela.
    const line = screen.getByText(/1 é para agora/).closest("summary")!;
    const more = line.closest("details")!;
    expect(more).not.toHaveAttribute("open");
    for (const text of [/Fonte: central de casos/, /^Atualizado /, "O sistema resolveu 4 hoje"]) {
      expect(more).toContainElement(screen.getAllByText(text)[0]);
    }
    expect(open()).toHaveTextContent("Escolha um caso na lista.");
  });

  it("a linha diz quem, por quê, o prazo e o dono; o link leva os filtros", async () => {
    nav.url = "/casos?assunto=presenca";
    api.listCases.mockResolvedValue(
      casePage([
        caseItem({
          band: "OVERDUE",
          due: { at: "2026-12-28T12:00:00.000Z", label: "Passou do prazo há 3 h", overdue: true },
          owner: { adminId: "adm-1", name: "Bruna" },
          reopenCount: 2,
          isLegacy: true,
        }),
        caseItem({ id: "caso-2", title: "Saque com falha", person: null, company: null }),
      ]),
    );
    renderScreen();

    const first = await screen.findByRole("link", { name: /Faltou ou não\?/ });
    expect(first).toHaveAttribute("href", "/casos/caso-1?assunto=presenca");
    expect(first).toHaveTextContent("Freelancer Exemplo · Bar Exemplo");
    expect(first).toHaveTextContent("O freelancer não respondeu");
    expect(first).toHaveTextContent("Passou do prazo há 3 h · Com você");
    expect(first).toHaveTextContent("Antigo");
    expect(first).toHaveTextContent("Reaberto 2 vezes");
    expect(row("Saque com falha")).toHaveTextContent("Ninguém identificado");
    expect(row("Saque com falha")).toHaveTextContent("Sem prazo definido · Sem responsável");
  });

  // "Sem prazo definido" não dizia o que importa: quanto tempo a pessoa já espera.
  it("sem prazo, a linha diz há quanto tempo espera; e a outra pergunta do caso aparece", async () => {
    api.listCases.mockResolvedValue(
      casePage([caseItem({ waited: "Esperando há 10 dias", also: "Também espera conversa" })]),
    );
    renderScreen();
    const line = await screen.findByRole("link", { name: /Faltou ou não\?/ });
    expect(line).toHaveTextContent("Esperando há 10 dias · Sem responsável");
    expect(line).toHaveTextContent("Também espera conversa");
    expect(line).not.toHaveTextContent("Sem prazo definido");
  });

  it("conversa: o assunto que a pessoa escreveu, quem escreveu e de que lado é", async () => {
    const talk = {
      stage: "CONVERSATION" as const,
      title: "Pedido de suporte",
      person: null,
      waited: "Esperando há 5 h",
    };
    api.listCases.mockResolvedValue(
      casePage([
        caseItem({ ...talk, request: { subject: "Cadê a nota?", from: "COMPANY", name: "Rita" } }),
        caseItem({
          ...talk,
          id: "caso-2",
          company: null,
          request: { subject: "Meu Pix não caiu", from: "PROVIDER", name: "Ivo" },
        }),
      ]),
    );
    renderScreen();
    const company = await screen.findByRole("link", { name: /Cadê a nota\?/ });
    expect(company).toHaveTextContent("Empresa · Bar Exemplo · Rita");
    expect(company).not.toHaveTextContent("Ninguém identificado");
    expect(row("Meu Pix não caiu")).toHaveTextContent("Freelancer · Ivo");
  });

  it("abre a faixa na ordem recebida, e o assunto não tem número fora de Para resolver", async () => {
    api.listCases.mockResolvedValue(
      casePage([
        caseItem({ id: "a", band: "NOW" }),
        caseItem({ id: "b", band: "NOW" }),
        caseItem({ id: "c", band: "LATER" }),
      ]),
    );
    renderScreen();
    await screen.findByRole("button", { name: "Esperando resposta 2" });
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Agora",
      "Depois",
    ]);
    expect(screen.getByText("Vaga paga sem ninguém, que já começou ou vai começar.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Esperando resposta 2" }));
    await waitFor(() => expect(lastList().filters.tab).toBe("WAITING"));
    expect(nav.url).toBe("/casos?situacao=esperando");
    expect(screen.getByRole("button", { name: "Punição" })).toBeInTheDocument();
    openFilters();
    expect(screen.getByRole("button", { name: "Comigo" })).toBeInTheDocument();
  });

  it("endereço com valor estranho abre no padrão", async () => {
    nav.url = "/casos?situacao=xpto&assunto=1";
    renderScreen();
    await screen.findByRole("link", { name: /Faltou ou não\?/ });
    expect(lastList().filters).toMatchObject({ tab: "TO_DO", group: null });
  });

  it("a busca não vai para o endereço, apaga os filtros e sobrevive a abrir e fechar um caso", async () => {
    renderScreen();
    await screen.findByRole("link", { name: /Faltou ou não\?/ });
    api.listCases.mockResolvedValue(casePage([caseItem({ tab: "WAITING" })]));

    const box = screen.getByLabelText("Buscar pessoa, empresa ou telefone");
    expect(box).toHaveAttribute("type", "search");
    fireEvent.change(box, { target: { value: "ana" } });
    await waitFor(() => expect(lastList().q).toBe("ana"));
    expect(nav.url).toBe("/casos");
    expect(
      screen.getByText("Buscando em todas as situações, inclusive resolvidos e antigos."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Para resolver/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Punição/ })).toBeDisabled();
    await waitFor(() => expect(row("Faltou")).toHaveTextContent("Esperando resposta"));
    expect(row("Faltou")).toHaveAttribute("href", "/casos/caso-1");

    act(() => nav.go("/casos/caso-1", "caso-1"));
    expect(screen.getByLabelText("Buscar pessoa, empresa ou telefone")).toHaveValue("ana");
    act(() => nav.go("/casos", null));
    expect(screen.getByLabelText("Buscar pessoa, empresa ou telefone")).toHaveValue("ana");

    fireEvent.click(screen.getByRole("button", { name: "Limpar busca" }));
    expect(box).toHaveValue("");
  });

  it("os rascunhos de nota ficam no layout: valem entre um caso e outro", async () => {
    const seen: (Map<string, string> | null)[] = [];
    function Probe() {
      seen.push(useNoteDrafts());
      return null;
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CasesLayout>
          <Probe />
        </CasesLayout>
      </QueryClientProvider>,
    );
    await screen.findByRole("link", { name: /Faltou ou não\?/ });
    act(() => nav.go("/casos/caso-1", "caso-1"));
    expect(seen.at(-1)).toBeInstanceOf(Map);
    expect(new Set(seen).size).toBe(1);
  });

  it("no celular a lista fica invisible com o caso aberto, sem recarregar, e o foco volta à linha", async () => {
    renderScreen();
    await screen.findByRole("link", { name: /Faltou ou não\?/ });
    expect(open()).toHaveClass("invisible", "xl:visible");
    expect(list()).not.toHaveClass("invisible");
    list().scrollTop = 120;

    act(() => nav.go("/casos/caso-1", "caso-1"));
    expect(list()).toHaveClass("invisible", "xl:visible");
    expect(open()).not.toHaveClass("invisible");
    expect(screen.getByRole("link", { name: /Faltou ou não\?/, hidden: true })).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(screen.getByRole("link", { name: "Pular para o caso aberto" })).toHaveAttribute(
      "href",
      "#caso-aberto",
    );

    act(() => nav.go("/casos", null));
    expect(list().scrollTop).toBe(120);
    expect(row("Faltou")).toHaveFocus();
    expect(api.listCases).toHaveBeenCalledTimes(1);
  });

  it("carrega mais, sem perder o que já veio, e põe o foco no primeiro caso novo", async () => {
    api.listCases
      .mockResolvedValueOnce(casePage([caseItem()], { total: 2, nextCursor: "c2" }))
      .mockRejectedValueOnce(httpError(500))
      .mockResolvedValueOnce(casePage([caseItem({ id: "caso-2", title: "Segundo" })], { total: 2 }));
    renderScreen();

    fireEvent.click(await screen.findByRole("button", { name: "Carregar mais" }));
    expect(await screen.findByText("Não conseguimos carregar mais casos.")).toBeInTheDocument();
    expect(row("Faltou")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(row("Segundo")).toHaveFocus());
    expect(lastList().cursor).toBe("c2");
    expect(screen.queryByRole("button", { name: "Carregar mais" })).not.toBeInTheDocument();
  });

  it.each([
    ["com erro", () => api.listCases.mockRejectedValueOnce(httpError(500))],
    ["sem caso novo", () => api.listCases.mockResolvedValueOnce(casePage([], { total: 1 }))],
  ])("carregar mais %s não leva o foco depois, num Atualizar", async (_nome, answer) => {
    api.listCases.mockResolvedValueOnce(casePage([caseItem()], { total: 2, nextCursor: "c2" }));
    answer();
    renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: "Carregar mais" }));
    await waitFor(() => expect(api.listCases).toHaveBeenCalledTimes(2));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

    api.listCases.mockResolvedValue(
      casePage([caseItem(), caseItem({ id: "caso-2", title: "Segundo" })], { total: 2 }),
    );
    const refresh = screen.getByRole("button", { name: "Atualizar" });
    refresh.focus();
    fireEvent.click(refresh);
    expect(await screen.findByRole("link", { name: /Segundo/ })).not.toHaveFocus();
  });

  it("casos novos: mostra o botão, relê a lista e some com dono ligado", async () => {
    api.getCaseCounts.mockResolvedValue(caseCounts({ newSince: 3 }));
    renderScreen();
    const button = await screen.findByRole("button", { name: "3 casos novos. Mostrar" });
    expect(api.getCaseCounts.mock.calls.at(-1)![0]).toEqual({
      group: null,
      topic: null,
      since: "2026-12-29T17:05:00.000Z",
    });
    fireEvent.click(button);
    await waitFor(() => expect(api.listCases).toHaveBeenCalledTimes(2));

    openFilters();
    fireEvent.click(screen.getByRole("button", { name: /Comigo/ }));
    await waitFor(() => expect(lastList().filters.owner).toBe("me"));
    expect(screen.queryByRole("button", { name: /casos novos/ })).not.toBeInTheDocument();
  });

  it("só o contador recarrega, e para com a aba escondida", async () => {
    vi.useFakeTimers();
    renderScreen();
    await act(() => vi.advanceTimersByTimeAsync(50));
    const [lists, counts] = [api.listCases.mock.calls.length, api.getCaseCounts.mock.calls.length];

    await act(() => vi.advanceTimersByTimeAsync(61_000));
    expect(api.getCaseCounts.mock.calls.length).toBeGreaterThan(counts);
    expect(api.listCases.mock.calls.length).toBe(lists);

    act(() => focusManager.setFocused(false));
    const hidden = api.getCaseCounts.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(180_000));
    expect(api.getCaseCounts.mock.calls.length).toBe(hidden);
  });

  it("antigos dentro do assunto: o número é o dele, e abre dentro dele", async () => {
    nav.url = "/casos?assunto=punicao";
    api.getCaseCounts.mockResolvedValue(caseCounts(CASE_SUBJECT_NUMBERS));
    renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: "Antigos: 50 casos" }));
    expect(nav.url).toBe("/casos?assunto=punicao&antigos=1");
    await waitFor(() =>
      expect(lastList().filters).toMatchObject({ legacy: true, group: "PENALTY" }),
    );
    expect(await screen.findByRole("button", { name: "Todos 57" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dinheiro 7" })).toBeInTheDocument();
  });

  it("antigos, com a API de antes: dentro do assunto não há número para mostrar", async () => {
    nav.url = "/casos?assunto=punicao";
    renderScreen();
    expect(await screen.findByRole("button", { name: /^Antigos\b/ })).toHaveTextContent(
      /^Antigos de Punição\s*›$/,
    );
  });

  it("antigos: o link no fim, a explicação e a volta", async () => {
    renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: "Antigos: 57 casos" }));
    await waitFor(() => expect(lastList().filters.legacy).toBe(true));
    expect(nav.url).toBe("/casos?antigos=1");
    expect(screen.getByRole("heading", { name: "Antigos" })).toBeInTheDocument();
    expect(screen.getByText(/Não têm prazo e não entram no número do menu/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voltar para os de agora" }));
    expect(nav.url).toBe("/casos");
  });

  it("resolvidos: três botões e o motivo com a data na linha", async () => {
    nav.url = "/casos?situacao=resolvidos";
    api.listCases.mockResolvedValue(
      casePage([
        caseItem({
          tab: "CLOSED",
          closed: {
            at: "2026-12-27T15:00:00.000Z",
            by: "SYSTEM",
            adminName: null,
            label: "Fechou porque a vaga começou com alguém",
          },
        }),
      ]),
    );
    renderScreen();
    await waitFor(() =>
      expect(row("Faltou")).toHaveTextContent("Fechou porque a vaga começou com alguém · 27/12"),
    );
    // Caso resolvido não espera responsável.
    expect(row("Faltou")).not.toHaveTextContent("Sem responsável");
    openFilters();
    fireEvent.click(screen.getByRole("button", { name: "Pela equipe" }));
    await waitFor(() => expect(lastList().filters.closedBy).toBe("ADMIN"));
  });

  it("filtrar: cidade pelo nome, período, e a etiqueta da empresa com Tirar", async () => {
    nav.url = "/casos?empresa=emp-1";
    renderScreen();
    expect(await screen.findByText("Só casos de Bar Exemplo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Buscar e filtrar (1)" })).toBeInTheDocument();

    // Um botão só abre tudo: dono, período e cidade.
    const more = screen.getByRole("button", { name: "Buscar e filtrar (1)" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: /^Comigo/ })).not.toBeInTheDocument();
    fireEvent.click(more);
    // Menor que 16 px, o Safari do iPhone dá zoom ao focar o campo.
    for (const label of ["Buscar pessoa, empresa ou telefone", "De", "Cidade"]) {
      expect(screen.getByLabelText(label)).toHaveClass("text-base", "lg:text-sm");
    }
    fireEvent.change(screen.getByLabelText("De"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("Cidade"), { target: { value: "Campinas" } });
    await waitFor(() =>
      expect(lastList().filters).toMatchObject({ cityId: "Campinas", from: "2026-12-01" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Tirar" }));
    await waitFor(() => expect(lastList().filters.companyUserId).toBeNull());
  });

  it("no celular, buscando, só ficam o campo e o resultado: assuntos e filtros saem da frente", async () => {
    renderScreen();
    await screen.findByRole("link", { name: /Faltou ou não\?/ });
    fireEvent.click(screen.getByRole("button", { name: "Buscar e filtrar" }));
    expect(screen.getByLabelText("Cidade")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Buscar pessoa, empresa ou telefone"), {
      target: { value: "ana" },
    });
    await waitFor(() => expect(lastList().q).toBe("ana"));
    const subjects = screen.getByRole("group", { name: "Assunto" }).parentElement!;
    expect(subjects).toHaveClass("hidden", "sm:block");
    expect(screen.queryByLabelText("Cidade")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Comigo/ })).not.toBeInTheDocument();
  });
});

describe("estados da lista", () => {
  const empty = () => casePage([], { total: 0 });

  it.each([
    ["/casos?situacao=esperando", "Ninguém está devendo resposta."],
    ["/casos?situacao=cuidando", "O sistema não está cuidando de nenhum caso agora."],
    ["/casos?situacao=resolvidos", "Nenhum caso resolvido ainda."],
    ["/casos?assunto=dinheiro", "Nada para resolver em Dinheiro."],
    ["/casos?dono=eu", "Nenhum caso com esses filtros."],
  ])("vazio em %s", async (url, text) => {
    nav.url = url;
    api.listCases.mockResolvedValue(empty());
    renderScreen();
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("vazio em Para resolver diz o que o sistema cuida e quantos antigos há", async () => {
    api.listCases.mockResolvedValue(empty());
    renderScreen();
    expect(await screen.findByText("Nada para resolver agora.")).toBeInTheDocument();
    expect(await screen.findByText(/O sistema está cuidando de 2 casos\./)).toBeInTheDocument();
    expect(screen.getByText(/Há 57 casos antigos\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver o que ele está fazendo" }));
    expect(nav.url).toBe("/casos?situacao=cuidando");
  });

  it("vazio na busca", async () => {
    api.listCases.mockResolvedValue(empty());
    renderScreen();
    fireEvent.change(screen.getByLabelText("Buscar pessoa, empresa ou telefone"), {
      target: { value: "Fulano" },
    });
    expect(await screen.findByText('Não achamos ninguém com "Fulano".')).toBeInTheDocument();
    expect(screen.getByText("Confira o nome ou busque pelo telefone.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Limpar busca" })).toHaveLength(1);
  });

  it("erro sem nada na tela, e só os números falhando não vira zero", async () => {
    api.listCases.mockRejectedValueOnce(httpError(500));
    api.getCaseCounts.mockRejectedValue(httpError(500));
    renderScreen();
    expect(await screen.findByText(/Não conseguimos carregar os casos\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await screen.findByRole("link", { name: /Faltou ou não\?/ });
    expect(screen.getByRole("button", { name: "Para resolver" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Antigos:/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Nada com pressa agora.")).not.toBeInTheDocument();
  });

  it("lista fora do formato não manda conferir a conexão", async () => {
    api.listCases.mockRejectedValue(new ZodError([]));
    renderScreen();
    expect(
      await screen.findByText(
        "Não conseguimos ler os casos. Avise quem cuida do sistema. As telas de hoje continuam funcionando.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/conexão/)).toBeNull();
  });

  // Com os números respondendo, as telas de antes já saíram do menu: o caminho tem de estar aqui.
  it.each([
    ["não carregou", httpError(500), /Não conseguimos carregar os casos\./],
    ["fora do formato", new ZodError([]), /Não conseguimos ler os casos\./],
  ])("lista que %s, com os números no ar, leva às telas de hoje que a pessoa abre", async (_n, err, text) => {
    const paths = () =>
      within(screen.getByRole("list", { name: "Telas de hoje" }))
        .getAllByRole("link")
        .map((l) => l.getAttribute("href"));
    auth.permissions = ["JOBS"];
    auth.requests = true;
    api.listCases.mockRejectedValue(err);
    renderScreen();
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Para resolver 15" })).toBeInTheDocument();
    expect(paths()).toEqual([
      "/fila-do-suporte",
      "/verificacao-servicos",
      "/contestacoes",
      "/fila-do-suporte/solicitacoes",
    ]);
    // O aviso é lido inteiro de uma vez: a lista de links fica fora dele.
    expect(within(screen.getByRole("alert")).queryByRole("link")).toBeNull();

    cleanup();
    auth.permissions = ["FREELANCERS"];
    renderScreen();
    await screen.findByText(text);
    expect(paths()).toEqual(["/ocorrencias", "/suspensoes"]);
  });

  it("erro ao atualizar mantém a lista e diz de que hora ela é", async () => {
    renderScreen();
    await screen.findByRole("link", { name: /Faltou ou não\?/ });
    api.listCases.mockRejectedValue(httpError(500));
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    expect(
      await screen.findByText(/Não conseguimos atualizar\. Você está vendo a lista de \d\dh\d\d\./),
    ).toBeInTheDocument();
    expect(row("Faltou")).toBeInTheDocument();
  });

  // Sem internet, trocar o filtro ia pelo servidor: a tela ficava parada e sem explicação.
  it("sem internet: a lista fica, diz de que hora é, e o filtro troca sem apagar nada", async () => {
    renderScreen();
    await screen.findByRole("link", { name: /Faltou ou não\?/ });
    act(() => onLine(false));
    expect(
      await screen.findByText(
        /^Sem internet\. Esta lista é das \d\dh\d\d\. Tente de novo quando a conexão voltar\.$/,
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Punição/ }));
    expect(nav.url).toBe("/casos?assunto=punicao");
    expect(row("Faltou")).toBeInTheDocument();
    expect(
      screen.getByText(/^Sem internet\. Esta lista é das \d\dh\d\d, de antes do filtro novo\./),
    ).toBeInTheDocument();
    act(() => onLine(true));
    await waitFor(() => expect(screen.queryByText(/^Sem internet/)).not.toBeInTheDocument());
  });

  it("sem internet antes de a lista vir: diz isso, em vez de carregar para sempre", async () => {
    onLine(false);
    renderScreen();
    expect(await screen.findByText(/^Você está sem internet\./)).toBeInTheDocument();
    expect(screen.queryByLabelText("Carregando os casos")).not.toBeInTheDocument();
  });

  it("uma fonte parada: o aviso dela, e que o resto está certo", async () => {
    api.listCases.mockResolvedValue(
      casePage([caseItem()], {
        sources: [
          { source: "WITHDRAWAL", state: "STALE", lastOkAt: null, label: "Saque: não atualiza desde 14h10." },
        ],
      }),
    );
    renderScreen();
    expect(
      await screen.findByText(/Saque: não atualiza desde 14h10\. O resto da lista está certo\./),
    ).toBeInTheDocument();
    expect(screen.queryByText("Ver o que parou")).not.toBeInTheDocument();
  });

  // Com o coletor parado eram onze avisos, cada um dizendo que "o resto da lista está certo".
  it("várias fontes paradas: um aviso só, desde quando, e o que parou fica recolhido", async () => {
    const stale = (source: string, lastOkAt: string) => ({
      source,
      state: "STALE" as const,
      lastOkAt,
      label: `${source}: não atualiza.`,
    });
    api.listCases.mockResolvedValue(
      casePage([caseItem()], {
        fetchedAt: Date.parse("2026-12-29T23:00:00.000Z"),
        sources: [
          stale("WITHDRAWAL", "2026-12-29T21:45:00.000Z"),
          stale("OCCURRENCE", "2026-12-29T21:41:00.000Z"),
        ],
      }),
    );
    renderScreen();
    expect(
      await screen.findByText("A lista está parada desde 18h41. Pode faltar caso novo."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/O resto da lista está certo/)).not.toBeInTheDocument();
    const details = screen.getByText("Ver o que parou").closest("details")!;
    expect(details).not.toHaveAttribute("open");
    expect(within(details).getByText(/WITHDRAWAL: não atualiza\./)).toBeInTheDocument();
  });

  it("fonte parada e item ilegível aparecem escritos", async () => {
    api.listCases.mockResolvedValue(
      casePage([], {
        total: 1,
        unreadable: 1,
        sources: [
          {
            source: "WITHDRAWAL",
            state: "STALE",
            lastOkAt: null,
            label: "Saque: não atualiza desde 14h10.",
          },
          { source: "ISSUE_REPORT", state: "OFF", lastOkAt: null, label: null },
        ],
      }),
    );
    renderScreen();
    expect(
      await screen.findByText(/1 caso não pôde ser mostrado\. Toque em Atualizar/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Saque: não atualiza desde 14h10/)).toBeInTheDocument();
    expect(screen.queryByText("Nada para resolver agora.")).not.toBeInTheDocument();
  });

  it("fonte parada leva à tela dona, que já saiu do menu, só para quem a abre", async () => {
    const stale = (source: string, label: string) => ({
      source,
      state: "STALE" as const,
      lastOkAt: null,
      label: `${label}: ainda não foi lida.`,
    });
    api.listCases.mockResolvedValue(
      casePage([caseItem()], {
        sources: [
          stale("QUEUE_PRESENCE", "Fila do suporte: presença"),
          stale("PENALTY_CONTEST", "Contestação de punição"),
          stale("SUPPORT_REQUEST", "Solicitação"),
          stale("WITHDRAWAL", "Saque"),
          stale("FONTE_NOVA", "Fonte nova"),
          { ...stale("SUSPENSION_TALK", ""), state: "OFF", label: null },
        ],
      }),
    );
    auth.permissions = ["JOBS", "FREELANCERS"];
    auth.requests = true;
    renderScreen();
    await screen.findByText(/Fonte nova: ainda não foi lida/);
    const links = screen.getAllByRole("link", { name: /^Abrir / });
    expect(links.map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["Abrir Fila do suporte", "/fila-do-suporte"],
      ["Abrir Ocorrências", "/ocorrencias"],
      ["Abrir Solicitações", "/fila-do-suporte/solicitacoes"],
    ]);
  });

  it("cursor recusado relê do começo, sem erro na tela", async () => {
    api.listCases
      .mockResolvedValueOnce(casePage([caseItem()], { total: 2, nextCursor: "velho" }))
      .mockRejectedValueOnce(httpError(400, "INVALID_CURSOR"));
    renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: "Carregar mais" }));
    await waitFor(() => expect(api.listCases).toHaveBeenCalledTimes(3));
    expect(lastList().cursor).toBeNull();
    await screen.findByRole("link", { name: /Faltou ou não\?/ });
    expect(screen.queryByText(/Não conseguimos/)).not.toBeInTheDocument();
  });

  it.each([
    ["com FEATURE_DISABLED", httpError(404, "FEATURE_DISABLED")],
    ["API antiga", httpError(404)],
  ])("Central desligada (%s): explica e aponta as telas de hoje que a pessoa abre", async (_n, err) => {
    auth.permissions = ["FINANCE"];
    api.listCases.mockRejectedValue(err);
    api.getCaseCounts.mockRejectedValue(err);
    renderScreen();
    expect(await screen.findByText("A aba Casos ainda não está ligada.")).toBeInTheDocument();
    expect(screen.getByText("Por enquanto, use as telas de hoje:")).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/financeiro"]);
    expect(screen.queryByRole("region", { name: "Lista de casos" })).not.toBeInTheDocument();
  });
});
