import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({ createAuthedClient: () => http }));

import { caseCounts, caseItem } from "../application/cases.test-fixtures";
import { getCaseCounts, listCases } from "./cases-api";

const meta = { total: 2, nextCursor: "c2", limit: 50, readAt: "2026-12-29T17:05:00.000Z" };
const answer = (data: unknown) => http.get.mockResolvedValue({ data: { data } });
const params = {
  tab: "TO_DO" as const,
  group: null,
  owner: null,
  legacy: false,
  closedBy: null,
  companyUserId: null,
  cityId: null,
  from: null,
  to: null,
};

describe("cases-api", () => {
  beforeEach(() => http.get.mockReset());

  it("manda só o que está ligado", async () => {
    answer({ items: [], meta, sources: [] });
    await listCases({ filters: { ...params, legacy: true, group: "MONEY" }, q: "", cursor: null });
    expect(http.get).toHaveBeenCalledWith("/cases", {
      params: { tab: "TO_DO", group: "MONEY", legacy: "true", limit: 50 },
      signal: undefined,
    });
  });

  it("na busca, manda só a busca", async () => {
    answer({ items: [], meta, sources: [] });
    await listCases({ filters: { ...params, group: "MONEY" }, q: "ana", cursor: "c2" });
    expect(http.get.mock.calls[0][1].params).toEqual({ q: "ana", cursor: "c2", limit: 50 });
  });

  it("item ilegível é contado e não some calado", async () => {
    answer({ items: [caseItem(), { id: "torto" }], meta, sources: [] });
    const page = await listCases({ filters: params, q: "", cursor: null });
    expect(page.items.map((i) => i.id)).toEqual(["caso-1"]);
    expect(page.unreadable).toBe(1);
    expect(page.meta.total).toBe(2);
  });

  it("campo que não muda dinheiro e falta vira nulo", async () => {
    const { vacancy, waiting, closed, ...item } = caseItem();
    void [vacancy, waiting, closed];
    answer({ items: [item], meta });
    const page = await listCases({ filters: params, q: "", cursor: null });
    expect(page.items[0]).toMatchObject({ vacancy: null, waiting: null, closed: null });
    expect(page.sources).toEqual([]);
  });

  it("lê os números, com o recorte de casos novos", async () => {
    answer(caseCounts({ newSince: 3 }));
    const counts = await getCaseCounts({ since: "2026-12-29T17:00:00.000Z", group: "PENALTY" });
    expect(counts.newSince).toBe(3);
    expect(http.get).toHaveBeenCalledWith("/cases/counts", {
      params: { since: "2026-12-29T17:00:00.000Z", group: "PENALTY" },
      signal: undefined,
    });
  });

  it("resposta sem o total falha em vez de virar zero", async () => {
    answer({ ...caseCounts(), toDo: undefined });
    await expect(getCaseCounts()).rejects.toThrow();
  });
});
