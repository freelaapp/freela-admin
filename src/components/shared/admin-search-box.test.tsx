import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/dashboard", followed: [] as string[] }));
const api = vi.hoisted(() => ({ getAdminSearch: vi.fn() }));

vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
// O `Link` de mentira marca de onde veio o clique: é a troca de tela sem recarregar.
vi.mock("next/link", () => ({
  default: ({ href, onClick, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a
      {...rest}
      href={href}
      data-next-link="true"
      onClick={(e) => {
        onClick?.(e);
        e.preventDefault();
        nav.followed.push(href);
      }}
    >
      {children}
    </a>
  ),
}));
vi.mock("@/modules/admin/infrastructure/admin-lists-api", () => api);

import { peekSearch, takeSearch } from "@/modules/shared/application/search-handoff";
import { AdminSearchBox } from "./admin-search-box";

type Hit = { id: string; title: string; subtitle: string | null };
type Groups = Record<"contractors" | "freelancers" | "vacancies" | "users", Hit[]>;

const answer = (groups: Partial<Groups> = {}, hidden: string[] = []) => ({
  data: { contractors: [], freelancers: [], vacancies: [], users: [], ...groups },
  hidden,
});

const full = answer({
  contractors: [{ id: "c1", title: "Bar Exemplo", subtitle: "Jundiaí/SP" }],
  freelancers: [{ id: "p1", title: "Ana Modelo", subtitle: "Campinas/SP" }],
  vacancies: [{ id: "v1", title: "Garçom", subtitle: "29/12/2026 · Bar Exemplo" }],
  users: [{ id: "u1", title: "Sem nome", subtitle: null }],
});

const apiError = (status: number) =>
  Object.assign(new Error("x"), { isAxiosError: true, response: { status, data: {} } });

function mount() {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <AdminSearchBox />
      <button>fora</button>
    </QueryClientProvider>,
  );
}

const input = () => screen.getByRole("combobox");
const type = (value: string) => {
  fireEvent.focus(input());
  fireEvent.change(input(), { target: { value } });
};
const wait = async (ms = 400) => {
  await act(() => vi.advanceTimersByTimeAsync(ms));
  // O react-query avisa a tela num `setTimeout` de 0, marcado depois da espera.
  await act(() => vi.advanceTimersByTimeAsync(1));
};
const search = async (value: string) => {
  type(value);
  await wait();
};
const option = (name: RegExp) => screen.getByRole("option", { name });

beforeEach(() => {
  vi.useFakeTimers();
  nav.pathname = "/dashboard";
  nav.followed = [];
  api.getAdminSearch.mockReset().mockResolvedValue(full);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("busca do topo: quando pede", () => {
  it("menos de 3 letras ou 4 números: diz o mínimo e não pede nada", async () => {
    mount();
    for (const short of ["an", "119", "(1"]) {
      await search(short);
      expect(screen.getByText("Digite pelo menos 3 letras ou 4 números.")).toBeInTheDocument();
    }
    expect(api.getAdminSearch).not.toHaveBeenCalled();
  });

  it("espera 400 ms parado e pede o termo aparado, uma vez", async () => {
    mount();
    type("an");
    type(" ana ");
    await act(() => vi.advanceTimersByTimeAsync(399));
    expect(api.getAdminSearch).not.toHaveBeenCalled();
    expect(screen.getByText("Procurando…")).toBeInTheDocument();
    await wait(1);
    expect(api.getAdminSearch).toHaveBeenCalledTimes(1);
    expect(api.getAdminSearch.mock.calls[0][0]).toBe("ana");
  });

  it("Enter busca na hora", async () => {
    mount();
    type("ana");
    fireEvent.keyDown(input(), { key: "Enter" });
    await wait(0);
    expect(api.getAdminSearch).toHaveBeenCalledTimes(1);
  });

  it("mudou o texto: o resultado do termo anterior sai da tela", async () => {
    mount();
    await search("ana");
    type("anab");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(screen.getByText("Procurando…")).toBeInTheDocument();
  });
});

describe("busca do topo: o que mostra", () => {
  it("os quatro grupos, cada resultado com o seu endereço e o 'Ver todos' com o que foi digitado", async () => {
    mount();
    await search("ana mo");

    for (const group of ["Empresas", "Freelancers", "Vagas", "Usuários"]) {
      expect(screen.getByRole("group", { name: group })).toBeInTheDocument();
    }
    // O nome não tem o que foi digitado (foi achada por outro campo): vale o digitado.
    expect(option(/Bar Exemplo.*Jundiaí/)).toHaveAttribute("href", "/empresas?q=ana+mo");
    expect(option(/Ana Modelo.*Campinas/)).toHaveAttribute("href", "/freelancers?q=Ana+Modelo");
    expect(option(/Garçom/)).toHaveAttribute("href", "/jobs?vaga=v1");
    // Sem nome: também.
    expect(option(/Sem nome/)).toHaveAttribute("href", "/usuarios?busca=ana+mo");
    expect(option(/Ver todos em Empresas/)).toHaveAttribute("href", "/empresas?q=ana+mo");
    expect(option(/Ver todos em Freelancers/)).toHaveAttribute("href", "/freelancers?q=ana+mo");
    expect(option(/Ver todos em Usuários/)).toHaveAttribute("href", "/usuarios?busca=ana+mo");
    expect(screen.queryByRole("option", { name: /Ver todos em Vagas/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Mostra até 5 de cada grupo\./)).toBeInTheDocument();
  });

  it.each([
    ["11987", "Ana Modelo"],
    ["ana@exemplo", "Ana Modelo"],
    // Números procuram documento ou telefone, mesmo quando o nome também os tem.
    ["1900", "Bar 1900"],
  ])("achado por %s: abre a lista com o que foi digitado, sem pôr isso no endereço", async (typed, name) => {
    api.getAdminSearch.mockResolvedValue(answer({ freelancers: [{ id: "p1", title: name, subtitle: null }] }));
    mount();
    type(typed);
    fireEvent.keyDown(input(), { key: "Enter" });
    await wait();

    for (const found of [new RegExp(`^${name}`), /Ver todos em Freelancers/]) {
      expect(option(found)).toHaveAttribute("href", "/freelancers");
    }
    // Em outra aba a busca não vai junto: nada fica guardado aqui.
    fireEvent.click(option(new RegExp(`^${name}`)), { ctrlKey: true });
    expect(peekSearch("/freelancers")).toBeUndefined();

    fireEvent.click(option(new RegExp(`^${name}`)));
    expect(nav.followed.at(-1)).toBe("/freelancers");
    expect(takeSearch("/freelancers")).toBe(typed);
    expect(input()).toHaveValue("");
  });

  it("achado por telefone em Usuários: 'Ver todos' também leva o termo pela memória", async () => {
    mount();
    await search("(11) 98888");
    fireEvent.click(option(/Ver todos em Usuários/));
    expect(nav.followed).toEqual(["/usuarios"]);
    expect(takeSearch("/usuarios")).toBe("(11) 98888");
  });

  it("grupo sem acesso é dito; grupo vazio com acesso vira 'Nada em'", async () => {
    api.getAdminSearch.mockResolvedValue(
      answer({ contractors: [{ id: "c1", title: "Bar Exemplo", subtitle: null }] }, ["users"]),
    );
    mount();
    await search("bar");

    expect(screen.getByText("Seu acesso não inclui Usuários.")).toBeInTheDocument();
    expect(screen.getByText("Nada em Freelancers e Vagas.")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Usuários" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Freelancers" })).not.toBeInTheDocument();
  });

  it("com gente em Freelancers, não diz que não há nada em Usuários: explica que não repete", async () => {
    api.getAdminSearch.mockResolvedValue(
      answer({ freelancers: [{ id: "p1", title: "Ana Modelo", subtitle: null }] }),
    );
    mount();
    await search("ana");

    expect(screen.getByText("Nada em Empresas e Vagas.")).toBeInTheDocument();
    expect(screen.getByText(/Quem aparece em Freelancers não se repete em Usuários\./)).toBeInTheDocument();
  });

  it("nada em lugar nenhum: diz o que procurou e a dica de telefone", async () => {
    api.getAdminSearch.mockResolvedValue(answer());
    mount();
    await search("11987");

    expect(screen.getByText("Nada encontrado para “11987”.")).toBeInTheDocument();
    expect(screen.getByText("O telefone é procurado pelo começo. Digite o DDD primeiro.")).toBeInTheDocument();
  });

  it("os quatro sem acesso: só os avisos, sem 'nada encontrado'", async () => {
    api.getAdminSearch.mockResolvedValue(answer({}, ["contractors", "freelancers", "vacancies", "users"]));
    mount();
    await search("ana");

    for (const group of ["Empresas", "Freelancers", "Vagas", "Usuários"]) {
      expect(screen.getByText(`Seu acesso não inclui ${group}.`)).toBeInTheDocument();
    }
    expect(screen.queryByText(/Nada/)).not.toBeInTheDocument();
  });

  it.each([
    [429, "Muitas buscas em pouco tempo. Espere um minuto e toque em Tentar de novo."],
    [404, "A busca ainda não está disponível neste ambiente."],
    [403, "Seu acesso não permite esta busca."],
    [500, "O servidor não respondeu direito. Toque em Tentar de novo."],
  ])("erro %i: diz o que houve e tenta de novo pelo botão", async (status, message) => {
    api.getAdminSearch.mockRejectedValueOnce(apiError(status));
    mount();
    await search("ana");

    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByText(/Nada/)).not.toBeInTheDocument();
    expect(api.getAdminSearch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await wait(0);
    expect(api.getAdminSearch).toHaveBeenCalledTimes(2);
    expect(option(/Ana Modelo/)).toBeInTheDocument();
  });
});

describe("busca do topo: falha sem status", () => {
  it.each([
    ["sem resposta", Object.assign(new Error("x"), { isAxiosError: true }), "Não conseguimos buscar. Confira a conexão e toque em Tentar de novo."],
    ["resposta fora do formato", new Error("ZodError"), "O servidor não respondeu direito. Toque em Tentar de novo."],
  ])("%s", async (_caso, error, message) => {
    api.getAdminSearch.mockRejectedValueOnce(error);
    mount();
    await search("ana");
    expect(screen.getByRole("alert")).toHaveTextContent(message);
  });
});

describe("busca do topo: teclado, foco e saída", () => {
  it("setas andam, Enter abre o marcado e a caixa se fecha", async () => {
    mount();
    await search("ana");
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    const first = screen.getAllByRole("option")[0];
    expect(input()).toHaveAttribute("aria-activedescendant", first.id);
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    fireEvent.keyDown(input(), { key: "ArrowUp" });
    expect(input()).toHaveAttribute("aria-activedescendant", screen.getAllByRole("option")[1].id);

    fireEvent.keyDown(input(), { key: "Enter" });

    expect(nav.followed).toEqual(["/empresas?q=ana"]);
    expect(input()).toHaveValue("");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("Esc e o botão de limpar esvaziam o campo", async () => {
    mount();
    await search("ana");
    fireEvent.keyDown(input(), { key: "Escape" });
    expect(input()).toHaveValue("");

    await search("ana");
    fireEvent.click(screen.getByRole("button", { name: "Limpar busca" }));
    expect(input()).toHaveValue("");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("sair da caixa fecha e voltar reabre, sem pedir de novo", async () => {
    mount();
    await search("ana");
    fireEvent.blur(input(), { relatedTarget: screen.getByRole("button", { name: "fora" }) });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    fireEvent.focus(input());
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    expect(api.getAdminSearch).toHaveBeenCalledTimes(1);
  });

  it("abrir em outra aba (Ctrl) não fecha a caixa", async () => {
    mount();
    await search("ana");
    fireEvent.click(option(/Ana Modelo/), { ctrlKey: true });
    expect(screen.getByRole("listbox")).toBeInTheDocument();
  });

  it("vaga: de outra tela troca sem recarregar; já em Vagas, recarrega para o modal abrir", async () => {
    mount();
    await search("gar");
    expect(option(/Garçom/)).toHaveAttribute("data-next-link", "true");
    cleanup();

    nav.pathname = "/jobs";
    mount();
    await search("gar");
    expect(option(/Garçom/)).not.toHaveAttribute("data-next-link");
    expect(within(screen.getByRole("group", { name: "Vagas" })).getByRole("option")).toHaveAttribute(
      "href",
      "/jobs?vaga=v1",
    );
  });
});
