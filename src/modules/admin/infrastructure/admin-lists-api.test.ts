import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get: http.get }),
}));

import {
  getAdminContractor,
  getContractorContacts,
  getContractorOptions,
  getFreelancersReport,
  getOpenVacanciesBell,
} from "./admin-lists-api";

describe("rotas leves das listas do Admin", () => {
  beforeEach(() => {
    http.get.mockReset();
  });

  it("sino: lê a rota nova, sem parâmetro", async () => {
    http.get.mockResolvedValue({ data: { data: [{ id: "v1", company: null, title: "Garçom" }], truncated: false } });
    await expect(getOpenVacanciesBell()).resolves.toEqual({
      data: [{ id: "v1", company: null, title: "Garçom" }],
      truncated: false,
    });
    expect(http.get).toHaveBeenCalledWith("/bars-restaurants/admin/lists/open-vacancies-bell");
  });

  it("relatório: manda 'by' e recusa resposta de outro formato", async () => {
    http.get.mockResolvedValue({
      data: { by: "service", rows: [{ service: "garcom", count: 2 }], total: 2, computedAt: "2026-12-29T17:32:00.000Z" },
    });
    await expect(getFreelancersReport("service")).resolves.toMatchObject({ total: 2 });
    expect(http.get).toHaveBeenCalledWith("/bars-restaurants/admin/reports/freelancers", { params: { by: "service" } });

    http.get.mockResolvedValue({ data: { data: [] } });
    await expect(getFreelancersReport("top")).rejects.toThrow();
  });

  it("seletor: cada produto tem a sua rota; ids vão separados por vírgula", async () => {
    http.get.mockResolvedValue({ data: { data: [], hasMore: false } });
    await getContractorOptions("br", { q: "bar", limit: 20 });
    expect(http.get).toHaveBeenLastCalledWith("/bars-restaurants/admin/lists/contractors/options", {
      params: { q: "bar", limit: 20 },
      signal: undefined,
    });
    await getContractorOptions("casa", { ids: ["a", "b"] });
    expect(http.get).toHaveBeenLastCalledWith("/home-services/admin/lists/contractors/options", {
      params: { ids: "a,b" },
      signal: undefined,
    });
  });

  it("contatos e detalhe", async () => {
    http.get.mockResolvedValue({ data: { data: [] } });
    await getContractorContacts(["c1", "c2"]);
    expect(http.get).toHaveBeenLastCalledWith("/bars-restaurants/admin/lists/contractors/contacts", {
      params: { ids: "c1,c2" },
    });
    http.get.mockResolvedValue({ data: { data: { id: "c1" } } });
    await expect(getAdminContractor("c 1")).resolves.toEqual({ id: "c1" });
    expect(http.get).toHaveBeenLastCalledWith("/bars-restaurants/admin/contractors/c%201");
  });
});
