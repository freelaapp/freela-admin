import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => http,
}));

import {
  createRotationRelease,
  createRotationSplit,
  downloadRotationReportCsv,
  getRotationEmployers,
  getRotationReport,
  getRotationSummary,
  listRotationReleases,
  revokeRotationRelease,
  revokeRotationSplit,
} from "./rotation-api";

describe("rotation-api (F3, E6)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("summary desligado (tudo nulo): modo OFF, sem quebrar", async () => {
    http.get.mockResolvedValue({
      data: { data: { mode: "OFF", shadowSince: null, params: null, warnAt: null, sentence: null } },
    });
    const s = await getRotationSummary();
    expect(http.get).toHaveBeenCalledWith("/summary");
    expect(s).toEqual({ mode: "OFF", shadowSince: null, params: null, warnAt: null, sentence: null });
  });

  it("summary sem corpo ou com modo desconhecido vira OFF", async () => {
    http.get.mockResolvedValue({ data: {} });
    expect((await getRotationSummary()).mode).toBe("OFF");
  });

  it("summary ligado devolve a frase e os números da API", async () => {
    http.get.mockResolvedValue({
      data: {
        data: {
          mode: "SHADOW",
          shadowSince: "2026-11-25T10:00:00.000Z",
          params: { shortLimit: 3, shortDays: 7, longLimit: 15, longDays: 30, warnPct: 75 },
          warnAt: { short: 3, long: 12 },
          sentence: "Hoje: ...",
        },
      },
    });
    const s = await getRotationSummary();
    expect(s.mode).toBe("SHADOW");
    expect(s.params?.longLimit).toBe(15);
    expect(s.sentence).toBe("Hoje: ...");
  });

  it("relatório manda só os filtros preenchidos", async () => {
    http.get.mockResolvedValue({ data: { data: { mode: "SHADOW", window: "SHORT", total: 1, items: [{ providerGlobalId: "p1" }] } } });
    const r = await getRotationReport({ window: "SHORT", status: "", q: "  maria ", providerGlobalId: "p1", page: 2 });
    expect(http.get).toHaveBeenCalledWith("/report", {
      params: { window: "SHORT", q: "maria", providerGlobalId: "p1", page: 2 },
    });
    expect(r.window).toBe("SHORT");
    expect(r.byEmployer).toEqual([]);
    expect(r.items).toHaveLength(1);
  });

  it("CSV baixa como blob (o token vai no cabeçalho, link simples não autentica)", async () => {
    const blob = new Blob(["a;b"]);
    http.get.mockResolvedValue({ data: blob });
    const out = await downloadRotationReportCsv({ window: "LONG", status: "LIMIT" });
    expect(http.get).toHaveBeenCalledWith("/report", {
      params: { window: "LONG", status: "LIMIT", format: "csv" },
      responseType: "blob",
    });
    expect(out).toBe(blob);
  });

  it("empregadores: listas ausentes viram vazias", async () => {
    http.get.mockResolvedValue({ data: { data: { groups: [{ employerGroup: {}, stores: [] }] } } });
    const e = await getRotationEmployers();
    expect(e.groups).toHaveLength(1);
    expect(e.divergences).toEqual([]);
    expect(e.networksWithManyRoots).toEqual([]);
    expect(e.splits).toEqual([]);
  });

  it("liberações: só as ativas quando pedido", async () => {
    http.get.mockResolvedValue({ data: { data: { items: [{ id: "r1" }] } } });
    const items = await listRotationReleases({ active: true, providerGlobalId: "p1" });
    expect(http.get).toHaveBeenCalledWith("/releases", { params: { active: "true", providerGlobalId: "p1" } });
    expect(items).toHaveLength(1);
  });

  it("cria e desfaz liberação e marca com o corpo do contrato", async () => {
    http.post.mockResolvedValue({ data: { data: { id: "r1" } } });
    const body = {
      providerGlobalId: "p1",
      contractorId: "c1",
      extraShifts: 1,
      validUntil: "2026-12-10",
      reason: "Evento fechado combinado",
    };
    await createRotationRelease(body);
    expect(http.post).toHaveBeenCalledWith("/releases", body);
    await revokeRotationRelease("r1", "Combinado desfeito");
    expect(http.post).toHaveBeenCalledWith("/releases/r1/revoke", { reason: "Combinado desfeito" });
    await createRotationSplit("c9", "Franquia de outro dono");
    expect(http.post).toHaveBeenCalledWith("/employers/c9/split", { reason: "Franquia de outro dono" });
    await revokeRotationSplit("s1", "Marca errada, desfeita");
    expect(http.post).toHaveBeenCalledWith("/splits/s1/revoke", { reason: "Marca errada, desfeita" });
  });
});
