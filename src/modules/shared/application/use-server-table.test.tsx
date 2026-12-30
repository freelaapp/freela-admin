import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { useSyncExternalStore, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AdminListPage } from "../domain/server-list";
import { peekSearch, searchLink, takeSearch } from "./search-handoff";
import { useServerTable, type UseServerTableOptions } from "./use-server-table";

/** Endereço de mentira: `router.replace` atualiza o que `useSearchParams` devolve, como no Next. */
const nav = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = { query: "" };
  return {
    state,
    listeners,
    replace: vi.fn((href: string, _options?: { scroll: boolean }) => {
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

type Row = { id: string };
type Filters = { status: string | undefined; orientation: string | undefined };

const rows = (from: number, count: number): Row[] => Array.from({ length: count }, (_, i) => ({ id: `r${from + i}` }));
const page = (data: Row[], nextCursor: string | null, total: number | null = 120): AdminListPage<Row> => ({
  data,
  page: { limit: 50, nextCursor },
  total: total === null ? null : { value: total, approx: false },
});
const fail = (status?: number, code?: string) =>
  Object.assign(new Error("falhou"), {
    isAxiosError: true,
    response: status ? { status, data: { error: { code, message: "x" } } } : undefined,
  });

type Params = Parameters<UseServerTableOptions<Row, Filters>["fetchPage"]>[0];
const twoPages = async ({ cursor }: Params) =>
  cursor ? page(rows(49, 50), null, null) : page(rows(0, 50), "c1");

function setup(fetchPage = vi.fn(twoPages), extra: Partial<UseServerTableOptions<Row, Filters>> = {}) {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const view = renderHook(
    () =>
      useServerTable<Row, Filters>({
        key: ["teste"],
        fetchPage,
        rowId: (row) => row.id,
        filterKeys: ["status", "orientation"],
        search: true,
        ...extra,
      }),
    { wrapper },
  );
  const lastParams = () => fetchPage.mock.calls.at(-1)![0];
  return { ...view, fetchPage, lastParams, client };
}

const loaded = async (view: ReturnType<typeof setup>, count: number) =>
  waitFor(() => expect(view.result.current.rows).toHaveLength(count));

beforeEach(() => {
  nav.state.query = "";
  nav.replace.mockClear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useServerTable — páginas", () => {
  it("abre com 50 linhas, total e sem parâmetro a mais", async () => {
    const view = setup();
    expect(view.result.current.isLoading).toBe(true);
    await loaded(view, 50);
    expect(view.result.current.total).toEqual({ value: 120, approx: false });
    expect(view.result.current.hasMore).toBe(true);
    expect(view.lastParams()).toEqual({ limit: 50 });
  });

  it("carregar mais junta sem repetir id, guarda o total e não anda o countedAt", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000);
    const view = setup();
    await loaded(view, 50);
    now.mockReturnValue(9_000);
    act(() => view.result.current.loadMore());
    await loaded(view, 99);
    expect(view.lastParams()).toEqual({ limit: 50, cursor: "c1" });
    expect(view.result.current.total?.value).toBe(120);
    expect(view.result.current.countedAt).toBe(1_000);
    expect(view.result.current.hasMore).toBe(false);
  });

  it("erro na segunda página mantém as 50 linhas e 'Tentar de novo' pede só o que faltou", async () => {
    let broken = true;
    const view = setup(
      vi.fn(async (p: Params) => {
        if (p.cursor && broken) throw fail(500);
        return twoPages(p);
      }),
    );
    await loaded(view, 50);
    act(() => view.result.current.loadMore());
    await waitFor(() => expect(view.result.current.error).toBe("more"));
    expect(view.result.current.rows).toHaveLength(50);
    expect(view.result.current.failure?.kind).toBe("network");

    broken = false;
    view.fetchPage.mockClear();
    act(() => view.result.current.retry());
    await loaded(view, 99);
    expect(view.fetchPage).toHaveBeenCalledTimes(1);
    expect(view.result.current.error).toBeNull();
  });

  it.each([
    [undefined, "network"],
    [403, "forbidden"],
    [404, "missing"],
    [429, "busy"],
    [400, "invalid"],
  ])("erro %s na primeira página vira '%s'", async (status, kind) => {
    const view = setup(
      vi.fn(async (_: Params): Promise<AdminListPage<Row>> => {
        throw fail(status);
      }),
    );
    await waitFor(() => expect(view.result.current.error).toBe("first"));
    expect(view.result.current.failure?.kind).toBe(kind);
    expect(view.result.current.isLoading).toBe(false);
  });

  it("cursor que não vale mais recomeça da primeira página uma vez e avisa", async () => {
    const view = setup(
      vi.fn(async (p: Params) => {
        if (p.cursor) throw fail(400, "INVALID_CURSOR");
        return page(rows(0, 50), "velho");
      }),
    );
    await loaded(view, 50);
    act(() => view.result.current.loadMore());
    await waitFor(() => expect(view.result.current.restarted).toBe(true));
    await waitFor(() => expect(view.result.current.error).toBeNull());
    expect(view.result.current.rows).toHaveLength(50);
    expect(view.fetchPage).toHaveBeenCalledTimes(3);
  });

  it("refresh('first') volta à primeira página; 'keep' relê todas as abertas", async () => {
    const view = setup();
    await loaded(view, 50);
    act(() => view.result.current.loadMore());
    await loaded(view, 99);

    view.fetchPage.mockClear();
    await act(() => view.result.current.refresh("keep"));
    expect(view.fetchPage).toHaveBeenCalledTimes(2);
    expect(view.result.current.rows).toHaveLength(99);

    view.fetchPage.mockClear();
    await act(() => view.result.current.refresh());
    expect(view.fetchPage).toHaveBeenCalledTimes(1);
    await loaded(view, 50);
  });
});

describe("useServerTable — filtros, ordem e endereço", () => {
  it("lê o endereço e manda para a API", async () => {
    nav.state.query = "status=active&sort=createdAt&q=maria&aba=x";
    const view = setup();
    await loaded(view, 50);
    expect(view.lastParams()).toEqual({ limit: 50, status: "active", sort: "createdAt", q: "maria" });
    expect(view.result.current.isActive).toBe(true);
    expect(view.result.current.search.value).toBe("maria");
  });

  it("setFilters com dois valores faz um pedido só e preserva o resto do endereço", async () => {
    nav.state.query = "aba=todos";
    const view = setup();
    await loaded(view, 50);
    view.fetchPage.mockClear();

    act(() => view.result.current.setFilters({ status: "active", orientation: "PENDING" }));
    await waitFor(() => expect(view.result.current.isFiltering).toBe(false));
    await waitFor(() => expect(view.fetchPage).toHaveBeenCalledTimes(1));
    expect(view.lastParams()).toEqual({ limit: 50, status: "active", orientation: "PENDING" });
    expect(nav.state.query).toBe("aba=todos&status=active&orientation=PENDING");
    expect(nav.replace).toHaveBeenLastCalledWith(expect.any(String), { scroll: false });
  });

  it("mudar o filtro volta à primeira página, mesmo num filtro já visto", async () => {
    const view = setup();
    await loaded(view, 50);
    act(() => view.result.current.loadMore());
    await loaded(view, 99);
    act(() => view.result.current.setFilter("status", "active"));
    await loaded(view, 50);
    act(() => view.result.current.clearFilters());
    await waitFor(() => expect(view.result.current.filters).toEqual({}));
    expect(view.result.current.rows).toHaveLength(50);
  });

  it("filtro e ordem que não existem caem fora do pedido e do endereço, com aviso", async () => {
    nav.state.query = "status=velho&sort=score";
    const view = setup(vi.fn(twoPages), {
      filterValues: { status: ["active"] },
      sortValues: ["createdAt", "-createdAt"],
      defaultSort: "-createdAt",
    });
    await loaded(view, 50);
    expect(view.fetchPage.mock.calls[0][0]).toEqual({ limit: 50, sort: "-createdAt" });
    expect(view.result.current.droppedFilters).toEqual(["status", "sort"]);
    await waitFor(() => expect(nav.state.query).toBe(""));
    act(() => view.result.current.dismissDropped());
    expect(view.result.current.droppedFilters).toEqual([]);
  });

  it("ordem vazia (\"Padrão\") volta à ordem padrão e sai do endereço", async () => {
    nav.state.query = "sort=name";
    const view = setup(vi.fn(twoPages), { defaultSort: "-createdAt" });
    await loaded(view, 50);
    act(() => view.result.current.setSort(""));
    await waitFor(() => expect(view.lastParams()).toEqual({ limit: 50, sort: "-createdAt" }));
    expect(view.result.current.sort).toBe("-createdAt");
    expect(nav.state.query).toBe("");
  });

  it("ordem inválida no link: 'Limpar filtros' tira a ordem e a lista volta", async () => {
    nav.state.query = "sort=x";
    const view = setup(
      vi.fn(async (p: Params) => {
        if ((p as { sort?: string }).sort === "x") throw fail(400, "INVALID_SORT");
        return twoPages(p);
      }),
    );
    await waitFor(() => expect(view.result.current.failure?.kind).toBe("invalid"));
    act(() => view.result.current.clearFilters());
    await loaded(view, 50);
    expect(view.result.current.sort).toBeUndefined();
    expect(nav.state.query).toBe("");
  });

  it("sem erro, 'Limpar filtros' mantém a ordem", async () => {
    nav.state.query = "sort=name&status=active";
    const view = setup();
    await loaded(view, 50);
    act(() => view.result.current.clearFilters());
    await waitFor(() => expect(nav.state.query).toBe("sort=name"));
    expect(view.result.current.sort).toBe("name");
  });

  it("Atualizar que falha mantém todas as linhas abertas e avisa, mesmo tocado duas vezes", async () => {
    let broken = false;
    const view = setup(
      vi.fn(async ({ cursor }: Params) => {
        if (broken) throw fail();
        if (!cursor) return page(rows(0, 50), "c1");
        return cursor === "c1" ? page(rows(50, 50), "c2", null) : page(rows(100, 50), null, null);
      }),
    );
    await loaded(view, 50);
    act(() => view.result.current.loadMore());
    await loaded(view, 100);
    act(() => view.result.current.loadMore());
    await loaded(view, 150);

    broken = true;
    await act(async () => {
      await Promise.all([view.result.current.refresh("first"), view.result.current.refresh("first")]);
    });
    await waitFor(() => expect(view.result.current.refreshFailed).toBe(true));
    expect(view.result.current.rows).toHaveLength(150);

    broken = false;
    await act(() => view.result.current.refresh("first"));
    await waitFor(() => expect(view.result.current.refreshFailed).toBe(false));
    expect(view.result.current.rows).toHaveLength(50);
  });

  it("syncUrl: false não toca no endereço", async () => {
    nav.state.query = "status=active";
    const view = setup(vi.fn(twoPages), { syncUrl: false });
    await loaded(view, 50);
    expect(view.lastParams()).toEqual({ limit: 50 });
    act(() => view.result.current.setFilter("status", "banned"));
    await waitFor(() => expect(view.lastParams()).toEqual({ limit: 50, status: "banned" }));
    expect(nav.replace).not.toHaveBeenCalled();
  });
});

describe("useServerTable — busca", () => {
  it("espera 400 ms parado, não busca abaixo do mínimo e não escreve no endereço", async () => {
    const view = setup();
    await loaded(view, 50);
    view.fetchPage.mockClear();

    act(() => view.result.current.search.onChange("ma"));
    expect(view.result.current.search.tooShort).toBe(true);
    await act(() => new Promise((r) => setTimeout(r, 450)));
    expect(view.fetchPage).not.toHaveBeenCalled();

    act(() => view.result.current.search.onChange("(11) 9"));
    expect(view.result.current.search.tooShort).toBe(true);

    act(() => view.result.current.search.onChange("mar"));
    expect(view.fetchPage).not.toHaveBeenCalled();
    await waitFor(() => expect(view.fetchPage).toHaveBeenCalledTimes(1));
    expect(view.lastParams()).toEqual({ limit: 50, q: "mar" });
    expect(nav.state.query).toBe("");
  });

  it("Enter busca na hora; mudar a busca tira o ?busca= do endereço", async () => {
    nav.state.query = "busca=ana";
    const view = setup(vi.fn(twoPages), { initialSearchParam: "busca" });
    await loaded(view, 50);
    expect(view.lastParams().q).toBe("ana");

    act(() => view.result.current.search.onChange("anaclara"));
    expect(nav.state.query).toBe("");
    act(() => view.result.current.submitSearch());
    await waitFor(() => expect(view.lastParams().q).toBe("anaclara"));
    expect(view.result.current.search.value).toBe("anaclara");
  });

  it("um ?q= novo vindo de um link na mesma tela entra na busca", async () => {
    const view = setup();
    await loaded(view, 50);
    act(() => nav.replace("/lista?q=joana"));
    await waitFor(() => expect(view.lastParams().q).toBe("joana"));
    expect(view.result.current.search.value).toBe("joana");
  });
});

describe("useServerTable — busca que chega sem passar pelo endereço (telefone, documento, e-mail)", () => {
  const handOff = (term: string, path = "/lista") =>
    searchLink(path, "q", term).onClick({
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      altKey: false,
      defaultPrevented: false,
    });

  beforeEach(() => {
    nav.state.query = "";
  });
  afterEach(() => {
    cleanup();
    takeSearch("/lista");
    takeSearch("/outra");
  });

  it("abre já buscando, mostra o termo no campo, não o põe no endereço e o esquece", async () => {
    handOff("11988887777");
    const view = setup();
    await loaded(view, 50);
    expect(view.fetchPage).toHaveBeenCalledTimes(1);
    expect(view.lastParams()).toEqual({ limit: 50, q: "11988887777" });
    expect(view.result.current.search.value).toBe("11988887777");
    expect(nav.state.query).toBe("");
    expect(peekSearch("/lista")).toBeUndefined();

    view.unmount();
    const again = setup();
    await loaded(again, 50);
    expect(again.lastParams()).toEqual({ limit: 50 });
  });

  it("na mesma tela: troca a busca e solta os filtros num pedido só", async () => {
    nav.state.query = "status=active&sort=createdAt";
    const view = setup();
    await loaded(view, 50);
    view.fetchPage.mockClear();

    act(() => handOff("ana@exemplo.com"));
    act(() => nav.replace("/lista"));

    await waitFor(() => expect(view.lastParams()).toEqual({ limit: 50, q: "ana@exemplo.com" }));
    expect(view.fetchPage).toHaveBeenCalledTimes(1);
    expect(view.result.current.search.value).toBe("ana@exemplo.com");
    expect(view.result.current.filters).toEqual({});
  });

  it("na mesma tela, sem nada no endereço: o segundo resultado também entra", async () => {
    const view = setup();
    await loaded(view, 50);
    act(() => handOff("11988887777"));
    await waitFor(() => expect(view.lastParams().q).toBe("11988887777"));
    act(() => handOff("11977776666"));
    await waitFor(() => expect(view.lastParams().q).toBe("11977776666"));
    expect(view.result.current.search.value).toBe("11977776666");
  });

  it("a busca do endereço vale mais que uma guardada e não usada", async () => {
    handOff("11988887777");
    nav.state.query = "q=joana";
    const view = setup();
    await loaded(view, 50);
    expect(view.lastParams().q).toBe("joana");
    expect(peekSearch("/lista")).toBeUndefined();
  });

  it("a de outra tela e a tabela dentro de diálogo não pegam", async () => {
    handOff("11988887777", "/outra");
    const other = setup();
    await loaded(other, 50);
    expect(other.lastParams()).toEqual({ limit: 50 });
    expect(peekSearch("/outra")).toBe("11988887777");
    other.unmount();

    handOff("11988887777");
    const inDialog = setup(vi.fn(twoPages), { syncUrl: false });
    await loaded(inDialog, 50);
    expect(inDialog.lastParams()).toEqual({ limit: 50 });
    expect(peekSearch("/lista")).toBe("11988887777");
  });
});

describe("useServerTable — como a API conta e o que as listas de dinheiro pedem", () => {
  beforeEach(() => {
    nav.state.query = "";
  });
  afterEach(cleanup);

  it("o começo de um código (\"02390e9e\") busca: o mínimo conta letras e números, como a API", async () => {
    const view = setup();
    await loaded(view, 50);
    act(() => view.result.current.search.onChange("02390e9e"));
    expect(view.result.current.search.tooShort).toBe(false);
    act(() => view.result.current.submitSearch());
    await waitFor(() => expect(view.lastParams().q).toBe("02390e9e"));
  });

  it("filtro conferido por função: valor do link que ela recusa cai fora e avisa", async () => {
    nav.state.query = "status=ontem";
    const view = setup(vi.fn(twoPages), { filterValues: { status: (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) } });
    await loaded(view, 50);
    expect(view.lastParams()).not.toHaveProperty("status");
    expect(view.result.current.droppedFilters).toEqual(["status"]);
  });

  it("remember: false relê do banco quando a lista é aberta de novo", async () => {
    const fetchPage = vi.fn(twoPages);
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const open = () =>
      renderHook(
        () => useServerTable<Row, Filters>({ key: ["dinheiro"], fetchPage, rowId: (row) => row.id, filterKeys: [], remember: false }),
        { wrapper },
      );
    const first = open();
    await waitFor(() => expect(first.result.current.rows).toHaveLength(50));
    first.unmount();
    await waitFor(() => expect(client.getQueryCache().getAll()).toHaveLength(0));
    const second = open();
    await waitFor(() => expect(second.result.current.rows).toHaveLength(50));
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });
});
