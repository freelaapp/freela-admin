import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState, useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Column } from "@/components/shared/data-table";
import { useServerTable } from "@/modules/shared/application/use-server-table";
import type { AdminListPage } from "@/modules/shared/domain/server-list";
import type { ListNoun } from "@/modules/shared/domain/server-list-texts";
import {
  describeActiveFilters,
  NewRowsNotice,
  ServerDataTable,
  ServerListFooter,
  type ServerDataTableProps,
  type ServerFilter,
} from "./server-data-table";

const nav = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = { query: "" };
  return {
    state,
    listeners,
    replace: vi.fn((href: string) => {
      state.query = href.split("?")[1] ?? "";
      listeners.forEach((fn) => fn());
    }),
  };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => "/lista",
  useSearchParams: () => {
    const query = useSyncExternalStore(
      (fn) => {
        nav.listeners.add(fn);
        return () => nav.listeners.delete(fn);
      },
      () => nav.state.query,
    );
    return new URLSearchParams(query);
  },
}));

type Row = { id: string; nome: string };
type Filters = { status: string | undefined; method: string | undefined; from: string | undefined; to: string | undefined };

const NOUN: ListNoun = { one: "pagamento", many: "pagamentos", gender: "m", the: "os pagamentos" };
const COLUMNS: Column<Row>[] = [
  { header: "Empresa", accessor: "nome" },
  { header: "Data", accessor: () => "29/12", sortKey: "createdAt" },
];
const FILTERS: ServerFilter[] = [
  {
    kind: "chips",
    key: "status",
    label: "Situação",
    allLabel: "Todas",
    options: [{ value: "FAILED", label: "Falhou", count: 3 }],
  },
  { kind: "select", key: "method", label: "Forma", allLabel: "Todas", options: [{ value: "PIX", label: "Pix" }] },
  { kind: "dates", fromKey: "from", toKey: "to", label: "Período" },
];

const rows = (from: number, count: number): Row[] =>
  Array.from({ length: count }, (_, i) => ({ id: `r${from + i}`, nome: `Bar ${from + i}` }));
const page = (data: Row[], nextCursor: string | null, total: number | null = 1459): AdminListPage<Row> => ({
  data,
  page: { limit: 50, nextCursor },
  total: total === null ? null : { value: total, approx: false },
});

type Params = { cursor?: string; q?: string; status?: string };
const twoPages = async ({ cursor }: Params) => (cursor ? page(rows(50, 50), "c2", null) : page(rows(0, 50), "c1"));

let fetchPage = vi.fn(twoPages);

function Screen(props: Partial<ServerDataTableProps<Row>> & { phone?: boolean }) {
  const table = useServerTable<Row, Filters>({
    key: ["tela"],
    fetchPage,
    rowId: (row) => row.id,
    filterKeys: ["status", "method", "from", "to"],
    search: true,
  });
  return (
    <ServerDataTable
      table={table}
      columns={COLUMNS}
      noun={NOUN}
      caption="Pagamentos, mais novos primeiro"
      search={{ placeholder: "Empresa ou código" }}
      filters={FILTERS}
      empty={{ title: "Nenhum pagamento ainda.", text: "Quando uma empresa pagar uma vaga, aparece aqui." }}
      {...props}
    />
  );
}

function mount(props: Parameters<typeof Screen>[0] = {}) {
  const Wrapper = () => {
    const [client] = useState(() => new QueryClient());
    return (
      <QueryClientProvider client={client}>
        <Screen {...props} />
      </QueryClientProvider>
    );
  };
  return render(<Wrapper />);
}

function viewport(width: number) {
  window.innerWidth = width;
  vi.stubGlobal("matchMedia", () => ({ addEventListener: () => {}, removeEventListener: () => {} }));
}

const search = () => screen.getByRole("textbox", { name: "Buscar" });
const footer = () => screen.getByTestId("server-list-footer");
const ready = () => screen.findByText("Mostrando 50 de 1.459 pagamentos");

beforeEach(() => {
  nav.state.query = "";
  nav.replace.mockClear();
  fetchPage = vi.fn(twoPages);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.innerWidth = 1024;
});

describe("ServerDataTable — estados", () => {
  it("primeira pintura carregando, depois linhas, rodapé e anúncio", async () => {
    mount();
    expect(screen.getByTestId("server-list-loading")).toHaveTextContent("Carregando pagamentos…");
    expect(search()).toBeInTheDocument();
    await ready();
    expect(screen.getByRole("status")).toHaveTextContent("1.459 pagamentos. Mostrando 50.");
  });

  it("em 360 px só cartões; em 1280 só tabela", async () => {
    viewport(360);
    mount();
    await ready();
    expect(screen.getByTestId("data-table-cards")).toBeInTheDocument();
    expect(screen.queryByTestId("data-table-desktop")).not.toBeInTheDocument();
    cleanup();
    viewport(1280);
    mount();
    await ready();
    expect(screen.getByTestId("data-table-desktop")).toBeInTheDocument();
    expect(screen.queryByTestId("data-table-cards")).not.toBeInTheDocument();
  });

  it("vazio de verdade", async () => {
    fetchPage = vi.fn(async () => page([], null, 0));
    mount();
    expect(await screen.findByText("Nenhum pagamento ainda.")).toBeInTheDocument();
    expect(screen.getByText("Quando uma empresa pagar uma vaga, aparece aqui.")).toBeInTheDocument();
    expect(screen.queryByTestId("server-list-footer")).not.toBeInTheDocument();
  });

  it("vazio por busca e filtro diz o que procurou, e o campo não perde o foco", async () => {
    fetchPage = vi.fn(async (p: Params) => (p.q ? page([], null, 0) : twoPages(p)));
    nav.state.query = "status=FAILED";
    mount();
    await ready();
    const input = search();
    input.focus();
    fireEvent.change(input, { target: { value: "bar exemplo" } });
    expect(await screen.findByText("Nenhum pagamento com “bar exemplo” e Falhou.")).toBeInTheDocument();
    expect(screen.getByText(/Confira os acentos/)).toBeInTheDocument();
    expect(search()).toBe(input);
    expect(input).toHaveFocus();

    fireEvent.click(within(screen.getByTestId("server-list-state")).getByRole("button", { name: "Limpar busca e filtros" }));
    await ready();
    expect(search()).toHaveValue("");
  });

  it("erro na primeira página nunca vira lista vazia; 'Tentar de novo' recupera", async () => {
    let broken = true;
    fetchPage = vi.fn(async (p: Params) => {
      if (broken) throw new Error("caiu");
      return twoPages(p);
    });
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("Não conseguimos carregar os pagamentos.");
    expect(screen.queryByText("Nenhum pagamento ainda.")).not.toBeInTheDocument();
    broken = false;
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await ready();
  });

  it("403 não oferece 'Tentar de novo'", async () => {
    fetchPage = vi.fn(async () => {
      throw Object.assign(new Error("403"), { isAxiosError: true, response: { status: 403 } });
    });
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("Seu acesso não inclui esta lista.");
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
  });

  it("erro ao carregar mais mantém as linhas e leva o foco ao 'Tentar de novo'", async () => {
    fetchPage = vi.fn(async (p: Params) => {
      if (p.cursor) throw new Error("caiu");
      return twoPages(p);
    });
    mount();
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("As 50 linhas acima continuam certas.");
    expect(screen.getByText("Bar 49")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Tentar de novo" })).toHaveFocus());
  });

  it("carregar mais leva o foco à primeira linha nova e anuncia", async () => {
    mount();
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
    await screen.findByText("Mostrando 100 de 1.459 pagamentos");
    await waitFor(() => expect(screen.getByText("Bar 50").closest("tr")).toHaveFocus());
    expect(screen.getByRole("status")).toHaveTextContent("Mais 50 linhas. Mostrando 100 de 1.459.");
  });
});

describe("ServerDataTable — o foco de 'Carregar mais' não sobra", () => {
  it("filtro trocado antes da resposta: o foco fica onde a pessoa está", async () => {
    fetchPage = vi.fn((p: Params) => {
      if (p.cursor) return new Promise<AdminListPage<Row>>(() => {});
      return Promise.resolve(p.status ? page(rows(100, 50), null, 50) : page(rows(0, 30), "c1"));
    });
    mount();
    await screen.findByText("Bar 29");
    fireEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
    const chip = screen.getByRole("radio", { name: "Falhou (3)" });
    chip.focus();
    fireEvent.click(chip);
    await screen.findByText("Bar 149");
    expect(screen.getByRole("radio", { name: "Falhou (3)" })).toHaveFocus();
    expect(screen.getByRole("status")).not.toHaveTextContent("Mais ");
  });

  it("resposta sem linhas novas: um 'Atualizar' depois não move o foco", async () => {
    let grown = false;
    let answer = () => {};
    fetchPage = vi.fn((p: Params) => {
      if (p.cursor) return new Promise<AdminListPage<Row>>((resolve) => (answer = () => resolve(page([], null, null))));
      return Promise.resolve(grown ? page(rows(0, 50), null, 50) : page(rows(0, 30), "c1"));
    });
    mount();
    await screen.findByText("Bar 29");
    fireEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
    await screen.findByRole("button", { name: "Carregando…" });
    await act(async () => answer());
    await screen.findByText("Mostrando todos os 30 pagamentos");
    grown = true;
    const refresh = screen.getByRole("button", { name: "Atualizar" });
    refresh.focus();
    fireEvent.click(refresh);
    await screen.findByText("Bar 49");
    expect(refresh).toHaveFocus();
  });
});

describe("ServerDataTable — busca e filtros", () => {
  it("dica de busca curta, Enter busca na hora e Esc limpa", async () => {
    mount({ search: { placeholder: "Nome ou telefone", phone: true } });
    await ready();
    expect(screen.getByText("Para telefone, comece pelo DDD.")).toBeInTheDocument();
    fireEvent.change(search(), { target: { value: "ab" } });
    expect(screen.getByText("Digite pelo menos 3 letras ou 4 números.")).toBeInTheDocument();
    fireEvent.change(search(), { target: { value: "abc" } });
    fireEvent.keyDown(search(), { key: "Enter" });
    await waitFor(() => expect(fetchPage).toHaveBeenLastCalledWith(expect.objectContaining({ q: "abc" }), expect.anything()));
    fireEvent.keyDown(search(), { key: "Escape" });
    expect(search()).toHaveValue("");
  });

  it("a dica e o aviso de tamanho mínimo são lidos junto do campo, e o aviso é anunciado", async () => {
    mount({ search: { placeholder: "Nome ou telefone", phone: true } });
    await ready();
    expect(search()).toHaveAccessibleDescription("Para telefone, comece pelo DDD.");
    expect(search()).not.toHaveAttribute("aria-invalid");
    fireEvent.change(search(), { target: { value: "ab" } });
    expect(search()).toHaveAccessibleDescription("Para telefone, comece pelo DDD. Digite pelo menos 3 letras ou 4 números.");
    expect(search()).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Digite pelo menos 3 letras ou 4 números.").parentElement).toHaveAttribute("aria-live", "polite");
  });

  it("um toque filtra; datas invertidas avisam e não vão para a API", async () => {
    mount();
    await ready();
    fireEvent.click(screen.getByRole("radio", { name: "Falhou (3)" }));
    await waitFor(() => expect(nav.state.query).toBe("status=FAILED"));

    fireEvent.change(screen.getByLabelText("De"), { target: { value: "2026-12-10" } });
    await waitFor(() => expect(nav.state.query).toBe("status=FAILED&from=2026-12-10"));
    fireEvent.change(screen.getByLabelText("até"), { target: { value: "2026-12-01" } });
    expect(screen.getByText("A data final precisa ser igual ou depois da inicial.")).toBeInTheDocument();
    expect(nav.state.query).toBe("status=FAILED&from=2026-12-10");
  });

  it("no celular, com 3 filtros, ficam atrás de 'Filtros (n)' com o resumo à vista", async () => {
    viewport(360);
    nav.state.query = "status=FAILED&method=PIX";
    mount();
    await ready();
    const button = screen.getByRole("button", { name: "Filtros (2)" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.getByText("Situação: Falhou · Forma: Pix")).toBeInTheDocument();
    fireEvent.click(button);
    expect(screen.getByRole("radiogroup", { name: "Situação" })).toBeInTheDocument();
  });

  it("link com filtro que não existe avisa", async () => {
    nav.state.query = "status=NADA";
    fetchPage = vi.fn(twoPages);
    const Wrapper = () => {
      const table = useServerTable<Row, Filters>({
        key: ["aviso"],
        fetchPage,
        rowId: (row) => row.id,
        filterKeys: ["status"],
        filterValues: { status: ["FAILED"] },
      });
      return <ServerDataTable table={table} columns={COLUMNS} noun={NOUN} caption="x" empty={{ title: "vazio" }} />;
    };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Wrapper />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/O link tinha um filtro que não existe mais/)).toBeInTheDocument();
  });

  it("describeActiveFilters escreve o que está aplicado", () => {
    expect(describeActiveFilters(FILTERS, { status: "FAILED", from: "2026-12-01" })).toEqual([
      { label: "Situação", value: "Falhou" },
      { label: "Período", value: "de 01/12/2026" },
    ]);
  });
});

describe("linhas novas", () => {
  const cases = { one: "caso novo", many: "casos novos" };

  it("sem número da API diz 'Pelo menos'; 'Mostrar' chama quem mandou", () => {
    const onShow = vi.fn();
    render(<NewRowsNotice difference={3} noun={cases} onShow={onShow} />);
    fireEvent.click(screen.getByRole("button", { name: "Pelo menos 3 casos novos · Mostrar" }));
    expect(onShow).toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Pelo menos 3 casos novos");
  });

  it("zero não mostra nada e negativo pede para atualizar", () => {
    const view = render(<NewRowsNotice difference={0} noun={cases} onShow={() => {}} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    view.rerender(<NewRowsNotice difference={-1} noun={cases} onShow={() => {}} />);
    expect(screen.getByRole("button", { name: "A lista mudou · Atualizar" })).toBeInTheDocument();
  });

  it("na tabela, 'Mostrar' relê a primeira página e foca a lista", async () => {
    const onShow = vi.fn();
    mount({ newRows: { difference: 2, exact: true, noun: cases, onShow } });
    await ready();
    fetchPage.mockClear();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "2 casos novos · Mostrar" }));
    });
    expect(onShow).toHaveBeenCalled();
    await waitFor(() => expect(fetchPage).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("region", { name: "Pagamentos, mais novos primeiro" })).toHaveFocus();
  });
});

describe("ServerListFooter", () => {
  const base = { shown: 50, total: 232394, noun: NOUN, hasMore: true, isLoadingMore: false, moreFailed: false, onLoadMore: () => {} };

  it("'Ver a conta' explica o número, com intervalo quando é aproximado", () => {
    render(<ServerListFooter {...base} approx countedAt={Date.parse("2026-12-29T17:32:00Z")} />);
    expect(footer()).toHaveTextContent("Mostrando 50 de cerca de 232.394 pagamentos");
    fireEvent.click(screen.getByRole("button", { name: "Ver a conta" }));
    expect(footer()).toHaveTextContent("Contado no banco entre 14h27 e 14h32, com os filtros da tela.");
  });

  it("atualizando não mostra número; 500 linhas abertas sugere filtrar", () => {
    const view = render(<ServerListFooter {...base} isUpdating />);
    expect(footer()).toHaveTextContent("Atualizando…");
    expect(footer()).not.toHaveTextContent("232.394");
    view.rerender(<ServerListFooter {...base} shown={500} />);
    expect(footer()).toHaveTextContent("Você já abriu 500 linhas.");
  });
});

describe("ServerDataTable — dica de um filtro", () => {
  beforeEach(() => {
    nav.state.query = "";
    fetchPage = vi.fn(twoPages);
  });
  afterEach(cleanup);

  it("a dica aparece embaixo das opções", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Screen
          filters={[
            {
              kind: "chips",
              key: "status",
              label: "Situação",
              allLabel: "Todas",
              options: [{ value: "COMPLETED", label: "Concluído" }],
              hint: "“Concluído” inclui os pagos por fora.",
            },
          ]}
        />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("“Concluído” inclui os pagos por fora.")).toBeInTheDocument();
  });
});
