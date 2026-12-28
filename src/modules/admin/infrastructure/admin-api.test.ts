import { beforeEach, describe, expect, it, vi } from "vitest";

// Mesmo padrão de consultant-api.test.ts (vi.hoisted evita o hoisting trap do vi.mock).
const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, post: vi.fn(), patch: vi.fn(), delete: vi.fn() }),
}));

import { findAdminVacancy, getAdminUpcomingOpenVacancies, getAdminVacancyWindow } from "./admin-api";

/** Erro como o axios entrega (o `isAxiosError` só olha a marca). */
function axiosError(status: number) {
  return Object.assign(new Error(`Request failed with status code ${status}`), {
    isAxiosError: true,
    response: { status, data: {} },
  });
}

const vaga = (id: string) => ({ id });

function respondWith(cancelled: () => Promise<unknown>) {
  get.mockImplementation((path: string) => {
    if (path === "/open-vacancies") return Promise.resolve({ data: { data: [vaga("aberta")] } });
    if (path === "/closed-vacancies") return Promise.resolve({ data: { data: [vaga("fechada")] } });
    if (path === "/cancelled-vacancies") return cancelled();
    return Promise.reject(new Error(`rota inesperada ${path}`));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getAdminVacancyWindow — canceladas", () => {
  it("junta abertas, fechadas e canceladas", async () => {
    respondWith(() => Promise.resolve({ data: { data: [vaga("cancelada")] } }));
    const { items } = await getAdminVacancyWindow({});
    expect(items.map((v) => v.id)).toEqual(["aberta", "fechada", "cancelada"]);
  });

  it("API antiga sem a rota (404): segue sem as canceladas", async () => {
    respondWith(() => Promise.reject(axiosError(404)));
    const { items } = await getAdminVacancyWindow({});
    expect(items.map((v) => v.id)).toEqual(["aberta", "fechada"]);
  });

  it("qualquer outra falha (500) sobe para a tela mostrar o erro, em vez de sumir com as canceladas", async () => {
    respondWith(() => Promise.reject(axiosError(500)));
    await expect(getAdminVacancyWindow({})).rejects.toMatchObject({ response: { status: 500 } });
  });

  it("timeout / sem resposta também sobe", async () => {
    respondWith(() => Promise.reject(Object.assign(new Error("timeout of 30000ms exceeded"), { isAxiosError: true })));
    await expect(getAdminVacancyWindow({})).rejects.toThrow("timeout");
  });
});

/** API com recorte: devolve as páginas de cada rota, na ordem, com o `meta`. */
function respondWithPages(pages: Record<string, { ids: string[]; total: number | null; historyTotal: number | null }[]>) {
  get.mockImplementation((path: string, config: { params: { cursor?: string } }) => {
    const index = Number(config.params.cursor ?? 0);
    const page = pages[path][index];
    const nextCursor = index + 1 < pages[path].length ? String(index + 1) : null;
    return Promise.resolve({
      data: {
        data: page.ids.map(vaga),
        meta: { total: page.total, historyTotal: page.historyTotal, limit: 500, nextCursor },
      },
    });
  });
}

describe("getAdminVacancyWindow — recorte", () => {
  it("manda o mesmo recorte às três listas, segue o cursor até o fim e soma o que ficou de fora", async () => {
    respondWithPages({
      "/open-vacancies": [{ ids: ["a1"], total: 1, historyTotal: 3 }],
      "/closed-vacancies": [
        { ids: ["f1", "f2"], total: 3, historyTotal: 10 },
        { ids: ["f3"], total: null, historyTotal: null },
      ],
      "/cancelled-vacancies": [{ ids: ["c1"], total: 1, historyTotal: 1 }],
    });
    const out = await getAdminVacancyWindow({ from: "2026-11-28", pending: "all" }, "cons-1");
    expect(out.items.map((v) => v.id)).toEqual(["a1", "f1", "f2", "f3", "c1"]);
    // (3 − 1) abertas + (10 − 3) fechadas + (1 − 1) canceladas.
    expect(out.outside).toBe(9);
    const params = { consultantId: "cons-1", from: "2026-11-28", pending: "all", limit: 500 };
    expect(get.mock.calls).toEqual([
      ["/open-vacancies", { params }],
      ["/closed-vacancies", { params }],
      ["/cancelled-vacancies", { params }],
      ["/closed-vacancies", { params: { ...params, cursor: "1" } }],
    ]);
  });

  it("busca abandonada no meio: não pede a página seguinte", async () => {
    const abandono = new AbortController();
    get.mockImplementation((path: string, config: { params: { cursor?: string }; signal?: AbortSignal }) => {
      // Como o axios: com o sinal abortado, recusa antes de mandar o pedido.
      if (config.signal?.aborted) return Promise.reject(new Error("canceled"));
      if (path === "/closed-vacancies") abandono.abort();
      const nextCursor = config.params.cursor ? null : "1";
      return Promise.resolve({
        data: { data: [vaga(path)], meta: { total: 1000, historyTotal: 1000, limit: 500, nextCursor } },
      });
    });
    await expect(getAdminVacancyWindow({ q: "coco" }, undefined, abandono.signal)).rejects.toThrow("canceled");
    expect(get.mock.calls.filter(([, config]) => config.params.cursor && !config.signal?.aborted)).toEqual([]);
  });

  it("vaga que muda de lista entre um pedido e outro aparece uma vez só, na situação mais nova", async () => {
    get.mockImplementation((path: string) => {
      const status = path === "/open-vacancies" ? "OPEN" : path === "/closed-vacancies" ? "CLOSED" : null;
      const data = status ? [{ id: "v1", status }] : [];
      return Promise.resolve({ data: { data, meta: { total: data.length, historyTotal: data.length, nextCursor: null } } });
    });
    const { items } = await getAdminVacancyWindow({ from: "2026-12-20" });
    expect(items).toEqual([{ id: "v1", status: "CLOSED" }]);
  });

  it("API antiga (sem `meta`): veio tudo, nada de fora, e a busca é feita aqui", async () => {
    get.mockImplementation((path: string) =>
      Promise.resolve({
        data: {
          data:
            path === "/closed-vacancies"
              ? [
                  { id: "11111111-a", title: "Copeira", contractorCompanyName: "Cantina Azul" },
                  { id: "22222222-b", title: "Garçom", contractorName: "Rita" },
                ]
              : [],
        },
      }),
    );
    expect(await getAdminVacancyWindow({ from: "2026-12-20" })).toMatchObject({ outside: 0, items: [{}, {}] });
    const ids = async (q: string) => (await getAdminVacancyWindow({ q })).items.map((v) => v.id);
    expect(await ids("cantina")).toEqual(["11111111-a"]);
    expect(await ids("COPEIRA")).toEqual(["11111111-a"]);
    expect(await ids("rita")).toEqual(["22222222-b"]);
    expect(await ids("2222")).toEqual(["22222222-b"]);
  });
});

describe("findAdminVacancy — uma vaga por id ou código", () => {
  const achadas = (ids: string[]) =>
    respondWithPages({
      "/open-vacancies": [{ ids: [], total: 0, historyTotal: 0 }],
      "/closed-vacancies": [{ ids, total: ids.length, historyTotal: ids.length }],
      "/cancelled-vacancies": [{ ids: [], total: 0, historyTotal: 0 }],
    });

  it("busca em todo o histórico, sem data, e aceita o código de 8 letras do cartão", async () => {
    achadas(["0b1c2d3e-aaaa"]);
    expect((await findAdminVacancy("0b1c2d3e-aaaa"))?.id).toBe("0b1c2d3e-aaaa");
    expect((await findAdminVacancy("0B1C2D3E"))?.id).toBe("0b1c2d3e-aaaa");
    expect(get.mock.calls[0]).toEqual(["/open-vacancies", { params: { q: "0b1c2d3e-aaaa", limit: 500 } }]);
  });

  it("título ou empresa parecida não é a vaga pedida; código curto demais também não", async () => {
    achadas(["0b1c2d3e-aaaa"]);
    expect(await findAdminVacancy("ffffffff")).toBeNull();
    expect(await findAdminVacancy("0b1c")).toBeNull();
  });
});

describe("getAdminUpcomingOpenVacancies — o som de vaga nova", () => {
  it("só abertas, de ontem em diante, sem as vencidas antigas", async () => {
    respondWithPages({ "/open-vacancies": [{ ids: ["a1"], total: 1, historyTotal: 165 }] });
    const vagas = await getAdminUpcomingOpenVacancies(new Date("2026-12-28T15:00:00.000Z"));
    expect(vagas.map((v) => v.id)).toEqual(["a1"]);
    expect(get.mock.calls).toEqual([
      ["/open-vacancies", { params: { from: "2026-12-27", pending: "none", limit: 500 } }],
    ]);
  });
});
